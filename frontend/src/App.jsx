import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Navbar from './components/Navbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ParkingSlots from './pages/ParkingSlots.jsx';
import BookingPage from './pages/BookingPage.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';

const DEFAULT_STATS = {
  total: 0,
  available: 0,
  occupied: 0,
  reserved: 0,
  totalReservedBookings: 0,
  reservedAndOccupied: 0,
  occupancyRate: 0,
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [stats, setStats] = useState(DEFAULT_STATS);
  const [slots, setSlots] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [preselectedSlotId, setPreselectedSlotId] = useState(null);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [availabilityData, slotsData, bookingsData] = await Promise.all([
        api.getAvailability(),
        api.getSlots(),
        api.getBookings(),
      ]);
      setStats(availabilityData);
      setSlots(slotsData);
      setBookings(bookingsData);
      setLastUpdated(new Date());
      setError('');
    } catch (err) {
      setError('Cannot connect to backend API. Ensure the backend server is running on port 5001.');
    }
  }, []);

  useEffect(() => {
    loadData();
    // Auto-refresh every 5 seconds for near real-time ESP32 sensor updates
    const timer = setInterval(loadData, 5000);
    return () => clearInterval(timer);
  }, [loadData]);

  function handleReserveSlot(slot) {
    setPreselectedSlotId(slot.id);
    setActivePage('booking');
  }

  return (
    <div>
      <Navbar activePage={activePage} onNavigate={setActivePage} />

      <main className="container">
        {error && <div className="alert alert-error">{error}</div>}

        {activePage === 'dashboard' && (
          <Dashboard
            stats={stats}
            lastUpdated={lastUpdated}
            onFindSlot={() => setActivePage('slots')}
          />
        )}

        {activePage === 'slots' && (
          <ParkingSlots slots={slots} onReserveSlot={handleReserveSlot} />
        )}

        {activePage === 'booking' && (
          <BookingPage
            slots={slots}
            bookings={bookings}
            preselectedSlotId={preselectedSlotId}
            onRefresh={loadData}
          />
        )}

        {activePage === 'admin' && (
          <AdminDashboard
            slots={slots}
            bookings={bookings}
            stats={stats}
            onRefresh={loadData}
          />
        )}
      </main>
    </div>
  );
}
