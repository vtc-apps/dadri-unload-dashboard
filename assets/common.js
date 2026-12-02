// Shared helpers for the dashboard and admin panel
(function () {
  const C = window.APP_CONFIG;
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
    realtime: { params: { eventsPerSecond: 10 } },
  });

  const TZ = C.TIMEZONE;

  // Today's date in IST as YYYY-MM-DD
  function todayIST() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }

  // "01-DEC-2026"
  function prettyDate(ymd) {
    const [y, m, d] = ymd.split("-").map(Number);
    const mon = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"][m - 1];
    return `${String(d).padStart(2, "0")}-${mon}-${y}`;
  }

  // ISO timestamp -> "HH:MM" in IST
  function hhmm(iso) {
    if (!iso) return "--";
    return new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  }

  // date "YYYY-MM-DD" + "HH:MM" (IST) -> ISO
  function toISO(ymd, time) {
    if (!time) return null;
    return new Date(`${ymd}T${time}:00+05:30`).toISOString();
  }

  // Duration between two timestamps as "HH:MM"
  function duration(startIso, endIso) {
    if (!startIso) return "--";
    const end = endIso ? new Date(endIso) : new Date();
    let mins = Math.max(0, Math.floor((end - new Date(startIso)) / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  const STATUS_ORDER = { pending: 0, running: 1, completed: 2 };

  // Pending first, then running, then completed
  function sortOps(rows) {
    return [...rows].sort((a, b) => {
      const s = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (s) return s;
      if (a.status === "completed") return new Date(b.end_time || b.updated_at) - new Date(a.end_time || a.updated_at);
      if (a.status === "running") return new Date(a.start_time || a.created_at) - new Date(b.start_time || b.created_at);
      return new Date(a.created_at) - new Date(b.created_at);
    });
  }

  function kpis(rows) {
    return {
      trucks: rows.length,
      cases: rows.reduce((s, r) => s + (Number(r.cases) || 0), 0),
      completed: rows.filter((r) => r.status === "completed").length,
      running: rows.filter((r) => r.status === "running").length,
      pending: rows.filter((r) => r.status === "pending").length,
    };
  }

  const fmtNum = (n) => Number(n || 0).toLocaleString("en-IN");

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  async function fetchDay(ymd) {
    const { data, error } = await sb.from(C.TABLE).select("*").eq("op_date", ymd);
    if (error) throw error;
    return data || [];
  }

  // Subscribe to every insert/update/delete on the table
  function subscribe(onChange, onStatus) {
    return sb
      .channel("truck-ops-live")
      .on("postgres_changes", { event: "*", schema: "public", table: C.TABLE }, onChange)
      .subscribe((status) => onStatus && onStatus(status));
  }

  window.App = { sb, C, todayIST, prettyDate, hhmm, toISO, duration, sortOps, kpis, fmtNum, esc, fetchDay, subscribe };
})();
