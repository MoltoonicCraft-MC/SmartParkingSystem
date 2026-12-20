import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

function getToday() {
  return new Date().toISOString().split('T')[0];
}

export default function BookingPage({ slots, bookings, preselectedSlotId, onRefresh }) {
  const availableSlots = slots.filter((s) => s.status === 'AVAILABLE');

  const [parkingSlotId, setParkingSlotId] = useState(
    preselectedSlotId ? String(preselectedSlotId) : ''
  );
  const [customerName, setCustomerName] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [bookingDate, setBookingDate] = useState(getToday());
  const [arrivalTime, setArrivalTime] = useState('12:00');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [cancelMsg, setCancelMsg] = useState('');

  useEffect(() => {
    if (preselectedSlotId) {
      setParkingSlotId(String(preselectedSlotId));
    }
  }, [preselectedSlotId]);

  const activeBookings = bookings.filter((b) => b.booking_status === 'RESERVED');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setCancelMsg('');

    if (!parkingSlotId) {
      setError('Please select an available parking slot.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createBooking({
        parking_slot_id: Number(parkingSlotId),
        customer_name: customerName,
        vehicle_plate: vehiclePlate,
        booking_date: bookingDate,
        arrival_time: arrivalTime,
      });
      setConfirmation(created);
      setCustomerName('');
      setVehiclePlate('');
      setParkingSlotId('');
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(bookingId) {
    setError('');
    setCancelMsg('');
    try {
      await api.cancelBooking(bookingId);
      setCancelMsg(`Booking #${bookingId} has been cancelled and the slot is now available.`);
      if (confirmation?.id === bookingId) {
        setConfirmation(null);
      }
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Book a Parking Slot</h1>
          <p className="page-subtitle">
            Reserve an available parking slot online. Bookings are saved directly in SQLite.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {cancelMsg && <div className="alert alert-success">{cancelMsg}</div>}

      {confirmation && (
        <div className="card confirmation-card">
          <h2 className="section-title" style={{ color: '#166534' }}>
            Reservation Confirmed!
          </h2>
          <div className="detail-grid">
            <div className="detail-item">
              <span>Booking ID</span>
              <strong>#{confirmation.id}</strong>
            </div>
            <div className="detail-item">
              <span>Parking Slot ID</span>
              <strong>{confirmation.slot_number}</strong>
            </div>
            <div className="detail-item">
              <span>Customer Name</span>
              <strong>{confirmation.customer_name}</strong>
            </div>
            <div className="detail-item">
              <span>Vehicle Plate</span>
              <strong>{confirmation.vehicle_plate}</strong>
            </div>
            <div className="detail-item">
              <span>Booking Date &amp; Time</span>
              <strong>
                {confirmation.booking_date} at {confirmation.arrival_time}
              </strong>
            </div>
          </div>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => handleCancel(confirmation.id)}
          >
            Cancel This Reservation
          </button>
        </div>
      )}

      <div className="card">
        <h2 className="section-title">New Reservation</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="slot-select">Available Parking Slot</label>
              <select
                id="slot-select"
                value={parkingSlotId}
                onChange={(e) => setParkingSlotId(e.target.value)}
                required
              >
                <option value="">-- Select a slot --</option>
                {availableSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.slot_number} (Available)
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="customer-name">Customer Name</label>
              <input
                id="customer-name"
                type="text"
                placeholder="e.g. Mohamed Ali"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="vehicle-plate">Vehicle Plate Number</label>
              <input
                id="vehicle-plate"
                type="text"
                placeholder="e.g. ABC-1234"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="booking-date">Booking Date</label>
              <input
                id="booking-date"
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="arrival-time">Expected Arrival Time</label>
              <input
                id="arrival-time"
                type="time"
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ marginTop: '1.25rem' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || availableSlots.length === 0}
            >
              {submitting ? 'Confirming...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <h2 className="section-title">Current Active Reservations ({activeBookings.length})</h2>
        {activeBookings.length === 0 ? (
          <p className="page-subtitle">No active reservations at the moment.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Booking ID</th>
                  <th>Slot</th>
                  <th>Customer</th>
                  <th>Vehicle Plate</th>
                  <th>Date &amp; Time</th>
                  <th>Slot Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {activeBookings.map((b) => (
                  <tr key={b.id}>
                    <td>#{b.id}</td>
                    <td>
                      <strong>{b.slot_number}</strong>
                    </td>
                    <td>{b.customer_name}</td>
                    <td>{b.vehicle_plate}</td>
                    <td>
                      {b.booking_date} {b.arrival_time}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          b.physical_status === 'OCCUPIED' ? 'badge-red' : 'badge-orange'
                        }`}
                      >
                        {b.physical_status === 'OCCUPIED' ? 'OCCUPIED' : 'RESERVED'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleCancel(b.id)}
                      >
                        Cancel
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
