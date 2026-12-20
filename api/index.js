const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory store for Vercel serverless (zero native dependencies, works on all Node versions)
let nextSlotId = 1;
let nextBookingId = 1;
const slots = [];
const bookings = [];

function computeDisplayStatus(physicalStatus, reservationStatus) {
  if (physicalStatus === 'OCCUPIED') return 'OCCUPIED';
  if (reservationStatus === 'RESERVED') return 'RESERVED';
  return 'AVAILABLE';
}

function seed() {
  if (slots.length > 0) return;

  const now = new Date().toISOString();
  const sampleOccupied = new Set(['P02', 'P05', 'P09', 'P14', 'P18']);
  const sampleReserved = new Set(['P03', 'P11']);

  for (let i = 1; i <= 20; i++) {
    const slotNumber = `P${String(i).padStart(2, '0')}`;
    const isOccupied = sampleOccupied.has(slotNumber);
    const isReserved = sampleReserved.has(slotNumber);
    const physicalStatus = isOccupied ? 'OCCUPIED' : 'AVAILABLE';
    const reservationStatus = isReserved ? 'RESERVED' : 'AVAILABLE';

    slots.push({
      id: nextSlotId++,
      slot_number: slotNumber,
      physical_status: physicalStatus,
      reservation_status: reservationStatus,
      status: computeDisplayStatus(physicalStatus, reservationStatus),
      last_sensor_update: isOccupied ? now : null,
    });
  }

  const today = now.split('T')[0];
  const p03 = slots.find((s) => s.slot_number === 'P03');
  const p11 = slots.find((s) => s.slot_number === 'P11');

  if (p03) {
    bookings.push({
      id: nextBookingId++,
      customer_name: 'Ali Hassan',
      vehicle_plate: 'ABC-1234',
      parking_slot_id: p03.id,
      booking_date: today,
      arrival_time: '10:30',
      booking_status: 'RESERVED',
      created_at: now,
    });
  }
  if (p11) {
    bookings.push({
      id: nextBookingId++,
      customer_name: 'Sara Ahmed',
      vehicle_plate: 'XYZ-5678',
      parking_slot_id: p11.id,
      booking_date: today,
      arrival_time: '14:00',
      booking_status: 'RESERVED',
      created_at: now,
    });
  }
}

function formatSlot(slot) {
  const activeBooking = bookings
    .filter((b) => b.parking_slot_id === slot.id && b.booking_status === 'RESERVED')
    .sort((a, b) => b.id - a.id)[0] || null;

  return {
    ...slot,
    is_reserved_and_occupied:
      slot.physical_status === 'OCCUPIED' && slot.reservation_status === 'RESERVED',
    active_booking: activeBooking,
  };
}

function syncSlotStatus(slot) {
  const hasActive = bookings.some(
    (b) => b.parking_slot_id === slot.id && b.booking_status === 'RESERVED'
  );
  slot.reservation_status = hasActive ? 'RESERVED' : 'AVAILABLE';
  slot.status = computeDisplayStatus(slot.physical_status, slot.reservation_status);
}

seed();

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Smart Parking Management System API (Vercel)',
    esp32_endpoint: 'POST /api/sensors/update',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/slots', (req, res) => {
  const sorted = [...slots].sort((a, b) => a.slot_number.localeCompare(b.slot_number));
  res.json(sorted.map(formatSlot));
});

app.get('/api/availability', (req, res) => {
  const total = slots.length;
  const occupied = slots.filter((s) => s.physical_status === 'OCCUPIED').length;
  const reserved = slots.filter(
    (s) => s.physical_status === 'AVAILABLE' && s.reservation_status === 'RESERVED'
  ).length;
  const available = slots.filter(
    (s) => s.physical_status === 'AVAILABLE' && s.reservation_status === 'AVAILABLE'
  ).length;
  const totalReservedBookings = slots.filter((s) => s.reservation_status === 'RESERVED').length;
  const reservedAndOccupied = slots.filter(
    (s) => s.physical_status === 'OCCUPIED' && s.reservation_status === 'RESERVED'
  ).length;
  const occupancyRate = total > 0 ? Math.round(((occupied + reserved) / total) * 100) : 0;

  res.json({
    total,
    available,
    occupied,
    reserved,
    totalReservedBookings,
    reservedAndOccupied,
    occupancyRate,
    lastUpdated: new Date().toISOString(),
  });
});

