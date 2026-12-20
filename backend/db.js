const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.VERCEL
  ? path.join('/tmp', 'parking.db')
  : path.join(__dirname, 'parking.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS parking_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_number TEXT UNIQUE NOT NULL,
      physical_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (physical_status IN ('AVAILABLE', 'OCCUPIED')),
      reservation_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (reservation_status IN ('AVAILABLE', 'RESERVED')),
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED')),
      last_sensor_update TEXT
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      vehicle_plate TEXT NOT NULL,
      parking_slot_id INTEGER NOT NULL,
      booking_date TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      booking_status TEXT NOT NULL DEFAULT 'RESERVED' CHECK (booking_status IN ('RESERVED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parking_slot_id) REFERENCES parking_slots(id) ON DELETE CASCADE
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM parking_slots').get();
  if (countRow.count === 0) {
    const insertSlot = db.prepare(`
      INSERT INTO parking_slots (slot_number, physical_status, reservation_status, status, last_sensor_update)
      VALUES (?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    // Sample occupied slots (simulating sensor detections) and reserved slots
    const sampleOccupied = new Set(['P02', 'P05', 'P09', 'P14', 'P18']);
    const sampleReserved = new Set(['P03', 'P11']);

    for (let i = 1; i <= 20; i++) {
      const slotNumber = `P${String(i).padStart(2, '0')}`;
      const isOccupied = sampleOccupied.has(slotNumber);
      const isReserved = sampleReserved.has(slotNumber);
      const physicalStatus = isOccupied ? 'OCCUPIED' : 'AVAILABLE';
      const reservationStatus = isReserved ? 'RESERVED' : 'AVAILABLE';
      const status = isOccupied ? 'OCCUPIED' : isReserved ? 'RESERVED' : 'AVAILABLE';

      insertSlot.run(slotNumber, physicalStatus, reservationStatus, status, isOccupied ? now : null);
    }

    // Create matching active bookings for the sample reserved slots
    const insertBooking = db.prepare(`
      INSERT INTO bookings (customer_name, vehicle_plate, parking_slot_id, booking_date, arrival_time, booking_status)
      VALUES (?, ?, ?, ?, ?, 'RESERVED')
    `);

    const today = new Date().toISOString().split('T')[0];
    const p03 = db.prepare('SELECT id FROM parking_slots WHERE slot_number = ?').get('P03');
    const p11 = db.prepare('SELECT id FROM parking_slots WHERE slot_number = ?').get('P11');

    if (p03) {
      insertBooking.run('Ali Hassan', 'ABC-1234', p03.id, today, '10:30');
    }
    if (p11) {
      insertBooking.run('Sara Ahmed', 'XYZ-5678', p11.id, today, '14:00');
    }
  }
}

function computeDisplayStatus(physicalStatus, reservationStatus) {
  if (physicalStatus === 'OCCUPIED') return 'OCCUPIED';
  if (reservationStatus === 'RESERVED') return 'RESERVED';
  return 'AVAILABLE';
}

function syncSlotStatus(slotId) {
  const slot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
  if (!slot) return null;

  const activeBooking = db
    .prepare("SELECT COUNT(*) AS count FROM bookings WHERE parking_slot_id = ? AND booking_status = 'RESERVED'")
    .get(slotId);

  const reservationStatus = activeBooking.count > 0 ? 'RESERVED' : 'AVAILABLE';
  const status = computeDisplayStatus(slot.physical_status, reservationStatus);

  db.prepare('UPDATE parking_slots SET reservation_status = ?, status = ? WHERE id = ?').run(
    reservationStatus,
    status,
    slotId
  );

  return db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
}

function formatSlot(slot) {
  if (!slot) return null;
  const activeBooking = db
    .prepare(
      `SELECT id, customer_name, vehicle_plate, booking_date, arrival_time, booking_status, created_at
       FROM bookings
       WHERE parking_slot_id = ? AND booking_status = 'RESERVED'
       ORDER BY id DESC LIMIT 1`
    )
    .get(slot.id);

  return {
    ...slot,
    is_reserved_and_occupied:
      slot.physical_status === 'OCCUPIED' && slot.reservation_status === 'RESERVED',
    active_booking: activeBooking || null,
  };
}

module.exports = {
  db,
  initDatabase,
  computeDisplayStatus,
  syncSlotStatus,
  formatSlot,
};
