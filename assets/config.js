// Backend: VTC Dadri server on Hostinger (PostgreSQL + PostgREST), API compatible with Supabase.
// The anon key below is public on purpose — it only allows reading. Writes need an admin login,
// and Row Level Security on the server checks that (only emails in admin_users can write).
window.APP_CONFIG = {
  SUPABASE_URL: "https://srv2313559.hstgr.cloud",
  SUPABASE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InZ0Yy1kYWRyaSIsImlhdCI6MTc5ODQ0MjA2NCwiZXhwIjoyMTEzODAyMDY0fQ.fzbv-VmYjFWoxGY1f0u2KXLkTyPzmEZcq1fVWXXSNQU",
  REALTIME: false,      // the Hostinger server has no live socket; pages refresh every few seconds instead
  TABLE: "truck_operations",
  TIMEZONE: "Asia/Kolkata",
  SITE_TITLE: "VTC DADRI – DAILY UNLOADING & LOADING CONTROL TOWER",
};
