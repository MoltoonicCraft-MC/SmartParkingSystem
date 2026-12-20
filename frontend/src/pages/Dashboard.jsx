import React from 'react';
import StatCard from '../components/StatCard.jsx';

export default function Dashboard({ stats, lastUpdated, onFindSlot }) {
  const total = stats.total || 0;
  const occupiedPct = total ? (stats.occupied / total) * 100 : 0;
  const reservedPct = total ? (stats.reserved / total) * 100 : 0;
  const availablePct = total ? (stats.available / total) * 100 : 0;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Parking Dashboard</h1>
          <p className="page-subtitle">
            Real-time overview of parking slot availability and ESP32 sensor status
          </p>
        </div>
        <div className="live-pill">
          <span className="live-dot" />
          Auto-refresh {lastUpdated ? `• ${lastUpdated.toLocaleTimeString()}` : ''}
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Total Parking Slots"
          value={stats.total}
          colorClass="blue"
          hint="Configured in system"
        />
        <StatCard
          label="Available Slots"
          value={stats.available}
          colorClass="green"
          hint="Ready to reserve or park"
        />
        <StatCard
          label="Occupied Slots"
          value={stats.occupied}
          colorClass="red"
          hint={
            stats.reservedAndOccupied > 0
              ? `Includes ${stats.reservedAndOccupied} reserved & occupied`
              : 'Detected by sensor / admin'
          }
        />
        <StatCard
          label="Reserved Slots"
          value={stats.reserved}
          colorClass="orange"
          hint="Waiting for vehicle arrival"
        />
      </div>

      <div className="card">
        <div className="occupancy-header">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            Parking Occupancy Indicator
          </h2>
          <strong>{stats.occupancyRate || 0}% utilized</strong>
        </div>

        <div className="progress-track" role="img" aria-label="Parking occupancy bar">
          <div className="progress-seg occupied" style={{ width: `${occupiedPct}%` }} />
          <div className="progress-seg reserved" style={{ width: `${reservedPct}%` }} />
          <div className="progress-seg available" style={{ width: `${availablePct}%` }} />
        </div>

        <div className="legend-row">
          <span className="legend-item">
            <span className="dot green" /> Available ({stats.available})
          </span>
          <span className="legend-item">
            <span className="dot orange" /> Reserved ({stats.reserved})
          </span>
          <span className="legend-item">
            <span className="dot red" /> Occupied ({stats.occupied})
          </span>
        </div>

        <div style={{ marginTop: '1.5rem' }}>
          <button className="btn btn-primary" onClick={onFindSlot}>
            Find a Parking Slot
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">Hardware & Sensor Status</h2>
        <p className="page-subtitle" style={{ marginBottom: '0.65rem' }}>
          This backend is ready to receive HTTP updates from an <strong>ESP32</strong> microcontroller
          over Wi-Fi via <code>POST /api/sensors/update</code>. Currently running with simulated
          sensor data until physical hardware is connected.
        </p>
        <div className="detail-grid" style={{ marginBottom: 0 }}>
          <div className="detail-item">
            <span>Status Model</span>
            <strong>Physical &amp; Reservation Separated</strong>
          </div>
          <div className="detail-item">
            <span>Active Reservations</span>
            <strong>{stats.totalReservedBookings ?? stats.reserved}</strong>
          </div>
          <div className="detail-item">
            <span>Reserved &amp; Occupied</span>
            <strong>{stats.reservedAndOccupied ?? 0}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
