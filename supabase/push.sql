-- ตารางสำหรับระบบแจ้งเตือน (Web Push) — รันครั้งเดียวใน Supabase SQL Editor
-- เปิด RLS โดยไม่ใส่ policy: เฉพาะ service role (ฝั่ง server) เข้าถึงได้

create table if not exists push_subscriptions (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  name       text not null,
  created_at timestamptz not null default now()
);

-- snapshot ตารางล่าสุดที่ "แจ้งเตือนไปแล้ว" ต่อเดือน — ใช้เทียบหา diff ว่าใครเวรเปลี่ยน
create table if not exists push_state (
  month      int not null,
  thai_year  int not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (month, thai_year)
);

alter table push_subscriptions enable row level security;
alter table push_state enable row level security;
