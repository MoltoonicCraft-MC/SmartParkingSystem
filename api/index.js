const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const VALID_SLOTS = ['P01', 'P02', 'P03', 'P04'];
const ESP32_DEVICE_ID = process.env.ESP32_DEVICE_ID || 'ESP32_01';
const ESP32_DEVICE_TOKEN = process.env.ESP32_DEVICE_TOKEN || '123';
const HEARTBEAT_TIMEOUT_SECONDS = Number(process.env.HEARTBEAT_TIMEOUT_SECONDS || 30);
const HOURLY_RATE_EGP = Number(process.env.HOURLY_RATE_EGP || 20);

// Zero-sample-data store for Vercel serverless (until SUPABASE_URL is connected)
const parkingSpaces = VALID_SLOTS.map((slot_number, idx) => ({
  id: idx + 1,
  slot_number,
  physical_status: 'UNKNOWN',
  reservation_status: 'AVAILABLE',
  last_sensor_update: null,
  updated_at: new Date().toISOString(),
}));

const customers = [];
const reservations = [];
const parkingSessions = [];
const parkingFees = [];
const deviceState = {
  device_name: ESP32_DEVICE_ID,
  device_status: 'OFFLINE',
  last_heartbeat: null,
};

let nextCustomerId = 1;
let nextReservationId = 1;
let nextSessionId = 1;
let nextFeeId = 1;

function getDeviceStatus() {
  if (!deviceState.last_heartbeat) {
    return {
      deviceName: deviceState.device_name,
      status: 'OFFLINE',
      online: false,
      lastHeartbeat: null,
      timeoutSeconds: HEARTBEAT_TIMEOUT_SECONDS,
      warning: 'Parking sensor connection lost. Availability information may be outdated.',
    };
  }
  const ageSeconds = (Date.now() - new Date(deviceState.last_heartbeat).getTime()) / 1000;
  const online = ageSeconds <= HEARTBEAT_TIMEOUT_SECONDS;
  deviceState.device_status = online ? 'ONLINE' : 'OFFLINE';
  return {
    deviceName: deviceState.device_name,
    status: deviceState.device_status,
    online,
    lastHeartbeat: deviceState.last_heartbeat,
    timeoutSeconds: HEARTBEAT_TIMEOUT_SECONDS,
    warning: online
      ? null
      : 'Parking sensor connection lost. Availability information may be outdated.',
  };
}

function formatSlot(slot, isDeviceOnline) {
  let status = 'UNKNOWN';
  if (!isDeviceOnline) {
    status = slot.reservation_status === 'RESERVED' ? 'RESERVED' : 'UNKNOWN';
  } else if (slot.physical_status === 'OCCUPIED') {
    status = 'OCCUPIED';
  } else if (slot.reservation_status === 'RESERVED') {
    status = 'RESERVED';
  } else if (slot.physical_status === 'AVAILABLE') {
    status = 'AVAILABLE';
  }

  return {
    ...slot,
    physical_status: isDeviceOnline ? slot.physical_status : 'UNKNOWN',
    status,
    is_reserved_and_occupied:
      isDeviceOnline &&
      slot.physical_status === 'OCCUPIED' &&
      slot.reservation_status === 'RESERVED',
  };
}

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
    return res.status(401).json({ success: false, error: 'Unauthorized device credential.' });
  }
  if (req.body?.deviceId && req.body.deviceId !== ESP32_DEVICE_ID) {
    return res.status(403).json({ success: false, error: 'Device ID mismatch.' });
  }
  next();
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Smart Parking System API (Vercel - 4 Physical Spaces)',
    slots: VALID_SLOTS,
    hourlyRateEGP: HOURLY_RATE_EGP,
    storage: process.env.SUPABASE_URL ? 'supabase-configured' : 'serverless-memory-no-sample-data',
    device: getDeviceStatus(),
    timestamp: new Date().toISOString(),
  });
});

function handleSlots(req, res) {
  const device = getDeviceStatus();
  res.json({
    device,
    slots: parkingSpaces.map((s) => formatSlot(s, device.online)),
  });
}
app.get('/api/parking/slots', handleSlots);
app.get('/api/slots', handleSlots);

