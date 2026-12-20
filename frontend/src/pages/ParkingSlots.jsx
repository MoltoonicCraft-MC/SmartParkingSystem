import React, { useState } from 'react';
import SlotCard from '../components/SlotCard.jsx';

export default function ParkingSlots({ slots, device, onReserveSlot }) {
  const [selectedSlot, setSelectedSlot] = useState(null);

  const currentSelected = selectedSlot
    ? slots.find((s) => s.id === selectedSlot.id) || null
    : null;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Parking Spaces (P01–P04)</h1>
          <p className="page-subtitle">
            View the 4 physical parking spaces. Click an available (green) slot to reserve it.
          </p>
        </div>
      </div>

      {!device?.online && (
        <div className="alert alert-error">
          <strong>Parking sensor connection lost.</strong> Availability information may be outdated.
        </div>
      )}

      <div className="slot-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {slots.map((slot) => (
          <SlotCard
            key={slot.id}
            slot={slot}
            isSelected={currentSelected?.id === slot.id}
            onClick={setSelectedSlot}
          />
        ))}
      </div>

      {currentSelected && (
        <div className="card detail-panel">
          <div className="page-header" style={{ marginBottom: '0.5rem' }}>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              Slot {currentSelected.slot_number} Details
            </h2>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedSlot(null)}
            >
              Close
            </button>
          </div>

          <div className="detail-grid">
            <div className="detail-item">
              <span>Status</span>
              <strong>{currentSelected.status}</strong>
            </div>
            <div className="detail-item">
              <span>Physical Sensor</span>
              <strong>{currentSelected.physical_status}</strong>
            </div>
            <div className="detail-item">
              <span>Reservation Status</span>
              <strong>{currentSelected.reservation_status}</strong>
            </div>
            <div className="detail-item">
              <span>Last Sensor Update</span>
              <strong>
                {currentSelected.last_sensor_update
                  ? new Date(currentSelected.last_sensor_update).toLocaleString()
                  : 'No update yet'}
              </strong>
            </div>
          </div>

          {currentSelected.status === 'AVAILABLE' ? (
            <button
              className="btn btn-primary"
              onClick={() => onReserveSlot(currentSelected)}
            >
              Reserve Slot {currentSelected.slot_number}
            </button>
          ) : (
            <p className="page-subtitle">
              This space is currently <strong>{currentSelected.status.toLowerCase()}</strong>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
