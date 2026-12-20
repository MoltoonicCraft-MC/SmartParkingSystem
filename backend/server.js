const express = require('express');
const cors = require('cors');
const {
  db,
  initDatabase,
  VALID_SLOTS,
  HOURLY_RATE_EGP,
  getDeviceStatus,
  formatSlot,
  calculateParkingFee,
} = require('./db');

initDatabase();

const app = express();
const PORT = process.env.PORT || 5001;
const ESP32_DEVICE_ID = process.env.ESP32_DEVICE_ID || 'ESP32_01';
const ESP32_DEVICE_TOKEN = process.env.ESP32_DEVICE_TOKEN || '123';

app.use(cors());
app.use(express.json());

// Device authentication middleware for all ESP32 hardware endpoints
function requireDeviceAuth(req, res, next) {
  if (!ESP32_DEVICE_TOKEN) {
    return res.status(503).json({
      success: false,
      error: 'ESP32_DEVICE_TOKEN is not configured on the server.',
    });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== ESP32_DEVICE_TOKEN) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized device credential.',
    });
  }

  const bodyDeviceId = req.body?.deviceId;
  if (bodyDeviceId && bodyDeviceId !== ESP32_DEVICE_ID) {
    return res.status(403).json({
      success: false,
      error: 'Device ID does not match authenticated credential.',
    });
  }

  next();
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Smart Parking System API (4 Physical Spaces)',
    slots: VALID_SLOTS,
    hourlyRateEGP: HOURLY_RATE_EGP,
    storage: process.env.SUPABASE_URL ? 'supabase-configured' : 'local-sqlite',
    device: getDeviceStatus(),
    timestamp: new Date().toISOString(),
  });
});

// =============================================================================
// PUBLIC / CUSTOMER PARKING ENDPOINTS
// =============================================================================

function handleGetSlots(req, res) {
  const device = getDeviceStatus();
  const rows = db.prepare('SELECT * FROM parking_spaces ORDER BY slot_number ASC').all();
  res.json({
    device,
    slots: rows.map((row) => formatSlot(row, device.online)),
  });
}
app.get('/api/parking/slots', handleGetSlots);
app.get('/api/slots', handleGetSlots);

function handleGetAvailability(req, res) {
  const device = getDeviceStatus();
  const rows = db.prepare('SELECT * FROM parking_spaces').all();
  const formatted = rows.map((r) => formatSlot(r, device.online));

  const total = formatted.length;
  const available = formatted.filter((s) => s.status === 'AVAILABLE').length;
  const occupied = formatted.filter((s) => s.status === 'OCCUPIED').length;
  const reserved = formatted.filter((s) => s.status === 'RESERVED').length;
  const unknown = formatted.filter((s) => s.status === 'UNKNOWN').length;
  const occupancyRate =
    device.online && total > 0 ? Math.round(((occupied + reserved) / total) * 100) : 0;

  res.json({
    total,
    available,
    occupied,
    reserved,
    unknown,
    occupancyRate,
    hourlyRateEGP: HOURLY_RATE_EGP,
    device,
    lastUpdated: new Date().toISOString(),
  });
}
app.get('/api/parking/availability', handleGetAvailability);
app.get('/api/availability', handleGetAvailability);

// =============================================================================
// CUSTOMER PROFILE / SIMPLE AUTH HELPERS
// (Uses email lookup for local SQLite; Supabase Auth JWT recommended in prod)
// =============================================================================

app.post('/api/customers/register', (req, res) => {
  const fullName = String(req.body.full_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phoneNumber = String(req.body.phone_number || '').trim();

  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ error: 'Please enter a valid full name.' });
  }
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const existing = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
  if (existing) {
    return res.json(existing);
  }

  const result = db
    .prepare('INSERT INTO customers (full_name, email, phone_number) VALUES (?, ?, ?)')
    .run(fullName, email, phoneNumber || null);

  const customer = db.prepare('SELECT id, full_name, email, phone_number, rfid_status, created_at FROM customers WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(customer);
});

app.get('/api/customers/profile', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ error: 'Email query parameter is required.' });
  }
  const customer = db
    .prepare('SELECT id, full_name, email, phone_number, rfid_card_id, rfid_status, created_at FROM customers WHERE email = ?')
    .get(email);

  if (!customer) {
    return res.status(404).json({ error: 'Customer account not found.' });
  }
  res.json(customer);
});

