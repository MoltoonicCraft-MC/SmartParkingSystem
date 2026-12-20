const express = require('express');
const cors = require('cors');
const { db, initDatabase, computeDisplayStatus, syncSlotStatus, formatSlot } = require('./db');

initDatabase();

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// Helper: simple health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Smart Parking Management System API',
    esp32_endpoint: 'POST /api/sensors/update',
    timestamp: new Date().toISOString(),
  });
});

// GET /api/slots - get all parking slots
app.get('/api/slots', (req, res) => {
  try {
    const slots = db.prepare('SELECT * FROM parking_slots ORDER BY slot_number ASC').all();
    res.json(slots.map(formatSlot));
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve parking slots.' });
  }
});

// GET /api/availability - summary statistics
app.get('/api/availability', (req, res) => {
  try {
    const slots = db.prepare('SELECT * FROM parking_slots').all();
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
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve parking availability.' });
  }
});

// POST /api/slots - admin add a new parking slot
app.post('/api/slots', (req, res) => {
  try {
    const rawSlotNumber = String(req.body.slot_number || '').trim().toUpperCase();
    if (!rawSlotNumber) {
      return res.status(400).json({ error: 'Slot number is required (e.g., P21).' });
    }

    const existing = db
      .prepare('SELECT id FROM parking_slots WHERE slot_number = ?')
      .get(rawSlotNumber);
    if (existing) {
      return res.status(409).json({ error: `Parking slot ${rawSlotNumber} already exists.` });
    }

    const result = db
      .prepare(
        `INSERT INTO parking_slots (slot_number, physical_status, reservation_status, status)
         VALUES (?, 'AVAILABLE', 'AVAILABLE', 'AVAILABLE')`
      )
      .run(rawSlotNumber);

    const newSlot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(formatSlot(newSlot));
  } catch (err) {
    res.status(500).json({ error: 'Failed to create parking slot.' });
  }
});

