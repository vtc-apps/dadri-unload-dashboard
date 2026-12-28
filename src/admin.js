(function () {
  const { sb, auth, C, todayIST, toISO, hhmm, duration, sortOps, kpis, fmtNum, esc, fetchDay, subscribe, watchVersion } = window.App;
  const $ = (id) => document.getElementById(id);
  let rows = [];
  let editingId = null;
  let viewDay = todayIST();

  function toast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg; t.className = "toast show" + (isErr ? " error" : "");
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = "toast"), 2600);
  }

  // ---------- AUTH ----------
  async function showApp(session) {
    const { data: isAdmin, error } = await sb.rpc("is_admin");
    if (error || !isAdmin) {
      await auth.signOut();
      $("loginMsg").textContent = "This account is not an admin.";
      return showLogin();
    }
    $("loginView").style.display = "none";
    $("appView").style.display = "block";
    $("who").textContent = session.user.email.replace("@vtcdadri.in", "");
    resetForm();
    $("viewDate").value = viewDay;
    $("exFrom").value = viewDay; $("exTo").value = viewDay;
    await load();
    loadDepots(); loadDocks();
  }
  function showLogin() { $("appView").style.display = "none"; $("loginView").style.display = "flex"; }

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginMsg").textContent = "Signing in…";
    let user = $("email").value.trim().toLowerCase();
    if (!user.includes("@")) user += "@vtcdadri.in"; // "admin" -> admin@vtcdadri.in
    const { data, error } = await auth.signInWithPassword({ email: user, password: $("password").value });
    if (error && /invalid/i.test(error.message)) { $("loginMsg").textContent = "Wrong username or password"; return; }
    if (error) { $("loginMsg").textContent = error.message; return; }
    $("loginMsg").textContent = "";
    showApp(data.session);
  });
  $("logout").onclick = async () => { await auth.signOut(); showLogin(); };

  // ---------- DATA ----------
  async function load() {
    try { rows = await fetchDay(viewDay); render(); }
    catch (e) { toast("Load failed: " + e.message, true); }
  }

  async function loadDepots() {
    const { data: cData } = await sb.from(C.TABLE).select("contractor_name").not("contractor_name", "is", null).order("created_at", { ascending: false }).limit(500);
    const cons = [...new Set((cData || []).map((d) => d.contractor_name.trim()).filter(Boolean))].sort();
    $("contractors").innerHTML = cons.map((d) => `<option value="${esc(d)}">`).join("");
  }

  // ---------- DOCKS ----------
  // A dock is busy while a truck on it is pending or running (any date).
  const DOCKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  let busy = new Map(); // dock -> truck_no
  async function loadDocks() {
    const { data, error } = await sb.from(C.TABLE).select("id,dock_no,truck_no,status").not("dock_no", "is", null).neq("status", "completed");
    if (error) return;
    busy = new Map(data.map((r) => [r.dock_no, { truck: r.truck_no, id: r.id }]));
    fillDockSelect();
  }
  const freeDocks = (ownId) => DOCKS.filter((d) => !busy.has(d) || busy.get(d).id === ownId);
  function fillDockSelect() {
    const sel = $("f_dock"), keep = sel.value;
    const free = freeDocks(editingId);
    sel.innerHTML = '<option value="">— Not assigned —</option>' + free.map((d) => `<option value="${d}">Dock ${d}</option>`).join("");
    if (keep && free.includes(Number(keep))) sel.value = keep;
    $("dockHint").textContent = busy.size ? "In use: " + [...busy.entries()].filter(([, v]) => v.id !== editingId).sort((a, b) => a[0] - b[0]).map(([d, v]) => `${d} (${v.truck})`).join(", ") : "All docks free";
  }
  const dockError = (error, dock) => (error && error.code === "23505" ? `Dock ${dock} is already in use by another truck` : error && error.message);

  function render() {
    const k = kpis(rows);
    $("kT").textContent = fmtNum(k.trucks); $("kC").textContent = fmtNum(k.cases);
    $("kD").textContent = k.completed; $("kR").textContent = k.running; $("kP").textContent = k.pending;
    const sorted = sortOps(rows);
    $("emptyList").style.display = sorted.length ? "none" : "block";
    $("list").innerHTML = sorted.map((r) => `
      <tr>
        <td class="c-truck"><b>${esc(r.truck_no)}</b>${r.op_date !== viewDay ? `<br><small class="muted">from ${r.op_date}</small>` : ""}</td>
        <td data-l="Type">${r.operation_type === "loading" ? "Loading" : "Unloading"}</td>
        <td data-l="Depot">${esc((r.depot || "").toUpperCase())}</td>
        <td data-l="Dock">${r.dock_no ? "Dock " + r.dock_no : "--"}</td>
        <td data-l="Contractor">${esc(r.contractor_name || "--")}</td>
        <td data-l="Cases">${fmtNum(r.cases)}</td>
        <td data-l="Start">${hhmm(r.start_time)}</td>
        <td data-l="End">${hhmm(r.end_time)}</td>
        <td data-l="Time">${r.status === "pending" ? "--" : duration(r.start_time, r.end_time)}</td>
        <td data-l="Manpower">${r.manpower ?? "--"}</td>
        <td class="c-status"><span class="pill ${r.status}">${r.status.toUpperCase()}</span></td>
        <td class="c-actions"><div class="row-actions">
          ${r.status === "pending" ? `<button class="btn-sm btn-start" data-act="start" data-id="${r.id}">▶ Start</button>` : ""}
          ${r.status === "running" ? `<button class="btn-sm btn-done" data-act="done" data-id="${r.id}">✔ Complete</button>` : ""}
          ${r.status !== "pending" ? `<button class="btn-sm btn-sec" data-act="undo" data-id="${r.id}" title="Undo last Start/Complete">↺ Undo</button>` : ""}
          <button class="btn-sm btn-sec" data-act="edit" data-id="${r.id}">✎ Edit</button>
        </div></td>
      </tr>`).join("");
  }

  // ---------- FORM ----------
  function resetForm() {
    editingId = null;
    $("opForm").reset();
    [...$("f_depot").querySelectorAll("option[data-legacy]")].forEach((o) => o.remove());
    $("f_date").value = viewDay;
    $("formTitle").textContent = "➕ Add Truck";
    $("saveBtn").innerHTML = "💾 Save &amp; Push Live";
    $("cancelEdit").style.display = "none";
    $("formCard").classList.remove("editing");
    fillDockSelect();
  }
  $("cancelEdit").onclick = resetForm;

  function fillForm(r) {
    editingId = r.id;
    $("f_date").value = r.op_date;
    $("f_type").value = r.operation_type;
    $("f_truck").value = r.truck_no;
    // Older records may have a depot outside the list – keep it selectable while editing
    const dep = (r.depot || "").toUpperCase(), sel = $("f_depot");
    [...sel.querySelectorAll("option[data-legacy]")].forEach((o) => o.remove());
    if (dep && ![...sel.options].some((o) => o.value === dep)) {
      const o = new Option(dep + " (old)", dep); o.setAttribute("data-legacy", ""); sel.add(o);
    }
    sel.value = dep;
    $("f_cases").value = r.cases;
    $("f_man").value = r.manpower ?? "";
    $("f_contractor").value = r.contractor_name || "";
    fillDockSelect();
    $("f_dock").value = r.dock_no ? String(r.dock_no) : "";
    $("f_remarks").value = r.remarks || "";
    $("formTitle").textContent = "✎ Edit Truck " + r.truck_no;
    $("saveBtn").innerHTML = "💾 Update &amp; Push Live";
    $("cancelEdit").style.display = "inline-flex";
    $("formCard").classList.add("editing");
    $("formCard").scrollIntoView({ behavior: "smooth" });
  }

  $("opForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const date = $("f_date").value;

    const rec = {
      op_date: date,
      operation_type: $("f_type").value,
      truck_no: $("f_truck").value.trim().toUpperCase(),
      depot: $("f_depot").value.trim().toUpperCase(),
      cases: Number($("f_cases").value || 0),
      manpower: $("f_man").value === "" ? null : Number($("f_man").value),
      contractor_name: $("f_contractor").value.trim() || null,
      dock_no: $("f_dock").value ? Number($("f_dock").value) : null,
      remarks: $("f_remarks").value.trim() || null,
    };
    $("saveBtn").disabled = true;
    // Times and status are only set by the Start / Complete buttons
    const q = editingId ? sb.from(C.TABLE).update(rec).eq("id", editingId) : sb.from(C.TABLE).insert({ ...rec, status: "pending" });
    const { error } = await q;
    $("saveBtn").disabled = false;
    if (error) { loadDocks(); return toast("Save failed: " + dockError(error, rec.dock_no), true); }
    toast(editingId ? "Updated – dashboard refreshed live" : "Added – dashboard refreshed live");
    if (date !== viewDay) { viewDay = date; $("viewDate").value = date; }
    resetForm();
    load(); loadDepots(); loadDocks();
  });

  // ---------- ROW ACTIONS ----------
  $("list").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const r = rows.find((x) => x.id === b.dataset.id);
    if (!r) return;
    const act = b.dataset.act;
    if (act === "edit") return fillForm(r);
    let patch;
    if (act === "start") {
      let man = r.manpower;
      if (man == null) {
        const v = prompt(`Manpower for ${r.truck_no}?`, "");
        if (v === null) return;
        man = v === "" ? null : Number(v);
      }
      let dock = r.dock_no;
      if (!dock) {
        await loadDocks();
        const free = freeDocks(r.id);
        if (!free.length) return toast("All docks are in use – complete a truck first", true);
        const v = prompt(`Dock No. for ${r.truck_no}?\nFree docks: ${free.join(", ")}`, String(free[0]));
        if (v === null) return;
        dock = Number(v);
        if (!free.includes(dock)) return toast(`Dock ${v} is not free`, true);
      }
      patch = { status: "running", start_time: new Date().toISOString(), manpower: man, dock_no: dock };
    }
    if (act === "done") patch = { status: "completed", end_time: new Date().toISOString() };
    if (act === "undo") {
      const back = r.status === "completed" ? "Running (end time cleared)" : "Pending (start time cleared)";
      if (!confirm(`Move ${r.truck_no} back to ${back}?`)) return;
      patch = r.status === "completed" ? { status: "running", end_time: null } : { status: "pending", start_time: null, end_time: null };
    }
    const { error } = await sb.from(C.TABLE).update(patch).eq("id", r.id);
    loadDocks();
    error ? toast(dockError(error, patch.dock_no || r.dock_no), true) : (toast({ start: "Started", done: "Completed", undo: "Undone" }[act]), load());
  });

  // ---------- DATE / EXPORT ----------
  $("viewDate").onchange = () => { viewDay = $("viewDate").value || todayIST(); if (!editingId) $("f_date").value = viewDay; load(); };
  $("todayBtn").onclick = () => { viewDay = todayIST(); $("viewDate").value = viewDay; if (!editingId) $("f_date").value = viewDay; load(); };

  // Fetch every row in a date range (or all rows), 1000 at a time
  async function fetchAll(from, to) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      let q = sb.from(C.TABLE).select("*").order("op_date").order("created_at").range(i, i + 999);
      if (from) q = q.gte("op_date", from);
      if (to) q = q.lte("op_date", to);
      const { data, error } = await q;
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  const HEAD = ["Date","Operation","Truck","Depot","Dock","Contractor","Cases","Start","End","Duration (HH:MM)","Manpower","Status","Remarks","Entered By","Last Updated"];
  const toRow = (r) => [
    r.op_date, r.operation_type, r.truck_no, r.depot, r.dock_no || "", r.contractor_name || "", Number(r.cases) || 0, r.start_time ? hhmm(r.start_time) : "",
    r.end_time ? hhmm(r.end_time) : "", r.status === "pending" ? "" : duration(r.start_time, r.end_time),
    r.manpower ?? "", r.status, r.remarks || "", r.created_by || "",
    new Date(r.updated_at).toLocaleString("en-GB", { timeZone: C.TIMEZONE }),
  ];
  const mins = (r) => (r.start_time && r.end_time ? (new Date(r.end_time) - new Date(r.start_time)) / 60000 : null);
  const asHHMM = (m) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`);

  function summarise(data, keyFn, label) {
    const g = new Map();
    data.forEach((r) => { const k = keyFn(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); });
    const rowsOut = [[label, "Trucks", "Total Cases", "Completed", "Running", "Pending", "Avg Time (HH:MM)", "Avg Manpower"]];
    [...g.keys()].sort().forEach((k) => {
      const list = g.get(k), d = list.map(mins).filter((x) => x != null), mp = list.map((r) => r.manpower).filter((x) => x != null);
      rowsOut.push([k, list.length, list.reduce((s, r) => s + (Number(r.cases) || 0), 0),
        list.filter((r) => r.status === "completed").length, list.filter((r) => r.status === "running").length,
        list.filter((r) => r.status === "pending").length,
        d.length ? asHHMM(d.reduce((a, b) => a + b, 0) / d.length) : "",
        mp.length ? Math.round((mp.reduce((a, b) => a + b, 0) / mp.length) * 10) / 10 : ""]);
    });
    return rowsOut;
  }

  function loadXLSX() {
    if (window.XLSX) return Promise.resolve();
    const srcs = ["https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
                  "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"];
    const tryLoad = (i) => new Promise((res, rej) => {
      if (i >= srcs.length) return rej(new Error("Could not load Excel library – use Export CSV"));
      const sc = document.createElement("script");
      sc.src = srcs[i]; sc.onload = res; sc.onerror = () => tryLoad(i + 1).then(res, rej);
      document.head.appendChild(sc);
    });
    return tryLoad(0);
  }

  async function downloadExcel(data, fileName) {
    await loadXLSX();
    const wb = XLSX.utils.book_new();
    const add = (aoa, name, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = widths.map((w) => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add([HEAD, ...data.map(toRow)], "All Records", [11, 10, 13, 14, 6, 18, 8, 7, 7, 10, 9, 11, 22, 20, 18]);
    add(summarise(data, (r) => r.op_date, "Date"), "Daily Summary", [12, 8, 11, 10, 8, 8, 14, 12]);
    add(summarise(data, (r) => (r.depot || "").toUpperCase(), "Depot"), "Depot Summary", [16, 8, 11, 10, 8, 8, 14, 12]);
    add(summarise(data, (r) => r.contractor_name || "(not entered)", "Contractor"), "Contractor Summary", [20, 8, 11, 10, 8, 8, 14, 12]);
    XLSX.writeFile(wb, fileName);
  }

  async function withBusy(btn, fn) {
    const label = btn.innerHTML; btn.disabled = true; btn.innerHTML = "⏳ Preparing…";
    try { await fn(); } catch (e) { toast("Download failed: " + e.message, true); }
    finally { btn.disabled = false; btn.innerHTML = label; }
  }

  $("exportBtn").onclick = () => withBusy($("exportBtn"), async () => {
    const from = $("exFrom").value, to = $("exTo").value;
    if (!from || !to) return toast("Pick a date range", true);
    const data = await fetchAll(from, to);
    const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [HEAD.map(csvCell).join(",")].concat(data.map((r) => toRow(r).map(csvCell).join(",")));
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `dadri-truck-ops_${from}_to_${to}.csv`; a.click();
    toast(`Exported ${data.length} records`);
  });

  $("exportXlsBtn").onclick = () => withBusy($("exportXlsBtn"), async () => {
    const from = $("exFrom").value, to = $("exTo").value;
    if (!from || !to) return toast("Pick a date range", true);
    const data = await fetchAll(from, to);
    await downloadExcel(data, `dadri-truck-ops_${from}_to_${to}.xlsx`);
    toast(`Exported ${data.length} records`);
  });

  // Complete backup: every record ever saved, as Excel + raw JSON
  $("backupBtn").onclick = () => withBusy($("backupBtn"), async () => {
    const data = await fetchAll();
    const stamp = todayIST();
    await downloadExcel(data, `dadri-FULL-BACKUP_${stamp}.xlsx`);
    const json = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), table: C.TABLE, count: data.length, records: data }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(json); a.download = `dadri-FULL-BACKUP_${stamp}.json`;
    setTimeout(() => a.click(), 600);
    toast(`Backup ready: ${data.length} records`);
  });

  // Keep admin list in sync if another admin makes changes
  subscribe(() => { load(); loadDocks(); });
  setInterval(() => { if ($("appView").style.display !== "none") { load(); loadDocks(); } }, C.REALTIME === false ? 8000 : 30000);
  watchVersion();
  setInterval(() => { if (rows.some((r) => r.status === "running")) render(); }, 30000);

  // ---------- BOOT ----------
  auth.getSession().then(({ data }) => (data.session ? showApp(data.session) : showLogin()));
})();
