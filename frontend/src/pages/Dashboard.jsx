import React from 'react';
import StatCard from '../components/StatCard.jsx';

export default function Dashboard({ stats, lastUpdated, onFindSlot }) {
  const total = stats.total || 4;
  const device = stats.device || { online: false, status: 'OFFLINE', lastHeartbeat: null };
  const occupiedPct = total ? (stats.occupied / total) * 100 : 0;
  const reservedPct = total ? (stats.reserved / total) * 100 : 0;
  const availablePct = total ? (stats.available / total) * 100 : 0;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Parking Availability</h1>
          <p className="page-subtitle">
            Live availability for our 4 physical parking spaces (P01–P04)
          </p>
        </div>
        <div className="live-pill">
          <span
            className="live-dot"
            style={{ background: device.online ? 'var(--green)' : '#94a3b8' }}
          />
          ESP32 {device.status}
          {lastUpdated ? ` • ${lastUpdated.toLocaleTimeString()}` : ''}
        </div>
      </div>

      {!device.online && (
        <div className="alert alert-error">
          <strong>Parking sensor connection lost.</strong> Availability information may be outdated.
          {device.lastHeartbeat && (
            <> Last communication: {new Date(device.lastHeartbeat).toLocaleString()}.</>
          )}
        </div>
      )}

      <div className="stats-grid">
        <StatCard label="Total Spaces" value={stats.total} colorClass="blue" hint="P01, P02, P03, P04" />
        <StatCard label="Available Spaces" value={stats.available} colorClass="green" hint="Ready to reserve" />
        <StatCard label="Occupied Spaces" value={stats.occupied} colorClass="red" hint="Detected by ESP32" />
        <StatCard label="Reserved Spaces" value={stats.reserved} colorClass="orange" hint="Booked online" />
      </div>

      <div className="card">
        <div className="occupancy-header">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            Parking Occupancy Indicator
          </h2>
          <strong>{device.online ? `${stats.occupancyRate || 0}% utilized` : 'Sensor Offline'}</strong>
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
          <span className="legend-item">
            <span className="dot" style={{ background: '#94a3b8' }} /> Unknown ({stats.unknown || 0})
          </span>
        </div>

        <div style={{ marginTop: '1.5rem' }}>
          <button className="btn btn-primary" onClick={onFindSlot}>
            Find a Parking Slot
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">System Information</h2>
        <div className="detail-grid" style={{ marginBottom: 0 }}>
          <div className="detail-item">
            <span>ESP32 Connection Status</span>
            <strong>{device.online ? 'ESP32 Online' : 'ESP32 Offline'}</strong>
          </div>
          <div className="detail-item">
            <span>Last Communication</span>
            <strong>
              {device.lastHeartbeat
                ? new Date(device.lastHeartbeat).toLocaleString()
                : 'No heartbeat received yet'}
            </strong>
          </div>
          <div className="detail-item">
            <span>Parking Rate</span>
            <strong>{stats.hourlyRateEGP || 20} EGP / hour</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
