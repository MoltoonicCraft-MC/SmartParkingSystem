import React from 'react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Home' },
  { id: 'slots', label: 'Parking Spaces' },
  { id: 'booking', label: 'Reserve' },
  { id: 'activity', label: 'My Activity' },
  { id: 'profile', label: 'Profile' },
];

export default function Navbar({ activePage, onNavigate }) {
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <button className="brand" onClick={() => onNavigate('dashboard')}>
          <span className="brand-badge">P</span>
          <span>Smart Parking System</span>
        </button>

        <nav className="nav-links" aria-label="Customer navigation">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`nav-btn ${activePage === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
