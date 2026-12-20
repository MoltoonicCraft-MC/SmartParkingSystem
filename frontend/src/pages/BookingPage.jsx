import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

function getToday() {
  return new Date().toISOString().split('T')[0];
}

export default function BookingPage({ slots, customer, preselectedSlotNumber, onCustomerChange, onRefresh }) {
  const reservableSlots = slots.filter((s) => s.reservation_status !== 'RESERVED' && s.physical_status !== 'OCCUPIED');

  const [slotNumber, setSlotNumber] = useState(preselectedSlotNumber || '');
  const [customerName, setCustomerName] = useState(customer?.full_name || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [phoneNumber, setPhoneNumber] = useState(customer?.phone_number || '');
  const [reservationDate, setReservationDate] = useState(getToday());
  const [arrivalTime, setArrivalTime] = useState('12:00');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    if (preselectedSlotNumber) setSlotNumber(preselectedSlotNumber);
  }, [preselectedSlotNumber]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!slotNumber) {
      setError('Please select a parking slot.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createBooking({
        slot_number: slotNumber,
        customer_name: customerName,
        email,
        phone_number: phoneNumber,
        reservation_date: reservationDate,
        arrival_time: arrivalTime,
      });
      setConfirmation(created);
      onCustomerChange({ full_name: customerName, email, phone_number: phoneNumber });
      setSlotNumber('');
      await onRefresh(email);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id) {
    setError('');
    try {
      await api.cancelBooking(id);
      setConfirmation(null);
      await onRefresh(email);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Online Reservation</h1>
          <p className="page-subtitle">Reserve one of the 4 physical parking spaces (P01–P04).</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {confirmation && (
        <div className="card confirmation-card">
          <h2 className="section-title" style={{ color: '#166534' }}>
            Reservation Confirmed
          </h2>
          <div className="detail-grid">
            <div className="detail-item">
              <span>Reservation ID</span>
              <strong>#{confirmation.id}</strong>
            </div>
            <div className="detail-item">
              <span>Slot</span>
              <strong>{confirmation.slot_number}</strong>
            </div>
            <div className="detail-item">
              <span>Customer</span>
              <strong>{confirmation.full_name}</strong>
            </div>
            <div className="detail-item">
              <span>Date &amp; Time</span>
              <strong>
                {confirmation.reservation_date} at {confirmation.arrival_time}
              </strong>
            </div>
          </div>
          <button className="btn btn-danger btn-sm" onClick={() => handleCancel(confirmation.id)}>
            Cancel Reservation
          </button>
        </div>
      )}

      <div className="card">
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="slot-select">Parking Space</label>
              <select
                id="slot-select"
                value={slotNumber}
                onChange={(e) => setSlotNumber(e.target.value)}
                required
              >
                <option value="">-- Select a slot --</option>
                {reservableSlots.map((slot) => (
                  <option key={slot.id} value={slot.slot_number}>
                    {slot.slot_number} ({slot.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="customer-name">Full Name</label>
              <input
                id="customer-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Your full name"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="customer-email">Email Address</label>
              <input
                id="customer-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="customer-phone">Phone Number (optional)</label>
              <input
                id="customer-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+20 1XX XXX XXXX"
              />
            </div>

            <div className="form-group">
              <label htmlFor="res-date">Reservation Date</label>
              <input
                id="res-date"
                type="date"
                value={reservationDate}
                onChange={(e) => setReservationDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="res-time">Expected Arrival Time</label>
              <input
                id="res-time"
                type="time"
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={{ marginTop: '1.25rem' }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Confirming...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
