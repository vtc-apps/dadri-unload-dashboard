(function() {
  const { todayIST, prettyDate, hhmm, duration, sortOps, kpis, fmtNum, esc, fetchDay, belongsTo, recentDays, subscribe, watchVersion } = window.App;
  const params = new URLSearchParams(location.search);
  let fixedDate = params.get("date") && params.get("date") !== todayIST() ? params.get("date") : null;
  let day = fixedDate || todayIST();
  let histTimer = null;
  const HIST_TIMEOUT_MIN = 3;
  let rows = [];
  let page = 0;
  let recentlyChanged = /* @__PURE__ */ new Set();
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
    const html = (r) => {
      var _a;
      const label = r.status.toUpperCase();
      const typeTag = r.operation_type === "loading" ? '<span class="type">LOAD</span>' : "";
      return '<tr class="'.concat(recentlyChanged.has(r.id) ? "changed" : "", '">\n        <td class="truck">').concat(esc(r.truck_no)).concat(typeTag, '</td>\n        <td data-l="DEPOT">').concat(esc((r.depot || "").toUpperCase()), '</td>\n        <td data-l="CASES">').concat(fmtNum(r.cases), '</td>\n        <td data-l="START">').concat(hhmm(r.start_time), '</td>\n        <td data-l="END">').concat(hhmm(r.end_time), '</td>\n        <td data-l="TIME">').concat(r.status === "pending" ? "--" : duration(r.start_time, r.end_time), '</td>\n        <td data-l="MANPOWER">').concat((_a = r.manpower) != null ? _a : "--", '</td>\n        <td class="status ').concat(r.status, '"><span class="dot"></span>').concat(label, "</td>\n      </tr>");
    };
    const tbody = $("rows");
    tbody.innerHTML = sorted.slice(0, 1).map(html).join("");
    const per = rowsPerPage();
    const pages = Math.max(1, Math.ceil(sorted.length / per));
    if (page >= pages) page = 0;
    tbody.innerHTML = sorted.slice(page * per, page * per + per).map(html).join("");
    $("pager").textContent = pages > 1 ? "Page ".concat(page + 1, " / ").concat(pages) : "";
    render.pages = pages;
  }
  async function load() {
    try {
      if (!fixedDate) day = todayIST();
      rows = await fetchDay(day);
      $("err").style.display = "none";
      lastOk = Date.now();
      updateDot();
      $("updated").textContent = "\xB7 updated " + (/* @__PURE__ */ new Date()).toLocaleTimeString("en-GB", { timeZone: window.App.C.TIMEZONE, hour12: false });
      render();
    } catch (e) {
      $("err").textContent = "Connection issue \u2013 retrying\u2026";
      $("err").style.display = "block";
      updateDot();
    }
  }
  function onChange(payload) {
    const rec = payload.new && payload.new.id ? payload.new : null;
    const old = payload.old || {};
    if (payload.eventType === "DELETE") {
      rows = rows.filter((r) => r.id !== old.id);
    } else if (rec) {
      rows = rows.filter((r) => r.id !== rec.id);
      if (belongsTo(rec, day)) rows.push(rec);
      recentlyChanged.add(rec.id);
      setTimeout(() => {
        recentlyChanged.delete(rec.id);
        render();
      }, 4e3);
    }
    render();
  }
  let realtimeOk = false, lastOk = 0;
  function updateDot() {
    $("liveDot").classList.toggle("off", !(realtimeOk || Date.now() - lastOk < 3e4));
  }
  subscribe(onChange, (status) => {
    realtimeOk = status === "SUBSCRIBED";
    updateDot();
    if (realtimeOk) load();
  });
  setInterval(() => {
    $("clock").textContent = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-GB", { timeZone: window.App.C.TIMEZONE, hour12: false });
    if (!fixedDate && todayIST() !== day) load();
  }, 1e3);
  setInterval(render, 3e4);
  let tick = 0;
  setInterval(() => {
    tick++;
    if (!realtimeOk || tick % 4 === 0) load();
    else updateDot();
  }, 5e3);
  watchVersion();
  setInterval(() => {
    if ((render.pages || 1) > 1) {
      page++;
      render();
    }
  }, PAGE_SECONDS * 1e3);
  window.addEventListener("resize", render);
  const shift = (ymd, n) => {
    const d = new Date("".concat(ymd, "T12:00:00+05:30"));
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  function setMode() {
    const hist = !!fixedDate;
    document.body.classList.toggle("history", hist);
    $("subText").textContent = hist ? "PREVIOUS DATA \u2013 ".concat(prettyDate(day)) : "LIVE OPERATION STATUS";
    $("kTrucksLabel").textContent = hist ? "Trucks" : "Truck Today";
    $("liveBtn").style.display = hist ? "" : "none";
    $("prevDayBtn").style.display = $("nextDayBtn").style.display = hist ? "" : "none";
    const url = new URL(location.href);
    hist ? url.searchParams.set("date", day) : url.searchParams.delete("date");
    history.replaceState(null, "", url);
    clearTimeout(histTimer);
    if (hist) histTimer = setTimeout(() => showDate(null), HIST_TIMEOUT_MIN * 6e4);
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
    $("dayList").innerHTML = '<li class="meta">Loading\u2026</li>';
    try {
      const days = (await recentDays(60)).filter((d) => d.date < todayIST());
      $("dayList").innerHTML = days.length ? days.map((d) => '<li data-d="'.concat(d.date, '"><b>').concat(prettyDate(d.date), '</b><span class="meta">').concat(d.trucks, " truck").concat(d.trucks === 1 ? "" : "s", " \xB7 ").concat(fmtNum(d.cases), " cases</span></li>")).join("") : '<li class="meta">No previous data yet.</li>';
    } catch (e) {
      $("dayList").innerHTML = '<li class="meta">Could not load dates.</li>';
    }
  }
  $("histBtn").onclick = openPicker;
  $("closeModal").onclick = () => $("modal").classList.remove("show");
  $("modal").onclick = (e) => {
    if (e.target.id === "modal") $("modal").classList.remove("show");
  };
  $("dayList").onclick = (e) => {
    const li = e.target.closest("li[data-d]");
    if (li) showDate(li.dataset.d);
  };
  $("goDate").onclick = () => $("pickDate").value && showDate($("pickDate").value);
  $("liveBtn").onclick = () => showDate(null);
  $("prevDayBtn").onclick = () => showDate(shift(day, -1));
  $("nextDayBtn").onclick = () => showDate(shift(day, 1));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") $("modal").classList.remove("show");
  });
  setMode();
  load();
})();
