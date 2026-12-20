import React, { useState } from 'react';
import { api } from '../api.js';

export default function MyActivityPage({ customer, bookings, sessions, fees, onRefresh }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleCancel(id) {
    setError('');
    setMessage('');
    try {
      await api.cancelBooking(id);
      setMessage(`Reservation #${id} cancelled.`);
      await onRefresh(customer?.email);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!customer?.email) {
    return (
      <div className="card">
        <h2 className="section-title">My Reservations, Sessions &amp; Fees</h2>
        <p className="page-subtitle">
          Enter your email in the <strong>Profile</strong> page or make a reservation to view your
          personal parking history.
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">My Parking Activity</h1>
          <p className="page-subtitle">Showing records for {customer.email}</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="card">
        <h2 className="section-title">My Reservations ({bookings.length})</h2>
        {bookings.length === 0 ? (
          <p className="page-subtitle">No reservations found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Slot</th>
                  <th>Date</th>
                  <th>Arrival</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>#{b.id}</td>
                    <td><strong>{b.slot_number}</strong></td>
                    <td>{b.reservation_date}</td>
                    <td>{b.arrival_time}</td>
                    <td>
                      <span className={`badge ${b.booking_status === 'RESERVED' ? 'badge-orange' : 'badge-gray'}`}>
                        {b.booking_status}
                      </span>
                    </td>
                    <td>
                      {b.booking_status === 'RESERVED' ? (
                        <button className="btn btn-danger btn-sm" onClick={() => handleCancel(b.id)}>
                          Cancel
                        </button>
                      ) : (
                        <span className="page-subtitle">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title">My Parking Sessions ({sessions.length})</h2>
        {sessions.length === 0 ? (
          <p className="page-subtitle">No parking sessions recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Slot</th>
                  <th>Entry Time</th>
                  <th>Exit Time</th>
                  <th>Duration</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>#{s.id}</td>
                    <td><strong>{s.slot_number}</strong></td>
                    <td>{new Date(s.entry_time).toLocaleString()}</td>
                    <td>{s.exit_time ? new Date(s.exit_time).toLocaleString() : 'Active'}</td>
                    <td>{s.duration_minutes ? `${s.duration_minutes} min` : '—'}</td>
                    <td>
                      <span className={`badge ${s.session_status === 'ACTIVE' ? 'badge-green' : 'badge-gray'}`}>
                        {s.session_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title">My Parking Fees ({fees.length})</h2>
        {fees.length === 0 ? (
          <p className="page-subtitle">No parking fees recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fee ID</th>
                  <th>Session</th>
                  <th>Slot</th>
                  <th>Amount</th>
                  <th>Payment Status</th>
                </tr>
              </thead>
              <tbody>
                {fees.map((f) => (
                  <tr key={f.id}>
                    <td>#{f.id}</td>
                    <td>#{f.parking_session_id}</td>
                    <td><strong>{f.slot_number}</strong></td>
                    <td><strong>{Number(f.amount).toFixed(2)} {f.currency}</strong></td>
                    <td>
                      <span className={`badge ${f.payment_status === 'PAID' ? 'badge-green' : 'badge-orange'}`}>
                        {f.payment_status}
                      </span>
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