function handleAvailability(req, res) {
  const device = getDeviceStatus();
  const formatted = parkingSpaces.map((s) => formatSlot(s, device.online));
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
app.get('/api/parking/availability', handleAvailability);
app.get('/api/availability', handleAvailability);

app.post('/api/customers/register', (req, res) => {
  const fullName = String(req.body.full_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phoneNumber = String(req.body.phone_number || '').trim();
  if (!fullName || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid full_name and email are required.' });
  }
  const existing = customers.find((c) => c.email === email);
  if (existing) return res.json(existing);
  const customer = {
    id: nextCustomerId++,
    full_name: fullName,
    email,
    phone_number: phoneNumber || null,
    rfid_card_id: null,
    rfid_status: 'ACTIVE',
    created_at: new Date().toISOString(),
  };
  customers.push(customer);
  res.status(201).json(customer);
});

app.get('/api/customers/profile', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  const customer = customers.find((c) => c.email === email);
  if (!customer) return res.status(404).json({ error: 'Customer account not found.' });
  res.json(customer);
});

app.get('/api/bookings/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  const customer = customers.find((c) => c.email === email);
  if (!customer) return res.json([]);
  const rows = reservations
    .filter((r) => r.customer_id === customer.id)
    .sort((a, b) => b.id - a.id)
    .map((r) => {
      const slot = parkingSpaces.find((s) => s.id === r.parking_slot_id);
      return { ...r, slot_number: slot?.slot_number || '' };
    });
  res.json(rows);
});

app.post('/api/bookings', (req, res) => {
  const customerName = String(req.body.customer_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phoneNumber = String(req.body.phone_number || '').trim();
  const slotNumber = String(req.body.slot_number || '').trim().toUpperCase();
  const reservationDate = String(req.body.reservation_date || req.body.booking_date || '').trim();
  const arrivalTime = String(req.body.arrival_time || '').trim();

  if (!customerName || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid name and email.' });
  }
  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(400).json({ error: 'Select a valid slot (P01, P02, P03, or P04).' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reservationDate) || !/^\d{2}:\d{2}$/.test(arrivalTime)) {
    return res.status(400).json({ error: 'Select a valid date and arrival time.' });
  }

  const slot = parkingSpaces.find((s) => s.slot_number === slotNumber);
  if (slot.physical_status === 'OCCUPIED') {
    return res.status(409).json({ error: `Slot ${slotNumber} is currently occupied.` });
  }
  if (slot.reservation_status === 'RESERVED') {
    return res.status(409).json({ error: `Slot ${slotNumber} is already reserved.` });
  }

  let customer = customers.find((c) => c.email === email);
  if (!customer) {
    customer = {
      id: nextCustomerId++,
      full_name: customerName,
      email,
      phone_number: phoneNumber || null,
      rfid_card_id: null,
      rfid_status: 'ACTIVE',
      created_at: new Date().toISOString(),
    };
    customers.push(customer);
  }

  const booking = {
    id: nextReservationId++,
    customer_id: customer.id,
    parking_slot_id: slot.id,
    slot_number: slot.slot_number,
    reservation_date: reservationDate,
    arrival_time: arrivalTime,
    booking_status: 'RESERVED',
    created_at: new Date().toISOString(),
  };
  reservations.push(booking);
  slot.reservation_status = 'RESERVED';
  slot.updated_at = new Date().toISOString();

  res.status(201).json({ ...booking, full_name: customer.full_name, email: customer.email });
});

app.delete('/api/bookings/:id', (req, res) => {
  const booking = reservations.find((r) => r.id === Number(req.params.id));
  if (!booking) return res.status(404).json({ error: 'Reservation not found.' });
  if (booking.booking_status !== 'RESERVED') {
    return res.status(400).json({ error: 'Only active reservations can be cancelled.' });
  }
  booking.booking_status = 'CANCELLED';
  const slot = parkingSpaces.find((s) => s.id === booking.parking_slot_id);
  if (slot) {
    slot.reservation_status = 'AVAILABLE';
    slot.updated_at = new Date().toISOString();
  }
  res.json({ message: 'Reservation cancelled successfully.', id: booking.id });
});

app.get('/api/sessions/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  const customer = customers.find((c) => c.email === email);
  if (!customer) return res.json([]);
  res.json(parkingSessions.filter((s) => s.customer_id === customer.id));
});

app.get('/api/fees/my', (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase();
  const customer = customers.find((c) => c.email === email);
  if (!customer) return res.json([]);
  res.json(parkingFees.filter((f) => f.customer_id === customer.id));
});

// Authenticated ESP32 routes
app.post('/api/devices/heartbeat', requireDeviceAuth, (req, res) => {
  const now = new Date().toISOString();
  deviceState.device_status = 'ONLINE';
  deviceState.last_heartbeat = now;
  res.json({ success: true, deviceId: ESP32_DEVICE_ID, status: 'ONLINE', lastHeartbeat: now });
});

