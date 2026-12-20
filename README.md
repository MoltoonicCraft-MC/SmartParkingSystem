# Smart Parking Management System

A simple, modern, responsive **Smart Parking Management System** built as an academic engineering project.

- **Frontend:** React + Vite + Modern CSS
- **Backend:** Node.js + Express
- **Database:** SQLite (`node:sqlite` built into Node.js)
- **Hardware Ready:** REST API endpoint prepared for **ESP32** Wi-Fi sensor updates

---

## Project Structure

```
smart-parking-system/
├── backend/
│   ├── package.json
│   ├── db.js          # SQLite schema, initialization, 20 sample slots (P01–P20)
│   ├── server.js      # Express REST API server & ESP32 sensor endpoint
│   └── parking.db     # Created automatically on first run
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── api.js
│       ├── index.css
│       ├── main.jsx
│       ├── App.jsx
│       ├── components/
│       │   ├── Navbar.jsx
│       │   ├── SlotCard.jsx
│       │   └── StatCard.jsx
│       └── pages/
│           ├── Dashboard.jsx
│           ├── ParkingSlots.jsx
│           ├── BookingPage.jsx
│           └── AdminDashboard.jsx
└── README.md
```

---

## Status Logic (Physical vs. Reservation)

The backend separates **Physical Occupancy** (from ESP32 sensors or admin) from **Reservation Status** (from online bookings):

| Physical Status | Reservation Status | Display Status |
|---|---|---|
| `AVAILABLE` | `AVAILABLE` | **AVAILABLE** (Green) |
| `AVAILABLE` | `RESERVED` | **RESERVED** (Orange) |
| `OCCUPIED` | `AVAILABLE` | **OCCUPIED** (Red) |
| `OCCUPIED` | `RESERVED` | **OCCUPIED** (Red, flagged as Reserved & Occupied) |

---

## Installation & Running Locally

### 1. Start the Backend

```bash
cd backend
npm install
npm start
```

The backend runs at `http://localhost:5000`.
On first start, it automatically creates `parking.db` and seeds 20 parking slots (`P01`–`P20`) with sample occupied and reserved slots.

### 2. Start the Frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and proxies `/api` requests to the backend.

---

## REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/availability` | Summary stats (total, available, occupied, reserved) |
| `GET` | `/api/slots` | List all parking slots |
| `POST` | `/api/slots` | Admin: add a new slot (`{ "slot_number": "P21" }`) |
| `DELETE` | `/api/slots/:id` | Admin: remove a slot |
| `PATCH` | `/api/slots/:id/status` | Admin: update slot status |
| `POST` | `/api/sensors/update` | **ESP32 sensor update endpoint** |
| `GET` | `/api/bookings` | List all bookings |
| `GET` | `/api/bookings/:id` | Get booking details |
| `POST` | `/api/bookings` | Create a new booking |
| `DELETE` | `/api/bookings/:id` | Cancel a booking |

---

## ESP32 Integration (Wi-Fi HTTP POST)

The backend exposes:

```
POST http://<YOUR_COMPUTER_IP>:5000/api/sensors/update
Content-Type: application/json
```

### Example JSON Payloads (Postman / curl / ESP32)

**Vehicle detected in slot P01:**
```json
{
  "slotId": "P01",
  "occupied": true
}
```

**Vehicle left slot P01:**
```json
{
  "slotId": "P01",
  "occupied": false
}
```

### Quick Test with `curl`

```bash
curl -X POST http://localhost:5000/api/sensors/update \
  -H "Content-Type: application/json" \
  -d '{"slotId":"P01","occupied":true}'
```

The frontend polls the API every **5 seconds**, so dashboard counts and slot colors update automatically.

> **Note:** Until the physical ESP32 hardware is connected and tested, sensor updates are simulated via the Admin Dashboard or Postman/curl.

---

## Testing Checklist

1. Create a booking for an available slot (e.g. `P01`).
2. Confirm double booking for the same slot is blocked with HTTP `409`.
3. Send a sensor update via `POST /api/sensors/update` or the Admin Dashboard.
4. Cancel the reservation and confirm the slot becomes available again (unless physically occupied).
5. Verify dashboard statistics match the parking slots grid.
