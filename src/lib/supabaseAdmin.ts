import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// client สิทธิ์เต็ม (service role) — ใช้ฝั่ง server เท่านั้น ห้าม import จาก client component
// ตาราง push_* เปิด RLS แบบไม่มี policy → anon key อ่าน/เขียนไม่ได้ เหลือเฉพาะ service role
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

export const supabaseAdmin: SupabaseClient | null =
  url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false } }) : null