app.post('/api/slots', (req, res) => {
  const rawSlotNumber = String(req.body.slot_number || '').trim().toUpperCase();
  if (!rawSlotNumber) {
    return res.status(400).json({ error: 'Slot number is required (e.g., P21).' });
  }
  if (slots.some((s) => s.slot_number === rawSlotNumber)) {
    return res.status(409).json({ error: `Parking slot ${rawSlotNumber} already exists.` });
  }
  const slot = {
    id: nextSlotId++,
    slot_number: rawSlotNumber,
    physical_status: 'AVAILABLE',
    reservation_status: 'AVAILABLE',
    status: 'AVAILABLE',
    last_sensor_update: null,
  };
  slots.push(slot);
  res.status(201).json(formatSlot(slot));
});

app.delete('/api/slots/:id', (req, res) => {
  const slotId = Number(req.params.id);
  const idx = slots.findIndex((s) => s.id === slotId);
  if (idx === -1) {
    return res.status(404).json({ error: 'Parking slot not found.' });
  }
  const [removed] = slots.splice(idx, 1);
  for (let i = bookings.length - 1; i >= 0; i--) {
    if (bookings[i].parking_slot_id === slotId) bookings.splice(i, 1);
  }
  res.json({ message: `Slot ${removed.slot_number} removed successfully.` });
});

app.patch('/api/slots/:id/status', (req, res) => {
  const slot = slots.find((s) => s.id === Number(req.params.id));
  if (!slot) {
    return res.status(404).json({ error: 'Parking slot not found.' });
  }
  const { status, physical_status } = req.body;
  if (physical_status === 'OCCUPIED' || physical_status === 'AVAILABLE') {
    slot.physical_status = physical_status;
  } else if (status === 'OCCUPIED') {
    slot.physical_status = 'OCCUPIED';
  } else if (status === 'AVAILABLE' || status === 'RESERVED') {
    slot.physical_status = 'AVAILABLE';
    if (status === 'RESERVED') slot.reservation_status = 'RESERVED';
  } else {
    return res.status(400).json({ error: 'Invalid status. Use AVAILABLE, OCCUPIED, or RESERVED.' });
  }
  slot.status = computeDisplayStatus(slot.physical_status, slot.reservation_status);
  slot.last_sensor_update = new Date().toISOString();
  res.json(formatSlot(slot));
});

app.post('/api/sensors/update', (req, res) => {
  const slotIdRaw = req.body.slotId || req.body.slot_number;
  const { occupied } = req.body;
  if (!slotIdRaw || typeof occupied !== 'boolean') {
    return res.status(400).json({
      error: 'Invalid payload. Expected JSON: { "slotId": "P01", "occupied": true }',
    });
  }
  const slotNumber = String(slotIdRaw).trim().toUpperCase();
  const slot = slots.find((s) => s.slot_number === slotNumber);
  if (!slot) {
    return res.status(404).json({ error: `Parking slot "${slotNumber}" not found.` });
  }
  slot.physical_status = occupied ? 'OCCUPIED' : 'AVAILABLE';
  slot.status = computeDisplayStatus(slot.physical_status, slot.reservation_status);
  slot.last_sensor_update = new Date().toISOString();

  res.json({
    success: true,
    message: `Sensor update applied for ${slotNumber}: physical status is now ${slot.physical_status}.`,
    slot: formatSlot(slot),
  });
});

