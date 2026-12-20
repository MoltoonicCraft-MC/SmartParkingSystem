import React, { useState } from 'react';
import { api } from '../api.js';

export default function AdminDashboard({ slots, bookings, stats, onRefresh }) {
  const [newSlotNumber, setNewSlotNumber] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function runAction(actionFn, successText) {
    setError('');
    setMessage('');
    try {
      await actionFn();
      if (successText) setMessage(successText);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  }

  function handleAddSlot(e) {
    e.preventDefault();
    const cleaned = newSlotNumber.trim().toUpperCase();
    if (!cleaned) return;
    runAction(async () => {
      await api.addSlot(cleaned);
      setNewSlotNumber('');
    }, `Parking slot ${cleaned} added.`);
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Dashboard</h1>
          <p className="page-subtitle">
            Manage parking slots, simulate ESP32 sensor updates, and oversee reservations.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="card">
        <div className="detail-grid" style={{ marginTop: 0, marginBottom: 0 }}>
          <div className="detail-item">
            <span>Total Slots</span>
            <strong>{stats.total}</strong>
          </div>
          <div className="detail-item">
            <span>Available</span>
            <strong style={{ color: 'var(--green)' }}>{stats.available}</strong>
          </div>
          <div className="detail-item">
            <span>Reserved</span>
            <strong style={{ color: 'var(--orange)' }}>{stats.reserved}</strong>
          </div>
          <div className="detail-item">
            <span>Occupied (Physical)</span>
            <strong style={{ color: 'var(--red)' }}>{stats.occupied}</strong>
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">Add New Parking Slot</h2>
        <form onSubmit={handleAddSlot} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="e.g. P21"
            value={newSlotNumber}
            onChange={(e) => setNewSlotNumber(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary">
            Add Slot
          </button>
        </form>
      </div>

      <div className="card">
        <h2 className="section-title">Manage Parking Slots &amp; Simulated ESP32 Sensors</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Slot</th>
                <th>Display Status</th>
                <th>Physical (Sensor)</th>
                <th>Reservation</th>
                <th>Manual / Sensor Controls</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={slot.id}>
                  <td>
                    <strong>{slot.slot_number}</strong>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        slot.status === 'OCCUPIED'
                          ? 'badge-red'
                          : slot.status === 'RESERVED'
                          ? 'badge-orange'
                          : 'badge-green'
                      }`}
                    >
                      {slot.status}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        slot.physical_status === 'OCCUPIED' ? 'badge-red' : 'badge-green'
                      }`}
                    >
                      {slot.physical_status}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        slot.reservation_status === 'RESERVED' ? 'badge-orange' : 'badge-gray'
                      }`}
                    >
                      {slot.reservation_status}
                    </span>
                  </td>
                  <td>
                    <div className="action-row">
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          runAction(
                            () =>
                              api.sendSensorUpdate(
                                slot.slot_number,
                                slot.physical_status !== 'OCCUPIED'
                              ),
                            `Simulated sensor update for ${slot.slot_number}: physical status is now ${
                              slot.physical_status !== 'OCCUPIED' ? 'OCCUPIED' : 'AVAILABLE'
                            }.`
                          )
                        }
                      >
                        {slot.physical_status === 'OCCUPIED'
                          ? 'Sensor: Clear Vehicle'
                          : 'Sensor: Detect Vehicle'}
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() =>
                          runAction(
                            () => api.deleteSlot(slot.id),
                            `Slot ${slot.slot_number} deleted.`
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">All Reservations ({bookings.length})</h2>
        {bookings.length === 0 ? (
          <p className="page-subtitle">No reservations recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Slot</th>
                  <th>Customer</th>
                  <th>Plate</th>
                  <th>Date &amp; Time</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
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
                          b.booking_status === 'RESERVED' ? 'badge-orange' : 'badge-gray'
                        }`}
                      >
                        {b.booking_status}
                      </span>
                    </td>
                    <td>
                      {b.booking_status === 'RESERVED' ? (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() =>
                            runAction(
                              () => api.cancelBooking(b.id),
                              `Booking #${b.id} cancelled.`
                            )
                          }
                        >
                          Cancel
                        </button>
                      ) : (
                        <span className="page-subtitle" style={{ fontSize: '0.8rem' }}>
                          Cancelled
                        </span>
                      )}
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
