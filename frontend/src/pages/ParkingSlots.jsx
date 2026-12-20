import React, { useState } from 'react';
import SlotCard from '../components/SlotCard.jsx';

const FILTERS = ['ALL', 'AVAILABLE', 'RESERVED', 'OCCUPIED'];

export default function ParkingSlots({ slots, onReserveSlot }) {
  const [filter, setFilter] = useState('ALL');
  const [selectedSlot, setSelectedSlot] = useState(null);

  const filteredSlots =
    filter === 'ALL' ? slots : slots.filter((slot) => slot.status === filter);

  const currentSelected = selectedSlot
    ? slots.find((s) => s.id === selectedSlot.id) || null
    : null;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Parking Slots</h1>
          <p className="page-subtitle">
            Click an available (green) slot to view its details and reserve it online.
          </p>
        </div>
      </div>

      <div className="filter-bar">
        {FILTERS.map((item) => (
          <button
            key={item}
            className={`btn btn-sm ${filter === item ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="slot-grid">
        {filteredSlots.map((slot) => (
          <SlotCard
            key={slot.id}
            slot={slot}
            isSelected={currentSelected?.id === slot.id}
            onClick={setSelectedSlot}
          />
        ))}
      </div>

      {filteredSlots.length === 0 && (
        <div className="card">
          <p className="page-subtitle">No parking slots match the selected filter.</p>
        </div>
      )}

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
              <span>Display Status</span>
              <strong>{currentSelected.status}</strong>
            </div>
            <div className="detail-item">
              <span>Physical Occupancy (Sensor)</span>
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

          {currentSelected.active_booking && (
            <div className="alert alert-success" style={{ marginBottom: '1rem' }}>
              Active Booking #{currentSelected.active_booking.id}:{' '}
              <strong>{currentSelected.active_booking.customer_name}</strong> (
              {currentSelected.active_booking.vehicle_plate}) —{' '}
              {currentSelected.active_booking.booking_date} at{' '}
              {currentSelected.active_booking.arrival_time}
              {currentSelected.is_reserved_and_occupied && ' • Vehicle physically detected!'}
            </div>
          )}

          {currentSelected.status === 'AVAILABLE' ? (
            <button
              className="btn btn-primary"
              onClick={() => onReserveSlot(currentSelected)}
            >
              Reserve Slot {currentSelected.slot_number}
            </button>
          ) : (
            <p className="page-subtitle">
              This slot cannot be reserved because it is currently{' '}
              <strong>{currentSelected.status.toLowerCase()}</strong>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