// =============================================================================
// CUSTOMER RESERVATIONS (BOOKINGS)
// =============================================================================

app.get('/api/bookings/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!email) {
    return res.json([]);
  }
  const customer = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
  if (!customer) {
    return res.json([]);
  }
  const rows = db
    .prepare(
      `SELECT r.*, s.slot_number, s.physical_status
       FROM reservations r
       JOIN parking_spaces s ON r.parking_slot_id = s.id
       WHERE r.customer_id = ?
       ORDER BY r.id DESC`
    )
    .all(customer.id);
  res.json(rows);
});

app.post('/api/bookings', (req, res) => {
  const customerName = String(req.body.customer_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phoneNumber = String(req.body.phone_number || '').trim();
  const slotNumber = String(req.body.slot_number || '').trim().toUpperCase();
  const reservationDate = String(req.body.reservation_date || req.body.booking_date || '').trim();
  const arrivalTime = String(req.body.arrival_time || '').trim();

  if (!customerName || customerName.length < 2) {
    return res.status(400).json({ error: 'Please enter a valid full name.' });
  }
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(400).json({ error: 'Please select a valid slot (P01, P02, P03, or P04).' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reservationDate)) {
    return res.status(400).json({ error: 'Please select a valid reservation date (YYYY-MM-DD).' });
  }
  if (!/^\d{2}:\d{2}$/.test(arrivalTime)) {
    return res.status(400).json({ error: 'Please select a valid arrival time (HH:MM).' });
  }

  const slot = db.prepare('SELECT * FROM parking_spaces WHERE slot_number = ?').get(slotNumber);
  if (!slot) {
    return res.status(404).json({ error: 'Parking space not found.' });
  }
  if (slot.physical_status === 'OCCUPIED') {
    return res.status(409).json({ error: `Slot ${slotNumber} is currently occupied.` });
  }
  if (slot.reservation_status === 'RESERVED') {
    return res.status(409).json({ error: `Slot ${slotNumber} is already reserved.` });
  }

  // Upsert customer record
  let customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
  if (!customer) {
    const cRes = db
      .prepare('INSERT INTO customers (full_name, email, phone_number) VALUES (?, ?, ?)')
      .run(customerName, email, phoneNumber || null);
    customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(cRes.lastInsertRowid);
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = db
      .prepare(
        `INSERT INTO reservations (customer_id, parking_slot_id, reservation_date, arrival_time, booking_status)
         VALUES (?, ?, ?, ?, 'RESERVED')`
      )
      .run(customer.id, slot.id, reservationDate, arrivalTime);

    db.prepare(
      `UPDATE parking_spaces SET reservation_status = 'RESERVED', updated_at = datetime('now') WHERE id = ?`
    ).run(slot.id);

    db.exec('COMMIT;');

    const created = db
      .prepare(
        `SELECT r.*, s.slot_number, c.full_name, c.email
         FROM reservations r
         JOIN parking_spaces s ON r.parking_slot_id = s.id
         JOIN customers c ON r.customer_id = c.id
         WHERE r.id = ?`
      )
      .get(result.lastInsertRowid);

    res.status(201).json(created);
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(409).json({ error: `Slot ${slotNumber} is already reserved.` });
  }
});

app.delete('/api/bookings/:id', (req, res) => {
  const id = Number(req.params.id);
  const booking = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
  if (!booking) {
    return res.status(404).json({ error: 'Reservation not found.' });
  }
  if (booking.booking_status !== 'RESERVED') {
    return res.status(400).json({ error: 'Only active reservations can be cancelled.' });
  }

  db.prepare("UPDATE reservations SET booking_status = 'CANCELLED' WHERE id = ?").run(id);
  db.prepare(
    `UPDATE parking_spaces SET reservation_status = 'AVAILABLE', updated_at = datetime('now') WHERE id = ?`
  ).run(booking.parking_slot_id);

  res.json({ message: 'Reservation cancelled successfully.', id });
});

// =============================================================================
// CUSTOMER PARKING SESSIONS & FEES
// =============================================================================

app.get('/api/sessions/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!email) return res.json([]);
  const customer = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
  if (!customer) return res.json([]);

  const rows = db
    .prepare(
      `SELECT ps.*, sp.slot_number, pf.amount AS fee_amount, pf.currency AS fee_currency, pf.payment_status
       FROM parking_sessions ps
       JOIN parking_spaces sp ON ps.parking_slot_id = sp.id
       LEFT JOIN parking_fees pf ON pf.parking_session_id = ps.id
       WHERE ps.customer_id = ?
       ORDER BY ps.id DESC`
    )
    .all(customer.id);
  res.json(rows);
});

