const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getAvailability: () => request('/availability'),
  getSlots: () => request('/slots'),
  addSlot: (slotNumber) =>
    request('/slots', {
      method: 'POST',
      body: JSON.stringify({ slot_number: slotNumber }),
    }),
  deleteSlot: (id) =>
    request(`/slots/${id}`, {
      method: 'DELETE',
    }),
  updateSlotStatus: (id, payload) =>
    request(`/slots/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  sendSensorUpdate: (slotId, occupied) =>
    request('/sensors/update', {
      method: 'POST',
      body: JSON.stringify({ slotId, occupied }),
    }),
  getBookings: () => request('/bookings'),
  createBooking: (booking) =>
    request('/bookings', {
      method: 'POST',
      body: JSON.stringify(booking),
    }),
  cancelBooking: (id) =>
    request(`/bookings/${id}`, {
      method: 'DELETE',
    }),
};
