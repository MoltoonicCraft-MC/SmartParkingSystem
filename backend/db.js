const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.VERCEL
  ? path.join('/tmp', 'parking_v2.db')
  : path.join(__dirname, 'parking.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');

const VALID_SLOTS = ['P01', 'P02', 'P03', 'P04'];
const HEARTBEAT_TIMEOUT_SECONDS = Number(process.env.HEARTBEAT_TIMEOUT_SECONDS || 30);
const HOURLY_RATE_EGP = Number(process.env.HOURLY_RATE_EGP || 20);

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS parking_spaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_number TEXT UNIQUE NOT NULL CHECK (slot_number IN ('P01', 'P02', 'P03', 'P04')),
      physical_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (physical_status IN ('AVAILABLE', 'OCCUPIED', 'UNKNOWN')),
      reservation_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (reservation_status IN ('AVAILABLE', 'RESERVED')),
      last_sensor_update TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone_number TEXT,
      rfid_card_id TEXT UNIQUE,
      rfid_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (rfid_status IN ('ACTIVE', 'BLOCKED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      parking_slot_id INTEGER NOT NULL,
      reservation_date TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      booking_status TEXT NOT NULL DEFAULT 'RESERVED' CHECK (booking_status IN ('RESERVED', 'CANCELLED', 'COMPLETED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
      FOREIGN KEY (parking_slot_id) REFERENCES parking_spaces(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_reservation_per_slot
      ON reservations (parking_slot_id)
      WHERE booking_status = 'RESERVED';

    CREATE TABLE IF NOT EXISTS parking_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER,
      parking_slot_id INTEGER NOT NULL,
      reservation_id INTEGER,
      entry_time TEXT NOT NULL,
      exit_time TEXT,
      duration_minutes INTEGER,
      session_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (session_status IN ('ACTIVE', 'COMPLETED')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
      FOREIGN KEY (parking_slot_id) REFERENCES parking_spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_session_per_slot
      ON parking_sessions (parking_slot_id)
      WHERE session_status = 'ACTIVE';

    CREATE TABLE IF NOT EXISTS parking_fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER,
      parking_session_id INTEGER UNIQUE NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'EGP',
      calculation_status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK (calculation_status IN ('PENDING', 'CALCULATED')),
      payment_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('PENDING', 'PAID', 'UNPAID')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
      FOREIGN KEY (parking_session_id) REFERENCES parking_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS esp32_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_name TEXT UNIQUE NOT NULL,
      device_status TEXT NOT NULL DEFAULT 'OFFLINE' CHECK (device_status IN ('ONLINE', 'OFFLINE')),
      last_heartbeat TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed ONLY the 4 physical parking spaces (P01-P04) with ZERO sample data
  const insertSpace = db.prepare(`
    INSERT OR IGNORE INTO parking_spaces (slot_number, physical_status, reservation_status)
    VALUES (?, 'UNKNOWN', 'AVAILABLE')
  `);
  for (const slot of VALID_SLOTS) {
    insertSpace.run(slot);
  }

  // Ensure default ESP32 device record exists
  const defaultDevice = process.env.ESP32_DEVICE_ID || 'ESP32_01';
  db.prepare(`
    INSERT OR IGNORE INTO esp32_devices (device_name, device_status)
    VALUES (?, 'OFFLINE')
  `).run(defaultDevice);
}

function getDeviceStatus() {
  const defaultDevice = process.env.ESP32_DEVICE_ID || 'ESP32_01';
  const device = db
    .prepare('SELECT * FROM esp32_devices WHERE device_name = ?')
    .get(defaultDevice);

  if (!device || !device.last_heartbeat) {
    return {
      deviceName: defaultDevice,
      status: 'OFFLINE',
      online: false,
      lastHeartbeat: null,
      timeoutSeconds: HEARTBEAT_TIMEOUT_SECONDS,
      warning: 'Parking sensor connection lost. Availability information may be outdated.',
    };
  }

  const ageSeconds = (Date.now() - new Date(device.last_heartbeat).getTime()) / 1000;
  const online = ageSeconds <= HEARTBEAT_TIMEOUT_SECONDS;

  if (device.device_status !== (online ? 'ONLINE' : 'OFFLINE')) {
    db.prepare('UPDATE esp32_devices SET device_status = ? WHERE id = ?').run(
      online ? 'ONLINE' : 'OFFLINE',
      device.id
    );
  }

  return {
    deviceName: device.device_name,
    status: online ? 'ONLINE' : 'OFFLINE',
    online,
    lastHeartbeat: device.last_heartbeat,
    timeoutSeconds: HEARTBEAT_TIMEOUT_SECONDS,
    warning: online
      ? null
      : 'Parking sensor connection lost. Availability information may be outdated.',
  };
}

function computeDisplayStatus(slot, isDeviceOnline) {
  if (!isDeviceOnline) {
    return slot.reservation_status === 'RESERVED' ? 'RESERVED' : 'UNKNOWN';
  }
  if (slot.physical_status === 'OCCUPIED') return 'OCCUPIED';
  if (slot.reservation_status === 'RESERVED') return 'RESERVED';
  if (slot.physical_status === 'AVAILABLE') return 'AVAILABLE';
  return 'UNKNOWN';
}

function formatSlot(slot, isDeviceOnline) {
  const status = computeDisplayStatus(slot, isDeviceOnline);
  return {
    id: slot.id,
    slot_number: slot.slot_number,
    physical_status: isDeviceOnline ? slot.physical_status : 'UNKNOWN',
    reservation_status: slot.reservation_status,
    status,
    is_reserved_and_occupied:
      isDeviceOnline &&
      slot.physical_status === 'OCCUPIED' &&
      slot.reservation_status === 'RESERVED',
    last_sensor_update: slot.last_sensor_update,
    updated_at: slot.updated_at,
  };
}

function calculateParkingFee(entryTimeIso, exitTimeIso) {
  const start = new Date(entryTimeIso).getTime();
  const end = new Date(exitTimeIso).getTime();
  const diffMs = Math.max(0, end - start);
  const durationMinutes = Math.max(1, Math.round(diffMs / 60000));
  // Rounding policy: round UP to the next full billable hour (minimum 1 hour)
  const billableHours = Math.max(1, Math.ceil(durationMinutes / 60));
  const amount = Number((billableHours * HOURLY_RATE_EGP).toFixed(2));
  return {
    durationMinutes,
    billableHours,
    hourlyRate: HOURLY_RATE_EGP,
    amount,
    currency: 'EGP',
  };
}

module.exports = {
  db,
  initDatabase,
  VALID_SLOTS,
  HEARTBEAT_TIMEOUT_SECONDS,
  HOURLY_RATE_EGP,
  getDeviceStatus,
  computeDisplayStatus,
  formatSlot,
  calculateParkingFee,
};