app.get('/api/fees/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!email) return res.json([]);
  const customer = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
  if (!customer) return res.json([]);

  const rows = db
    .prepare(
      `SELECT pf.*, ps.entry_time, ps.exit_time, ps.duration_minutes, sp.slot_number
       FROM parking_fees pf
       JOIN parking_sessions ps ON pf.parking_session_id = ps.id
       JOIN parking_spaces sp ON ps.parking_slot_id = sp.id
       WHERE pf.customer_id = ?
       ORDER BY pf.id DESC`
    )
    .all(customer.id);
  res.json(rows);
});

// =============================================================================
// AUTHENTICATED ESP32 HARDWARE ENDPOINTS
// Require header: Authorization: Bearer <ESP32_DEVICE_TOKEN>
// =============================================================================

// 1. Heartbeat
app.post('/api/devices/heartbeat', requireDeviceAuth, (req, res) => {
  const deviceName = String(req.body.deviceId || ESP32_DEVICE_ID).trim();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO esp32_devices (device_name, device_status, last_heartbeat)
     VALUES (?, 'ONLINE', ?)
     ON CONFLICT(device_name) DO UPDATE SET device_status = 'ONLINE', last_heartbeat = ?`
  ).run(deviceName, now, now);

  res.json({
    success: true,
    deviceId: deviceName,
    status: 'ONLINE',
    lastHeartbeat: now,
  });
});

// 2. RFID Card Verification
app.post('/api/rfid/verify', requireDeviceAuth, (req, res) => {
  const cardId = String(req.body.cardId || '').trim();
  if (!cardId) {
    return res.status(400).json({
      success: false,
      authorized: false,
      message: 'cardId is required.',
    });
  }

  const customer = db
    .prepare('SELECT id, rfid_status FROM customers WHERE rfid_card_id = ?')
    .get(cardId);

  if (!customer) {
    return res.json({
      success: true,
      authorized: false,
      message: 'Unregistered RFID card',
    });
  }

  if (customer.rfid_status === 'BLOCKED') {
    return res.json({
      success: true,
      authorized: false,
      message: 'RFID card is blocked',
    });
  }

  res.json({
    success: true,
    authorized: true,
    customerId: String(customer.id),
    message: 'Access authorized',
  });
});

// 3. Sensor Occupancy Update
app.post('/api/sensors/update', requireDeviceAuth, (req, res) => {
  const slotIdRaw = req.body.slotId || req.body.slot_number;
  const { occupied } = req.body;

  if (!slotIdRaw || typeof occupied !== 'boolean') {
    return res.status(400).json({
      success: false,
      error: 'Expected JSON: { "deviceId": "ESP32_01", "slotId": "P01", "occupied": true }',
    });
  }

  const slotNumber = String(slotIdRaw).trim().toUpperCase();
  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(404).json({
      success: false,
      error: `Invalid slotId "${slotNumber}". Allowed slots: P01, P02, P03, P04.`,
    });
  }

  const now = new Date().toISOString();
  const physicalStatus = occupied ? 'OCCUPIED' : 'AVAILABLE';

  db.prepare(
    `UPDATE parking_spaces
     SET physical_status = ?, last_sensor_update = ?, updated_at = ?
     WHERE slot_number = ?`
  ).run(physicalStatus, now, now, slotNumber);

  // Also refresh device heartbeat on valid sensor update
  db.prepare(
    `UPDATE esp32_devices SET device_status = 'ONLINE', last_heartbeat = ? WHERE device_name = ?`
  ).run(now, ESP32_DEVICE_ID);

  const updated = db.prepare('SELECT * FROM parking_spaces WHERE slot_number = ?').get(slotNumber);
  res.json({
    success: true,
    slot: formatSlot(updated, true),
  });
});

// 4. Parking Entry Event -> Start Session
app.post('/api/parking/entry', requireDeviceAuth, (req, res) => {
  const slotNumber = String(req.body.slotId || req.body.slot_number || '').trim().toUpperCase();
  const cardId = String(req.body.cardId || '').trim();

  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(400).json({ success: false, error: 'Valid slotId (P01-P04) is required.' });
  }

  const slot = db.prepare('SELECT * FROM parking_spaces WHERE slot_number = ?').get(slotNumber);
  const existingSession = db
    .prepare("SELECT id FROM parking_sessions WHERE parking_slot_id = ? AND session_status = 'ACTIVE'")
    .get(slot.id);

  if (existingSession) {
    return res.status(409).json({
      success: false,
      error: `Slot ${slotNumber} already has an active parking session.`,
    });
  }

  let customerId = null;
  if (cardId) {
    const customer = db
      .prepare("SELECT id FROM customers WHERE rfid_card_id = ? AND rfid_status = 'ACTIVE'")
      .get(cardId);
    if (!customer) {
      return res.status(403).json({ success: false, error: 'RFID card is not authorized.' });
    }
    customerId = customer.id;
  }

  const reservation = db
    .prepare("SELECT id FROM reservations WHERE parking_slot_id = ? AND booking_status = 'RESERVED'")
    .get(slot.id);

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO parking_sessions (customer_id, parking_slot_id, reservation_id, entry_time, session_status)
       VALUES (?, ?, ?, ?, 'ACTIVE')`
    )
    .run(customerId, slot.id, reservation ? reservation.id : null, now);

  db.prepare(
    `UPDATE parking_spaces SET physical_status = 'OCCUPIED', last_sensor_update = ?, updated_at = ? WHERE id = ?`
  ).run(now, now, slot.id);

  res.status(201).json({
    success: true,
    sessionId: result.lastInsertRowid,
    slotId: slotNumber,
    entryTime: now,
  });
});