// DELETE /api/slots/:id - admin remove a parking slot
app.delete('/api/slots/:id', (req, res) => {
  try {
    const slotId = Number(req.params.id);
    const slot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
    if (!slot) {
      return res.status(404).json({ error: 'Parking slot not found.' });
    }

    db.prepare('DELETE FROM parking_slots WHERE id = ?').run(slotId);
    res.json({ message: `Slot ${slot.slot_number} removed successfully.` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete parking slot.' });
  }
});

// PATCH /api/slots/:id/status - admin manually update physical or display status
app.patch('/api/slots/:id/status', (req, res) => {
  try {
    const slotId = Number(req.params.id);
    const slot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
    if (!slot) {
      return res.status(404).json({ error: 'Parking slot not found.' });
    }

    const { status, physical_status } = req.body;
    let nextPhysical = slot.physical_status;

    if (physical_status === 'OCCUPIED' || physical_status === 'AVAILABLE') {
      nextPhysical = physical_status;
    } else if (status === 'OCCUPIED') {
      nextPhysical = 'OCCUPIED';
    } else if (status === 'AVAILABLE') {
      nextPhysical = 'AVAILABLE';
    } else if (status === 'RESERVED') {
      // Setting to RESERVED marks physical as AVAILABLE and reservation as RESERVED
      nextPhysical = 'AVAILABLE';
    } else {
      return res.status(400).json({ error: 'Invalid status. Use AVAILABLE, OCCUPIED, or RESERVED.' });
    }

    const nextReservation = status === 'RESERVED' ? 'RESERVED' : slot.reservation_status;
    const nextStatus = computeDisplayStatus(nextPhysical, nextReservation);

    db.prepare(
      `UPDATE parking_slots
       SET physical_status = ?, reservation_status = ?, status = ?, last_sensor_update = ?
       WHERE id = ?`
    ).run(nextPhysical, nextReservation, nextStatus, new Date().toISOString(), slotId);

    const updated = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
    res.json(formatSlot(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update parking slot status.' });
  }
});

// POST /api/sensors/update - ESP32 Wi-Fi HTTP sensor endpoint
app.post('/api/sensors/update', (req, res) => {
  try {
    const slotIdRaw = req.body.slotId || req.body.slot_number;
    const { occupied } = req.body;

    if (!slotIdRaw || typeof occupied !== 'boolean') {
      return res.status(400).json({
        error: 'Invalid payload. Expected JSON: { "slotId": "P01", "occupied": true }',
      });
    }

    const slotNumber = String(slotIdRaw).trim().toUpperCase();
    const slot = db.prepare('SELECT * FROM parking_slots WHERE slot_number = ?').get(slotNumber);

    if (!slot) {
      return res.status(404).json({ error: `Parking slot "${slotNumber}" not found.` });
    }

    const physicalStatus = occupied ? 'OCCUPIED' : 'AVAILABLE';
    const nextStatus = computeDisplayStatus(physicalStatus, slot.reservation_status);
    const updatedAt = new Date().toISOString();

    db.prepare(
      `UPDATE parking_slots
       SET physical_status = ?, status = ?, last_sensor_update = ?
       WHERE id = ?`
    ).run(physicalStatus, nextStatus, updatedAt, slot.id);

    const updatedSlot = formatSlot(
      db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slot.id)
    );

    res.json({
      success: true,
      message: `Sensor update applied for ${slotNumber}: physical status is now ${physicalStatus}.`,
      slot: updatedSlot,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to process sensor update.' });
  }
});

// GET /api/bookings - get all bookings
app.get('/api/bookings', (req, res) => {
  try {
    const rows = db
      .prepare(
        `SELECT b.*, s.slot_number, s.physical_status, s.status AS slot_status
         FROM bookings b
         JOIN parking_slots s ON b.parking_slot_id = s.id
         ORDER BY b.id DESC`
      )
      .all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve bookings.' });
  }
});

// GET /api/bookings/:id - get single booking details
app.get('/api/bookings/:id', (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const booking = db
      .prepare(
        `SELECT b.*, s.slot_number, s.physical_status, s.reservation_status, s.status AS slot_status
         FROM bookings b
         JOIN parking_slots s ON b.parking_slot_id = s.id
         WHERE b.id = ?`
      )
      .get(bookingId);

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    res.json(booking);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve booking details.' });
  }
});

// POST /api/bookings - create a new booking
app.post('/api/bookings', (req, res) => {
  try {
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

    const slot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(parkingSlotId);
    if (!slot) {
      return res.status(404).json({ error: 'Selected parking slot does not exist.' });
    }

    if (slot.physical_status === 'OCCUPIED') {
      return res.status(409).json({
        error: `Slot ${slot.slot_number} is currently physically occupied and cannot be reserved.`,
      });
    }

    // Prevent duplicate active reservation for the same slot
    const existingActive = db
      .prepare(
        `SELECT id FROM bookings
         WHERE parking_slot_id = ? AND booking_status = 'RESERVED'`
      )
      .get(parkingSlotId);

    if (existingActive || slot.reservation_status === 'RESERVED') {
      return res.status(409).json({
        error: `Slot ${slot.slot_number} is already reserved. Please choose another available slot.`,
      });
    }

    // Atomic transaction to prevent double bookings
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = db
        .prepare(
          `INSERT INTO bookings (customer_name, vehicle_plate, parking_slot_id, booking_date, arrival_time, booking_status)
           VALUES (?, ?, ?, ?, ?, 'RESERVED')`
        )
        .run(customerName, vehiclePlate, parkingSlotId, bookingDate, arrivalTime);

      syncSlotStatus(parkingSlotId);
      db.exec('COMMIT;');

      const created = db
        .prepare(
          `SELECT b.*, s.slot_number, s.physical_status, s.status AS slot_status
           FROM bookings b
           JOIN parking_slots s ON b.parking_slot_id = s.id
           WHERE b.id = ?`
        )
        .get(result.lastInsertRowid);

      res.status(201).json(created);
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to create booking. Please try again.' });
  }
});

// DELETE /api/bookings/:id (and POST /api/bookings/:id/cancel) - cancel a booking
function handleCancelBooking(req, res) {
  try {
    const bookingId = Number(req.params.id);
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId);

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.booking_status === 'CANCELLED') {
      return res.status(400).json({ error: 'This booking is already cancelled.' });
    }

    db.prepare("UPDATE bookings SET booking_status = 'CANCELLED' WHERE id = ?").run(bookingId);
    const updatedSlot = syncSlotStatus(booking.parking_slot_id);

    const updatedBooking = db
      .prepare(
        `SELECT b.*, s.slot_number, s.physical_status, s.status AS slot_status
         FROM bookings b
         JOIN parking_slots s ON b.parking_slot_id = s.id
         WHERE b.id = ?`
      )
      .get(bookingId);

    res.json({
      message: 'Reservation cancelled successfully.',
      booking: updatedBooking,
      slot: formatSlot(updatedSlot),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel booking.' });
  }
}

app.delete('/api/bookings/:id', handleCancelBooking);
app.post('/api/bookings/:id/cancel', handleCancelBooking);

// 404 fallback for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Smart Parking Backend running at http://localhost:${PORT}`);
    console.log(`ESP32 Sensor endpoint ready: POST http://localhost:${PORT}/api/sensors/update`);
  });
}

module.exports = app;
