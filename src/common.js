// Shared helpers for the dashboard and admin panel
(function () {
  const C = window.APP_CONFIG;
  // ---------- login token (admin) ----------
  const TOKEN_KEY = "dadri_session";
  const store = {
    get() { try { const s = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return s && s.expires_at * 1000 > Date.now() + 60000 ? s : null; } catch (e) { return null; } },
    set(s) { try { localStorage.setItem(TOKEN_KEY, JSON.stringify(s)); } catch (e) {} },
    clear() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} },
  };

  // Supabase backend uses Supabase Auth + Realtime; the Hostinger backend uses the login() RPC token
  const SUPA = C.AUTH === "supabase";
  const sb = SUPA
    ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true }, realtime: { params: { eventsPerSecond: 10 } } })
    : window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
        accessToken: async () => { const s = store.get(); return s ? s.access_token : C.SUPABASE_KEY; },
      });

  const auth = SUPA ? sb.auth : {
    async getSession() { const s = store.get(); return { data: { session: s ? { user: s.user, expires_at: s.expires_at } : null } }; },
    async signInWithPassword({ email, password }) {
      store.clear();
      const { data, error } = await sb.rpc("login", { email, password });
      if (error) return { data: null, error: { message: /invalid/i.test(error.message) ? "Invalid login credentials" : error.message } };
      store.set(data);
      return { data: { session: { user: data.user, expires_at: data.expires_at } }, error: null };
    },
    async signOut() { store.clear(); return { error: null }; },
  };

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

  // Start of a day in IST as ISO timestamp
  const dayStartISO = (ymd) => new Date(`${ymd}T00:00:00+05:30`).toISOString();

  // Does a record belong on the screen for this day?
  // Today's view also carries over trucks from earlier days that are still
  // pending/running, or that were completed today (e.g. started before midnight).
  function belongsTo(r, ymd) {
    if (!r || r.deleted_at) return false;
    if (r.op_date === ymd) return true;
    if (ymd !== todayIST() || r.op_date > ymd) return false;
    return r.status !== "completed" || (r.end_time && new Date(r.end_time) >= new Date(dayStartISO(ymd)));
  }

  async function fetchDay(ymd) {
    let q = sb.from(C.TABLE).select("*");
    q = ymd === todayIST()
      ? q.or(`op_date.eq.${ymd},and(op_date.lt.${ymd},status.neq.completed),and(op_date.lt.${ymd},end_time.gte.${dayStartISO(ymd)})`)
      : q.eq("op_date", ymd);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).filter((r) => belongsTo(r, ymd));
  }

  // Dates that have records, newest first: [{date, trucks, cases}]
  async function recentDays(limitDays = 60) {
    const since = new Date(Date.now() - limitDays * 86400000).toISOString().slice(0, 10);
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from(C.TABLE).select("op_date,cases,deleted_at").gte("op_date", since).order("op_date", { ascending: false }).range(i, i + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) break;
    }
    const m = new Map();
    out.filter((r) => !r.deleted_at).forEach((r) => {
      const d = m.get(r.op_date) || { date: r.op_date, trucks: 0, cases: 0 };
      d.trucks++; d.cases += Number(r.cases) || 0; m.set(r.op_date, d);
    });
    return [...m.values()];
  }

  // Subscribe to every insert/update/delete on the table
  // Realtime subscription that reconnects by itself if the connection drops
  // (TV sleep, Wi-Fi blip, laptop lid closed …).
  function subscribe(onChange, onStatus) {
    if (C.REALTIME === false) { // no live socket on this server: pages poll instead
      setTimeout(() => onStatus && onStatus("CLOSED"), 0);
      return { reconnect() {} };
    }
    let ch = null, retry = null, n = 0;
    const connect = () => {
      clearTimeout(retry);
      const id = ++n;
      const old = ch;
      ch = null;
      if (old) sb.removeChannel(old); // its CLOSED callback is ignored below
      ch = sb.channel("truck-ops-live-" + id)
        .on("postgres_changes", { event: "*", schema: "public", table: C.TABLE }, onChange)
        .subscribe((status) => {
          if (id !== n) return; // status from an old, replaced channel
          onStatus && onStatus(status);
          if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
            clearTimeout(retry);
            retry = setTimeout(connect, 10000);
          }
        });
    };
    connect();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") connect(); });
    window.addEventListener("online", connect);
    return { reconnect: connect };
  }

  // Reload the page automatically when a new version is published to GitHub,
  // so a TV left running never stays on old code.
  function watchVersion(everyMs = 120000) {
    let current = null;
    const check = async () => {
      try {
        const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
        if (!r.ok) return;
        const v = (await r.json()).version;
        if (current && v && v !== current) location.reload();
        current = current || v;
      } catch (e) { /* offline – try next time */ }
    };
    check();
    setInterval(check, everyMs);
  }

  window.App = { sb, auth, C, todayIST, prettyDate, hhmm, toISO, duration, sortOps, kpis, fmtNum, esc, fetchDay, belongsTo, recentDays, subscribe, watchVersion };
})();