app.post('/api/rfid/verify', requireDeviceAuth, (req, res) => {
  const cardId = String(req.body.cardId || '').trim();
  if (!cardId) {
    return res.status(400).json({ success: false, authorized: false, message: 'cardId is required.' });
  }
  const customer = customers.find((c) => c.rfid_card_id === cardId);
  if (!customer) {
    return res.json({ success: true, authorized: false, message: 'Unregistered RFID card' });
  }
  if (customer.rfid_status === 'BLOCKED') {
    return res.json({ success: true, authorized: false, message: 'RFID card is blocked' });
  }
  res.json({
    success: true,
    authorized: true,
    customerId: String(customer.id),
    message: 'Access authorized',
  });
});

app.post('/api/sensors/update', requireDeviceAuth, (req, res) => {
  const slotNumber = String(req.body.slotId || '').trim().toUpperCase();
  const { occupied } = req.body;
  if (!VALID_SLOTS.includes(slotNumber) || typeof occupied !== 'boolean') {
    return res.status(400).json({ success: false, error: 'Expected slotId (P01-P04) and boolean occupied.' });
  }
  const now = new Date().toISOString();
  const slot = parkingSpaces.find((s) => s.slot_number === slotNumber);
  slot.physical_status = occupied ? 'OCCUPIED' : 'AVAILABLE';
  slot.last_sensor_update = now;
  slot.updated_at = now;
  deviceState.device_status = 'ONLINE';
  deviceState.last_heartbeat = now;
  res.json({ success: true, slot: formatSlot(slot, true) });
});

app.post('/api/parking/entry', requireDeviceAuth, (req, res) => {
  const slotNumber = String(req.body.slotId || '').trim().toUpperCase();
  if (!VALID_SLOTS.includes(slotNumber)) {
    return res.status(400).json({ success: false, error: 'Valid slotId (P01-P04) required.' });
  }
  const slot = parkingSpaces.find((s) => s.slot_number === slotNumber);
  if (parkingSessions.some((s) => s.parking_slot_id === slot.id && s.session_status === 'ACTIVE')) {
    return res.status(409).json({ success: false, error: `Active session already exists for ${slotNumber}.` });
  }
  const now = new Date().toISOString();
  const session = {
    id: nextSessionId++,
    customer_id: null,
    parking_slot_id: slot.id,
    slot_number: slotNumber,
    entry_time: now,
    exit_time: null,
    duration_minutes: null,
    session_status: 'ACTIVE',
  };
  parkingSessions.push(session);
  slot.physical_status = 'OCCUPIED';
  slot.last_sensor_update = now;
  res.status(201).json({ success: true, sessionId: session.id, slotId: slotNumber, entryTime: now });
});

app.post('/api/parking/exit', requireDeviceAuth, (req, res) => {
  const slotNumber = String(req.body.slotId || '').trim().toUpperCase();
  const slot = parkingSpaces.find((s) => s.slot_number === slotNumber);
  if (!slot) return res.status(404).json({ success: false, error: 'Invalid slotId.' });
  const session = parkingSessions.find(
    (s) => s.parking_slot_id === slot.id && s.session_status === 'ACTIVE'
  );
  if (!session) return res.status(404).json({ success: false, error: 'No active session found.' });

  const exitTime = new Date().toISOString();
  const durationMinutes = Math.max(
    1,
    Math.round((new Date(exitTime).getTime() - new Date(session.entry_time).getTime()) / 60000)
  );
  const billableHours = Math.max(1, Math.ceil(durationMinutes / 60));
  const amount = Number((billableHours * HOURLY_RATE_EGP).toFixed(2));

  session.exit_time = exitTime;
  session.duration_minutes = durationMinutes;
  session.session_status = 'COMPLETED';
  slot.physical_status = 'AVAILABLE';
  slot.reservation_status = 'AVAILABLE';
  slot.last_sensor_update = exitTime;

  const fee = {
    id: nextFeeId++,
    customer_id: session.customer_id,
    parking_session_id: session.id,
    slot_number: slotNumber,
    amount,
    currency: 'EGP',
    calculation_status: 'CALCULATED',
    payment_status: 'UNPAID',
    created_at: exitTime,
  };
  parkingFees.push(fee);

  res.json({ success: true, ...fee, durationMinutes, billableHours, entryTime: session.entry_time, exitTime });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

module.exports = app;
