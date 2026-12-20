import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Navbar from './components/Navbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ParkingSlots from './pages/ParkingSlots.jsx';
import BookingPage from './pages/BookingPage.jsx';
import MyActivityPage from './pages/MyActivityPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

const DEFAULT_STATS = {
  total: 4,
  available: 0,
  occupied: 0,
  reserved: 0,
  unknown: 4,
  occupancyRate: 0,
  hourlyRateEGP: 20,
  device: { online: false, status: 'OFFLINE', lastHeartbeat: null },
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [stats, setStats] = useState(DEFAULT_STATS);
  const [slots, setSlots] = useState([]);
  const [customer, setCustomer] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('smart_parking_customer') || 'null');
    } catch {
      return null;
    }
  });
  const [bookings, setBookings] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [fees, setFees] = useState([]);
  const [preselectedSlotNumber, setPreselectedSlotNumber] = useState('');
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const handleCustomerChange = useCallback((nextCustomer) => {
    setCustomer(nextCustomer);
    localStorage.setItem('smart_parking_customer', JSON.stringify(nextCustomer));
  }, []);

  const loadData = useCallback(
    async (overrideEmail) => {
      try {
        const [availabilityData, slotsPayload] = await Promise.all([
          api.getAvailability(),
          api.getSlots(),
        ]);
        setStats(availabilityData);
        setSlots(slotsPayload.slots || []);
        setLastUpdated(new Date());
        setError('');

        const activeEmail = overrideEmail ?? customer?.email;
        if (activeEmail) {
          const [b, s, f] = await Promise.all([
            api.getMyBookings(activeEmail),
            api.getMySessions(activeEmail),
            api.getMyFees(activeEmail),
          ]);
          setBookings(b);
          setSessions(s);
          setFees(f);
        }
      } catch (err) {
        setError('Unable to reach the Smart Parking backend API.');
      }
    },
    [customer?.email]
  );

  useEffect(() => {
    loadData();
    const timer = setInterval(() => loadData(), 5000);
    return () => clearInterval(timer);
  }, [loadData]);

  function handleReserveSlot(slot) {
    setPreselectedSlotNumber(slot.slot_number);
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
          <ParkingSlots
            slots={slots}
            device={stats.device}
            onReserveSlot={handleReserveSlot}
          />
        )}

        {activePage === 'booking' && (
          <BookingPage
            slots={slots}
            customer={customer}
            preselectedSlotNumber={preselectedSlotNumber}
            onCustomerChange={handleCustomerChange}
            onRefresh={loadData}
          />
        )}

        {activePage === 'activity' && (
          <MyActivityPage
            customer={customer}
            bookings={bookings}
            sessions={sessions}
            fees={fees}
            onRefresh={loadData}
          />
        )}

        {activePage === 'profile' && (
          <ProfilePage
            customer={customer}
            onCustomerChange={handleCustomerChange}
            onRefresh={loadData}
          />
        )}
      </main>
    </div>
  );
}
