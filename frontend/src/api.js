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
  getAvailability: () => request('/parking/availability'),
  getSlots: () => request('/parking/slots'),
  getMyBookings: (email) => request(`/bookings/my?email=${encodeURIComponent(email)}`),
  createBooking: (booking) =>
    request('/bookings', {
      method: 'POST',
      body: JSON.stringify(booking),
    }),
  cancelBooking: (id) =>
    request(`/bookings/${id}`, {
      method: 'DELETE',
    }),
  getMySessions: (email) => request(`/sessions/my?email=${encodeURIComponent(email)}`),
  getMyFees: (email) => request(`/fees/my?email=${encodeURIComponent(email)}`),
  registerCustomer: (profile) =>
    request('/customers/register', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),
  getProfile: (email) => request(`/customers/profile?email=${encodeURIComponent(email)}`),
};
