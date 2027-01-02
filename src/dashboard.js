(function () {
  const { todayIST, prettyDate, hhmm, duration, sortOps, kpis, fmtNum, esc, fetchDay, belongsTo, recentDays, subscribe, watchVersion } = window.App;

  // ?date=YYYY-MM-DD shows a past day; otherwise follows today (IST) and rolls over at midnight
  const params = new URLSearchParams(location.search);
  let fixedDate = params.get("date") && params.get("date") !== todayIST() ? params.get("date") : null; // null = live (today)
  let day = fixedDate || todayIST();
  let histTimer = null;
  const HIST_TIMEOUT_MIN = 3; // TV goes back to live after 3 minutes on old data
  let rows = [];
  let page = 0;
  let recentlyChanged = new Set();
  const PAGE_SECONDS = Number(params.get("page") || 10);

  const $ = (id) => document.getElementById(id);

  function setKpi(id, val) {
    const el = $(id);
    if (el.textContent !== val) {
      el.textContent = val;
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 700);
    }
  }

  // Phones scroll through all trucks (same rule as the phone styles in index.html); TVs turn pages
  const phone = window.matchMedia("(max-width: 760px), (max-width: 960px) and (max-height: 480px)");

  function rowsPerPage() {
    if (phone.matches) return Math.max(1, rows.length);
    const wrap = $("wrap");
    const head = wrap.querySelector("thead").offsetHeight || 40;
    const sample = wrap.querySelector("tbody tr");
    const rowH = sample ? sample.offsetHeight : head * 1.1;
    return Math.max(1, Math.floor((wrap.clientHeight - head) / rowH));
  }

  function render() {
    $("date").textContent = prettyDate(day);
    const k = kpis(rows);
    setKpi("kTrucks", fmtNum(k.trucks));
    setKpi("kCases", fmtNum(k.cases));
    setKpi("kDone", fmtNum(k.completed));
    setKpi("kRun", fmtNum(k.running));
    setKpi("kPend", fmtNum(k.pending));

    const sorted = sortOps(rows);
    $("empty").style.display = sorted.length ? "none" : "block";

    // Render once to measure, then slice to the current page
    const html = (r) => {
      const label = r.status.toUpperCase();
      const typeTag = r.operation_type === "loading" ? '<span class="type">LOAD</span>' : "";
      return `<tr class="${recentlyChanged.has(r.id) ? "changed" : ""}">
        <td class="truck">${esc(r.truck_no)}${typeTag}</td>
        <td data-l="DEPOT">${esc((r.depot || "").toUpperCase())}</td>
        <td data-l="CASES">${fmtNum(r.cases)}</td>
        <td data-l="START">${hhmm(r.start_time)}</td>
        <td data-l="END">${hhmm(r.end_time)}</td>
        <td data-l="TIME">${r.status === "pending" ? "--" : duration(r.start_time, r.end_time)}</td>
        <td data-l="MANPOWER">${r.manpower ?? "--"}</td>
        <td class="status ${r.status}"><span class="dot"></span>${label}</td>
      </tr>`;
    };

    const tbody = $("rows");
    tbody.innerHTML = sorted.slice(0, 1).map(html).join("");
    const per = rowsPerPage();
    const pages = Math.max(1, Math.ceil(sorted.length / per));
    if (page >= pages) page = 0;
    tbody.innerHTML = sorted.slice(page * per, page * per + per).map(html).join("");
    $("pager").textContent = pages > 1 ? `Page ${page + 1} / ${pages}` : "";
    render.pages = pages;
  }

  async function load() {
    try {
      if (!fixedDate) day = todayIST();
      rows = await fetchDay(day);
      $("err").style.display = "none";
      lastOk = Date.now(); updateDot();
      $("updated").textContent = "· updated " + new Date().toLocaleTimeString("en-GB", { timeZone: window.App.C.TIMEZONE, hour12: false });
      render();
    } catch (e) {
      $("err").textContent = "Connection issue – retrying…";
      $("err").style.display = "block";
      updateDot();
    }
  }

  // Apply realtime changes straight into the list (no page refresh)
  function onChange(payload) {
    const rec = payload.new && payload.new.id ? payload.new : null;
    const old = payload.old || {};
    if (payload.eventType === "DELETE") {
      rows = rows.filter((r) => r.id !== old.id);
    } else if (rec) {
      rows = rows.filter((r) => r.id !== rec.id);
      if (belongsTo(rec, day)) rows.push(rec);
      recentlyChanged.add(rec.id);
      setTimeout(() => { recentlyChanged.delete(rec.id); render(); }, 4000);
    }
    render();
  }

  // Live dot is green while data is fresh — via instant realtime updates, or via the
  // regular refresh when the network blocks realtime (some office/TV networks do).
  let realtimeOk = false, lastOk = 0;
  function updateDot() { $("liveDot").classList.toggle("off", !(realtimeOk || Date.now() - lastOk < 30000)); }
  subscribe(onChange, (status) => {
    realtimeOk = status === "SUBSCRIBED";
    updateDot();
    if (realtimeOk) load(); // resync after (re)connect
  });

  // Clock + running timers, every second
  setInterval(() => {
    $("clock").textContent = new Date().toLocaleTimeString("en-GB", { timeZone: window.App.C.TIMEZONE, hour12: false });
    if (!fixedDate && todayIST() !== day) load(); // midnight rollover
  }, 1000);
  setInterval(render, 30000);           // refresh running durations
  // Regular refresh: every 5 s when realtime is unavailable, every 20 s when it works
  let tick = 0;
  setInterval(() => { tick++; if (!realtimeOk || tick % 4 === 0) load(); else updateDot(); }, 5000);
  watchVersion();                       // auto-reload when a new version is deployed
  setInterval(() => { if ((render.pages || 1) > 1) { page++; render(); } }, PAGE_SECONDS * 1000);
  window.addEventListener("resize", render);

  // ---------- PREVIOUS DATA ----------
  const shift = (ymd, n) => { const d = new Date(`${ymd}T12:00:00+05:30`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  function setMode() {
    const hist = !!fixedDate;
    document.body.classList.toggle("history", hist);
    $("subText").textContent = hist ? `PREVIOUS DATA – ${prettyDate(day)}` : "LIVE OPERATION STATUS";
    $("kTrucksLabel").textContent = hist ? "Trucks" : "Truck Today";
    $("liveBtn").style.display = hist ? "" : "none";
    $("prevDayBtn").style.display = $("nextDayBtn").style.display = hist ? "" : "none";
    const url = new URL(location.href);
    hist ? url.searchParams.set("date", day) : url.searchParams.delete("date");
    history.replaceState(null, "", url);
    clearTimeout(histTimer);
    if (hist) histTimer = setTimeout(() => showDate(null), HIST_TIMEOUT_MIN * 60000);
  }

  function showDate(ymd) {
    const today = todayIST();
    fixedDate = ymd && ymd < today ? ymd : null;
    day = fixedDate || today;
    page = 0;
    $("modal").classList.remove("show");
    setMode();
    load();
  }

  async function openPicker() {
    $("modal").classList.add("show");
    const yest = shift(todayIST(), -1);
    $("pickDate").max = yest;
    $("pickDate").value = fixedDate || yest;
    $("dayList").innerHTML = '<li class="meta">Loading…</li>';
    try {
      const days = (await recentDays(60)).filter((d) => d.date < todayIST());
      $("dayList").innerHTML = days.length
        ? days.map((d) => `<li data-d="${d.date}"><b>${prettyDate(d.date)}</b><span class="meta">${d.trucks} truck${d.trucks === 1 ? "" : "s"} · ${fmtNum(d.cases)} cases</span></li>`).join("")
        : '<li class="meta">No previous data yet.</li>';
    } catch (e) { $("dayList").innerHTML = '<li class="meta">Could not load dates.</li>'; }
  }

  $("histBtn").onclick = openPicker;
  $("closeModal").onclick = () => $("modal").classList.remove("show");
  $("modal").onclick = (e) => { if (e.target.id === "modal") $("modal").classList.remove("show"); };
  $("dayList").onclick = (e) => { const li = e.target.closest("li[data-d]"); if (li) showDate(li.dataset.d); };
  $("goDate").onclick = () => $("pickDate").value && showDate($("pickDate").value);
  $("liveBtn").onclick = () => showDate(null);
  $("prevDayBtn").onclick = () => showDate(shift(day, -1));
  $("nextDayBtn").onclick = () => showDate(shift(day, 1));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("modal").classList.remove("show"); });
  setMode();

  load();
})();