// 5. Parking Exit Event -> Close Session & Calculate Fee
app.post('/api/parking/exit', requireDeviceAuth, (req, res) => {
  const slotNumber = String(req.body.slotId || req.body.slot_number || '').trim().toUpperCase();
  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(400).json({ success: false, error: 'Valid slotId (P01-P04) is required.' });
  }

  const slot = db.prepare('SELECT * FROM parking_spaces WHERE slot_number = ?').get(slotNumber);
  const session = db
    .prepare("SELECT * FROM parking_sessions WHERE parking_slot_id = ? AND session_status = 'ACTIVE'")
    .get(slot.id);

  if (!session) {
    return res.status(404).json({ success: false, error: `No active session found for ${slotNumber}.` });
  }

  const exitTime = new Date().toISOString();
  const fee = calculateParkingFee(session.entry_time, exitTime);

  db.prepare(
    `UPDATE parking_sessions
     SET exit_time = ?, duration_minutes = ?, session_status = 'COMPLETED'
     WHERE id = ?`
  ).run(exitTime, fee.durationMinutes, session.id);

  if (session.reservation_id) {
    db.prepare("UPDATE reservations SET booking_status = 'COMPLETED' WHERE id = ?").run(
      session.reservation_id
    );
  }

  db.prepare(
    `UPDATE parking_spaces
     SET physical_status = 'AVAILABLE', reservation_status = 'AVAILABLE', last_sensor_update = ?, updated_at = ?
     WHERE id = ?`
  ).run(exitTime, exitTime, slot.id);

  db.prepare(
    `INSERT INTO parking_fees (customer_id, parking_session_id, amount, currency, calculation_status, payment_status)
     VALUES (?, ?, ?, ?, 'CALCULATED', 'UNPAID')`
  ).run(session.customer_id, session.id, fee.amount, fee.currency);

  res.json({
    success: true,
    sessionId: session.id,
    slotId: slotNumber,
    entryTime: session.entry_time,
    exitTime,
    durationMinutes: fee.durationMinutes,
    billableHours: fee.billableHours,
    amount: fee.amount,
    currency: fee.currency,
    paymentStatus: 'UNPAID',
  });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Smart Parking Backend running at http://localhost:${PORT}`);
    console.log(`Configured physical spaces: ${VALID_SLOTS.join(', ')}`);
  });
}

module.exports = app;
