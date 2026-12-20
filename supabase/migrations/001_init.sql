-- Smart Parking System - Supabase PostgreSQL Schema & RLS Policies
-- Exactly 4 physical parking spaces: P01, P02, P03, P04
-- Zero sample reservations, customers, sessions, or fees.

create extension if not exists "pgcrypto";

-- A. Parking Spaces
create table if not exists public.parking_spaces (
  id uuid primary key default gen_random_uuid(),
  slot_number text unique not null check (slot_number in ('P01', 'P02', 'P03', 'P04')),
  physical_status text not null default 'UNKNOWN' check (physical_status in ('AVAILABLE', 'OCCUPIED', 'UNKNOWN')),
  reservation_status text not null default 'AVAILABLE' check (reservation_status in ('AVAILABLE', 'RESERVED')),
  last_sensor_update timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- B. Customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text unique not null,
  phone_number text,
  rfid_card_id text unique,
  rfid_status text not null default 'ACTIVE' check (rfid_status in ('ACTIVE', 'BLOCKED')),
  created_at timestamptz not null default now()
);

-- C. Reservations
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  parking_slot_id uuid not null references public.parking_spaces(id) on delete cascade,
  reservation_date date not null,
  arrival_time time not null,
  booking_status text not null default 'RESERVED' check (booking_status in ('RESERVED', 'CANCELLED', 'COMPLETED')),
  created_at timestamptz not null default now()
);

-- Prevent duplicate active reservations on the same slot
create unique index if not exists idx_unique_active_reservation_per_slot
  on public.reservations (parking_slot_id)
  where booking_status = 'RESERVED';

-- D. Parking Sessions
create table if not exists public.parking_sessions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  parking_slot_id uuid not null references public.parking_spaces(id) on delete cascade,
  reservation_id uuid references public.reservations(id) on delete set null,
  entry_time timestamptz not null default now(),
  exit_time timestamptz,
  duration_minutes integer,
  session_status text not null default 'ACTIVE' check (session_status in ('ACTIVE', 'COMPLETED'))
);

-- Prevent two active parking sessions on the same slot
create unique index if not exists idx_unique_active_session_per_slot
  on public.parking_sessions (parking_slot_id)
  where session_status = 'ACTIVE';

-- E. Parking Fees
create table if not exists public.parking_fees (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  parking_session_id uuid not null unique references public.parking_sessions(id) on delete cascade,
  amount numeric(10, 2) not null default 0.00,
  currency text not null default 'EGP',
  calculation_status text not null default 'CALCULATED' check (calculation_status in ('PENDING', 'CALCULATED')),
  payment_status text not null default 'UNPAID' check (payment_status in ('PENDING', 'PAID', 'UNPAID')),
  created_at timestamptz not null default now()
);

-- F. ESP32 Devices
create table if not exists public.esp32_devices (
  id uuid primary key default gen_random_uuid(),
  device_name text unique not null,
  device_status text not null default 'OFFLINE' check (device_status in ('ONLINE', 'OFFLINE')),
  last_heartbeat timestamptz,
  created_at timestamptz not null default now()
);

-- Seed ONLY the 4 physical parking spaces (no sample reservations/customers/sessions)
insert into public.parking_spaces (slot_number, physical_status, reservation_status)
values
  ('P01', 'UNKNOWN', 'AVAILABLE'),
  ('P02', 'UNKNOWN', 'AVAILABLE'),
  ('P03', 'UNKNOWN', 'AVAILABLE'),
  ('P04', 'UNKNOWN', 'AVAILABLE')
on conflict (slot_number) do nothing;

-- Seed default ESP32 device entry
insert into public.esp32_devices (device_name, device_status)
values ('ESP32_01', 'OFFLINE')
on conflict (device_name) do nothing;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Customers can only access their own records. Service role bypasses RLS.
-- =============================================================================
alter table public.parking_spaces enable row level security;
alter table public.customers enable row level security;
alter table public.reservations enable row level security;
alter table public.parking_sessions enable row level security;
alter table public.parking_fees enable row level security;
alter table public.esp32_devices enable row level security;

-- Public read of parking space availability and ESP32 connection status
create policy "Public can view parking spaces"
  on public.parking_spaces for select using (true);

create policy "Public can view ESP32 device status"
  on public.esp32_devices for select using (true);

-- Customers: own profile only
create policy "Customers can view own profile"
  on public.customers for select using (auth.uid() = id);

create policy "Customers can update own profile"
  on public.customers for update using (auth.uid() = id);

-- Reservations: own reservations only
create policy "Customers can view own reservations"
  on public.reservations for select using (auth.uid() = customer_id);

create policy "Customers can create own reservations"
  on public.reservations for insert with check (auth.uid() = customer_id);

create policy "Customers can cancel own reservations"
  on public.reservations for update using (auth.uid() = customer_id);

-- Parking sessions: own sessions only
create policy "Customers can view own parking sessions"
  on public.parking_sessions for select using (auth.uid() = customer_id);

-- Parking fees: own fees only
create policy "Customers can view own parking fees"
  on public.parking_fees for select using (auth.uid() = customer_id);
