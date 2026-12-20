import React, { useState } from 'react';
import { api } from '../api.js';

export default function ProfilePage({ customer, onCustomerChange, onRefresh }) {
  const [fullName, setFullName] = useState(customer?.full_name || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [phoneNumber, setPhoneNumber] = useState(customer?.phone_number || '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const saved = await api.registerCustomer({
        full_name: fullName,
        email,
        phone_number: phoneNumber,
      });
      onCustomerChange(saved);
      await onRefresh(saved.email);
      setMessage('Customer profile saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Customer Profile</h1>
          <p className="page-subtitle">
            Register or load your customer account to view your reservations, sessions, and fees.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="card">
        <form onSubmit={handleSave}>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="prof-name">Full Name</label>
              <input
                id="prof-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="prof-email">Email Address</label>
              <input
                id="prof-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="prof-phone">Phone Number</label>
              <input
                id="prof-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: '1.25rem' }}>
            <button type="submit" className="btn btn-primary">
              Save Profile
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
