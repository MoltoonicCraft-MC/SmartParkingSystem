import React from 'react';

export default function SlotCard({ slot, isSelected, onClick }) {
  const statusClass =
    slot.status === 'OCCUPIED'
      ? 'occupied'
      : slot.status === 'RESERVED'
      ? 'reserved'
      : slot.status === 'AVAILABLE'
      ? 'available'
      : 'unknown';

  const badgeClass =
    slot.status === 'OCCUPIED'
      ? 'badge-red'
      : slot.status === 'RESERVED'
      ? 'badge-orange'
      : slot.status === 'AVAILABLE'
      ? 'badge-green'
      : 'badge-gray';

  return (
    <button
      type="button"
      className={`slot-card ${statusClass} ${isSelected ? 'selected' : ''}`}
      onClick={() => onClick(slot)}
    >
      <div className="slot-top">
        <span className="slot-id">{slot.slot_number}</span>
        <span className={`badge ${badgeClass}`}>{slot.status}</span>
      </div>
      <span className="slot-meta">
        Sensor: <strong>{slot.physical_status}</strong>
      </span>
      <span className="slot-meta">
        {slot.status === 'UNKNOWN'
          ? 'Sensor offline / awaiting data'
          : slot.is_reserved_and_occupied
          ? 'Reserved & Occupied'
          : slot.reservation_status === 'RESERVED'
          ? 'Reserved online'
          : slot.physical_status === 'OCCUPIED'
          ? 'Physically occupied'
          : 'Ready to reserve'}
      </span>
    </button>
  );
}
