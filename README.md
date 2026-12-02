# Dadri Unload Dashboard

Live TV dashboard + admin panel for **VTC Dadri – Daily Unloading & Loading Control Tower**.

- `index.html` – the live dashboard for the TV screen. No login. Updates instantly through Supabase Realtime, without a page refresh.
- `admin.html` – the admin panel. Log in to add, start, complete, edit or delete trucks. Every save goes live on the dashboard at once.
- Backend: Supabase project `dadri-unload-dashboard`, table `public.truck_operations`.

## How it works
| Dashboard field | Column |
|---|---|
| Truck | `truck_no` |
| Depot | `depot` |
| Cases | `cases` |
| Start / End | `start_time` / `end_time` (shown in IST) |
| Time | end − start (counts live while a truck is running) |
| Manpower | `manpower` |
| Status | `status` = `pending` / `running` / `completed` |

The KPI cards (Truck Today, Total Case, Completed, In Process, Pending Truck) are calculated from the day's rows.
Rows are sorted with pending first, then running, then completed. When there are more rows than fit on the screen, the dashboard pages through them every 10 seconds.

### Dashboard URL options
- `index.html?date=2026-12-01` – show a past day
- `index.html?page=15` – seconds per page when the list is long

## Security
- Anyone can **read** the data, so the TV screen needs no login.
- Only emails listed in `public.admin_users` can **write**. To add another admin:
  1. Create the user in Supabase → Authentication → Users → *Add user* (tick auto-confirm).
  2. Run `insert into public.admin_users (email) values ('new.person@example.com');`

## Hosting
Served by GitHub Pages from the `main` branch root.

Admin login: username `admin` (the panel maps it to `admin@vtcdadri.in` in Supabase Auth).

## Code layout
- `src/` – source: `dashboard.js`, `admin.js`, `common.js`, polyfills and the Supabase library.
- `assets/build/` – built files the pages load. Rebuild with `tools/build.sh` (needs esbuild).
  They are compiled for older engines (Chrome 58+), so TV browsers can run them.
  No outside CDN is needed: everything is served from this site.