app.get('/api/bookings', (req, res) => {
  const rows = [...bookings]
    .sort((a, b) => b.id - a.id)
    .map((b) => {
      const slot = slots.find((s) => s.id === b.parking_slot_id);
      return {
        ...b,
        slot_number: slot?.slot_number || '',
        physical_status: slot?.physical_status || 'AVAILABLE',
        slot_status: slot?.status || 'AVAILABLE',
      };
    });
  res.json(rows);
});

app.get('/api/bookings/:id', (req, res) => {
  const b = bookings.find((x) => x.id === Number(req.params.id));
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  const slot = slots.find((s) => s.id === b.parking_slot_id);
  res.json({
    ...b,
    slot_number: slot?.slot_number || '',
    physical_status: slot?.physical_status || 'AVAILABLE',
    reservation_status: slot?.reservation_status || 'AVAILABLE',
    slot_status: slot?.status || 'AVAILABLE',
  });
});

app.post('/api/bookings', (req, res) => {
  const customerName = String(req.body.customer_name || '').trim();
  const vehiclePlate = String(req.body.vehicle_plate || '').trim().toUpperCase();
  const parkingSlotId = Number(req.body.parking_slot_id);
  const bookingDate = String(req.body.booking_date || '').trim();
  const arrivalTime = String(req.body.arrival_time || '').trim();

  if (!customerName || customerName.length < 2) {
    return res.status(400).json({ error: 'Please enter a valid customer name.' });
  }
  if (!vehiclePlate || vehiclePlate.length < 2) {
    return res.status(400).json({ error: 'Please enter a valid vehicle plate number.' });
  }
  if (!parkingSlotId) {
    return res.status(400).json({ error: 'Please select a parking slot.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
    return res.status(400).json({ error: 'Please select a valid booking date (YYYY-MM-DD).' });
  }
  if (!/^\d{2}:\d{2}$/.test(arrivalTime)) {
    return res.status(400).json({ error: 'Please select a valid arrival time (HH:MM).' });
  }

  const slot = slots.find((s) => s.id === parkingSlotId);
  if (!slot) {
    return res.status(404).json({ error: 'Selected parking slot does not exist.' });
  }
  if (slot.physical_status === 'OCCUPIED') {
    return res.status(409).json({
      error: `Slot ${slot.slot_number} is currently physically occupied and cannot be reserved.`,
    });
  }
  const hasActive = bookings.some(
    (b) => b.parking_slot_id === parkingSlotId && b.booking_status === 'RESERVED'
  );
  if (hasActive || slot.reservation_status === 'RESERVED') {
    return res.status(409).json({
      error: `Slot ${slot.slot_number} is already reserved. Please choose another available slot.`,
    });
  }

  const booking = {
    id: nextBookingId++,
    customer_name: customerName,
    vehicle_plate: vehiclePlate,
    parking_slot_id: parkingSlotId,
    booking_date: bookingDate,
    arrival_time: arrivalTime,
    booking_status: 'RESERVED',
    created_at: new Date().toISOString(),
  };
  bookings.push(booking);
  syncSlotStatus(slot);

  res.status(201).json({
    ...booking,
    slot_number: slot.slot_number,
    physical_status: slot.physical_status,
    slot_status: slot.status,
  });
});

function handleCancelBooking(req, res) {
  const booking = bookings.find((b) => b.id === Number(req.params.id));
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.booking_status === 'CANCELLED') {
    return res.status(400).json({ error: 'This booking is already cancelled.' });
  }
  booking.booking_status = 'CANCELLED';
  const slot = slots.find((s) => s.id === booking.parking_slot_id);
  if (slot) syncSlotStatus(slot);

  res.json({
    message: 'Reservation cancelled successfully.',
    booking: {
      ...booking,
      slot_number: slot?.slot_number || '',
      physical_status: slot?.physical_status || 'AVAILABLE',
      slot_status: slot?.status || 'AVAILABLE',
    },
    slot: slot ? formatSlot(slot) : null,
  });
}

app.delete('/api/bookings/:id', handleCancelBooking);
app.post('/api/bookings/:id/cancel', handleCancelBooking);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

module.exports = app;
