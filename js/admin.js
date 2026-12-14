const admin = requireRole("admin");
if (!admin) throw new Error("Admin login required");
let seen = new Set(); // order references already shown, to spot new ones

const statCard = (label, value) => '<div class="card"><span class="small">' + esc(label) + "</span><h2>" + esc(value) + "</h2></div>";
// One treatment (a line of an order) in the dashboard lists.
const shortRow = b => '<p class="mini"><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span> " + clock(b.start) +
  (b.date === today() ? "" : " · " + esc(b.date)) + " · <b>" + esc(b.service) + "</b>" + (b.qty > 1 ? " × " + b.qty : "") + " · " + esc(b.name) + "</p>";
const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;

function drawDashboard(orders) {
  const lines = orderLines(orders), pending = orders.filter(o => o.status === "Pending");
  const people = list => list.reduce((n, l) => n + l.qty, 0);
  const todays = lines.filter(l => l.date === today() && l.status !== "Declined").sort(byTime);
  $("stats").innerHTML = [["Customers today", people(todays)],
    ["Upcoming confirmed", people(lines.filter(l => l.date >= today() && l.status === "Confirmed"))],
    ["Orders waiting for you", pending.length],
    ["Refunds due", orders.filter(o => o.refund === "Refund due").length]].map(s => statCard(s[0], s[1])).join("");
  const pendingLines = orderLines(pending).sort(byTime);
  $("dashPending").innerHTML = pendingLines.length ? pendingLines.slice(0, 6).map(shortRow).join("") +
    '<p><button type="button" class="btn light" data-go="bookings" data-status="Pending">Review pending bookings</button></p>'
    : '<p class="small">Nothing waiting.</p>';
  $("dashToday").innerHTML = todays.length ? todays.map(shortRow).join("") : '<p class="small">No appointments today.</p>';
  $("pendingCount").textContent = pending.length;
  $("pendingCount").classList.toggle("hide", !pending.length);
}

// The earliest appointment in an order (orders are listed by their first appointment).
const firstLine = o => o.items.slice().sort(byTime)[0] || { date: "", start: 0 };

function draw() {
  const all = getOrders();
  drawDashboard(all);
  drawReport();

  const st = $("fStatus").value, day = $("fDate").value;
  const list = all.filter(o => (!st || o.status === st) && (!day || o.items.some(l => l.date === day)))
    .sort((a, b) => byTime(firstLine(a), firstLine(b)));
  $("list").innerHTML = list.length ? list.map(o => {
    const ref = esc(o.ref);
    return '<div class="box"><p><span class="badge ' + esc(o.status) + '">' + esc(o.status) + "</span> <b>" + ref + "</b> " +
      '<span class="small">· ordered ' + esc(o.created) + "</span></p>" +
      lineList(o.items) +
      "<p>" + esc(o.name) + " · " + esc(o.phone) + (o.email ? " · " + esc(o.email) : "") + "</p>" +
      (o.notes ? "<p>Notes: " + esc(o.notes) + "</p>" : "") +
      "<p>Total " + money(o.total) + " · Deposit " + money(o.deposit) + " · Balance " + money(o.balance) + "<br>" +
      "Payment: " + esc(o.methodText) + " · <b>" + esc(o.payStatus) + "</b></p>" +
      (o.reason ? "<p>Reason: " + esc(o.reason) + "</p>" : "") + (o.refund ? "<p><b>" + esc(o.refund) + "</b></p>" : "") +
      (o.hasProof ? '<details><summary>View payment proof</summary><img class="receipt" loading="lazy" src="php/payment_proof.php?ref=' + encodeURIComponent(o.ref) +
        '" alt="DuitNow payment proof for ' + ref + '"></details>' : "") +
      '<div class="row">' +
      (o.status === "Pending" ? '<button class="btn" data-act="confirm" data-ref="' + ref + '">Confirm</button>' +
        '<button class="btn danger" data-act="decline" data-ref="' + ref + '">Decline</button>' : "") +
      (o.refund === "Refund due" ? '<button class="btn light" data-act="refunded" data-ref="' + ref + '">Mark refunded</button>' : "") +
      '<a class="btn light" href="receipt.html?ref=' + encodeURIComponent(o.ref) + '">Receipt</a>' +
      '<button class="btn danger" data-act="delete" data-ref="' + ref + '">Delete</button>' +
      '</div><div class="hide" id="d-' + ref + '"><label>Reason for declining<input id="r-' + ref + '" maxlength="150"></label>' +
      '<label><input type="checkbox" id="m-' + ref + '"' + (o.payStatus === "Paid" || o.method === "duitnow" ? " checked" : "") + '>Deposit was received, so a refund is due</label>' +
      '<button class="btn danger" data-act="doDecline" data-ref="' + ref + '">Confirm decline</button><p class="error" id="e-' + ref + '"></p></div></div>';
  }).join("") : "<p>No bookings to show. Customers book from the Book page.</p>";
}

// Confirm / Decline / Mark refunded / Delete a whole order: the server saves the change
// (php/admin_bookings.php) and emails the customer about confirm and decline.
$("list").onclick = async e => {
  const act = e.target.dataset.act, ref = e.target.dataset.ref;
  if (!act) return;
  if (act === "decline") { $("d-" + ref).classList.remove("hide"); $("r-" + ref).focus(); return; }
  const o = getOrders().find(x => x.ref === ref);
  if (!o) { toast("That booking no longer exists.", "error"); draw(); return; }
  let body = null, done = "";
  if (act === "delete") {
    const warn = o.refund === "Refund due" ? " A refund is still due on it." : "";
    if (!confirm("Delete booking " + ref + " and its " + o.items.length + " treatment(s)?" + warn + " This cannot be undone.")) return;
    body = { action: "delete", ref }; done = "Booking " + ref + " deleted.";
  }
  if (act === "confirm") { body = { action: "confirm", ref }; done = "Booking " + ref + " confirmed for " + o.name + ". The customer has been emailed."; }
  if (act === "refunded") { body = { action: "refunded", ref }; done = "Deposit for " + ref + " marked as refunded."; }
  if (act === "doDecline") {
    const reason = $("r-" + ref).value.trim();
    if (!reason) { $("e-" + ref).textContent = "Give a short reason."; toast("Give a short reason for declining.", "error"); return; }
    const refundDue = $("m-" + ref).checked;
    body = { action: "decline", ref, reason, refund_due: refundDue };
    done = "Booking " + ref + " declined." + (refundDue ? " A refund is due." : "") + " The customer has been emailed.";
  }
  if (!body) return;
  e.target.disabled = true;
  const r = await api("admin_bookings.php", body);
  e.target.disabled = false;
  if (!r.ok) {
    if (act === "doDecline") $("e-" + ref).textContent = r.error;
    toast(r.error, "error");
  } else {
    toast(done);
    $("alert").classList.add("hide");
  }
  await reloadBookings(); // show the latest from the database either way
};

// Get the orders from the database again and redraw everything that uses them.
async function reloadBookings() {
  if (!(await loadOrders(true))) return;
  getOrders().forEach(o => seen.add(o.ref));
  dbStatsCache = null; draw(); drawUsers();
}

let editing = null;

function drawServices() {
  const data = getCatalog();
  $("groups").innerHTML = data.groups.map(g => {
    const rows = data.services.filter(s => s.group === g.id).map(s => '<div class="svc"><div><b>' + esc(s.name) + "</b><br>" + priceHtml(s) +
      ' <span class="small">· ' + s.minutes + " min" + (s.enquire ? " · Enquire only" : "") + "</span></div><div class=\"row\">" +
      '<label class="inline"><input type="checkbox" data-toggle="promoOn" data-id="' + s.id + '"' + (s.promoOn ? " checked" : "") + (s.promo === null ? " disabled" : "") + ">Promo</label>" +
      '<label class="inline"><input type="checkbox" data-toggle="available" data-id="' + s.id + '"' + (s.available ? " checked" : "") + ">Available</label>" +
      '<button class="btn light" data-do="edit" data-id="' + s.id + '">Edit</button><button class="btn danger" data-do="del" data-id="' + s.id + '">Delete</button></div></div>').join("");
    return '<div class="box"><div class="row"><h3>' + esc(g.name) + "</h3>" +
      '<button class="btn" data-do="add" data-id="' + g.id + '">Add service</button><button class="btn light" data-do="rename" data-id="' + g.id + '">Rename</button>' +
      '<button class="btn danger" data-do="delGroup" data-id="' + g.id + '">Delete group</button></div>' + (rows || '<p class="small">No services yet.</p>') + "</div>";
  }).join("");
}

// Send one change to the server (php/admin_services.php). It replies with the fresh menu, which we redraw.
async function saveService(body) {
  const r = await api("admin_services.php", body);
  if (r.groups) CATALOG_DATA = { groups: r.groups, services: r.services };
  $("svcMsg").textContent = r.ok ? "" : r.error;
  $("svcMsg").classList.toggle("ok", r.ok);
  toast(r.ok ? r.message : r.error, r.ok ? "success" : "error");
  if (r.ok) dbStatsCache = null; // the dashboard chart shows the menu too
  else await loadCatalog();      // the menu may have changed: show what the database has now
  drawServices();
  return r.ok;
}

function openForm(s, groupId) {
  editing = s ? s.id : null;
  $("sGroup").innerHTML = getCatalog().groups.map(g => '<option value="' + g.id + '">' + esc(g.name) + "</option>").join("");
  $("svcTitle").textContent = s ? "Edit service" : "Add service";
  $("sGroup").value = s ? s.group : groupId;
  $("sName").value = s ? s.name : "";
  $("sNormal").value = s ? s.normal : "";
  $("sPromo").value = s && s.promo !== null ? s.promo : "";
  $("sMinutes").value = s ? s.minutes : 60;
  $("sPromoOn").checked = s ? s.promoOn : false;
  $("sAvailable").checked = s ? s.available : true;
  $("sEnquire").checked = s ? s.enquire : false;
  $("formError").textContent = "";
  $("svcForm").classList.remove("hide");
  $("svcForm").scrollIntoView();
}
const closeForm = () => { $("svcForm").classList.add("hide"); editing = null; };
$("cancel").onclick = closeForm;

$("svcForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("sName").value.trim(), normal = Number($("sNormal").value), minutes = Number($("sMinutes").value);
  const promo = $("sPromo").value === "" ? null : Number($("sPromo").value), promoOn = $("sPromoOn").checked;
  const fail = m => { $("formError").textContent = m; toast(m, "error"); };
  if (!name) return fail("Enter a service name.");
  if (!(normal > 0)) return fail("Enter a normal price.");
  if (promo !== null && !(promo > 0 && promo < normal)) return fail("Promotion price must be above 0 and below the normal price.");
  if (promoOn && promo === null) return fail("Enter a promotion price, or turn the promotion off.");
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 240) return fail("Duration must be 15 to 240 minutes.");
  const r = await api("admin_services.php", { action: "save_service", id: editing, group: $("sGroup").value, name, normal, promo, promoOn,
    available: $("sAvailable").checked, enquire: $("sEnquire").checked, minutes });
  if (!r.ok) return fail(r.error); // keep the form open so nothing typed is lost
  CATALOG_DATA = { groups: r.groups, services: r.services }; dbStatsCache = null;
  closeForm(); drawServices(); $("svcMsg").textContent = ""; toast(r.message);
};

$("groupForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("groupName").value.trim();
  if (!name) { $("svcMsg").textContent = "Enter a group name."; toast("Enter a group name.", "error"); return; }
  if (await saveService({ action: "add_group", name })) $("groupName").value = "";
};

$("groups").onchange = e => {
  if (!e.target.dataset.toggle) return;
  closeForm();
  saveService({ action: "toggle", id: e.target.dataset.id, field: e.target.dataset.toggle, value: e.target.checked });
};

$("groups").onclick = e => {
  const action = e.target.dataset.do, id = e.target.dataset.id;
  if (!action) return;
  const data = getCatalog(), s = data.services.find(x => x.id === id), g = data.groups.find(x => x.id === id);
  if (action === "add") { openForm(null, id); return; }
  if (action === "edit") { openForm(s); return; }
  closeForm();
  if (action === "del") {
    if (!confirm('Delete "' + s.name + '"?')) return;
    saveService({ action: "delete_service", id });
  }
  if (action === "rename") {
    const name = (prompt("New group name", g.name) || "").trim();
    if (!name) return;
    saveService({ action: "rename_group", id, name: name.slice(0, 50) });
  }
  if (action === "delGroup") {
    const n = data.services.filter(x => x.group === id).length;
    if (!confirm('Delete group "' + g.name + '"' + (n ? " and its " + n + " service(s)" : "") + "?")) return;
    saveService({ action: "delete_group", id });
  }
};

// ---- Sidebar sections ----
const VIEWS = ["dashboard", "users", "bookings", "services", "reports"];
function showView(v) {
  if (!VIEWS.includes(v)) v = "dashboard";
  document.querySelectorAll("#views .side").forEach(t => {
    const on = t.dataset.view === v;
    t.classList.toggle("active", on);
    if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  VIEWS.forEach(x => $(x + "View").classList.toggle("hide", x !== v));
  if (location.hash.slice(1) !== v) history.replaceState(null, "", "#" + v);
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => showView(location.hash.slice(1)));
$("views").onclick = e => { const b = e.target.closest("[data-view]"); if (b) showView(b.dataset.view); };
$("dashPending").onclick = e => {
  const b = e.target.closest("[data-go]");
  if (!b) return;
  $("fStatus").value = b.dataset.status || ""; $("fDate").value = ""; draw(); showView(b.dataset.go);
};
$("fStatus").onchange = $("fDate").onchange = draw;
$("clear").onclick = () => { $("fStatus").value = ""; $("fDate").value = ""; draw(); };
const showName = () => { const u = currentUser(); $("signedIn").textContent = "Signed in as " + (u ? u.name : ""); };

// ---- Users (from MySQL, through php/admin_users.php) ----
let editingUser = null;   // id of the user being edited
let USERS = [];           // the user list last loaded from the server

const userById = id => USERS.find(u => u.id === id);
const userByEmail = email => USERS.find(u => u.email === email);

// Load the users from the database, then redraw the table and the bookings (they show account names)
async function loadUsers() {
  const r = await api("admin_users.php");
  if (!r.ok) {
    $("usersMsg").textContent = r.error; $("usersMsg").classList.remove("ok");
    toast(r.error, "error");
    return;
  }
  USERS = r.users;
  drawUsers(); draw();
}

function drawUsers() {
  const me = currentUser(), all = getOrders();
  $("usersTable").innerHTML = "<thead><tr><th>Email</th><th>Full name</th><th>Role</th><th>Phone</th>" +
    '<th class="num">Bookings</th><th>Actions</th></tr></thead><tbody>' + (USERS.length ? USERS.map(u => {
      const self = me && u.email === me.email;
      return "<tr><td><b>" + esc(u.email) + "</b>" + (self ? ' <span class="small">(you)</span>' : "") + "</td><td>" + esc(u.name) +
        '</td><td><span class="badge role-' + esc(u.role) + '">' + (u.role === "admin" ? "Admin" : "Customer") + "</span></td><td>" + esc(u.phone || "-") +
        '</td><td class="num">' + all.filter(b => b.user === u.email).length + '</td><td><div class="row tight">' +
        '<button type="button" class="btn light" data-user="edit" data-id="' + u.id + '">Edit</button>' +
        '<button type="button" class="btn danger" data-user="delete" data-id="' + u.id + '"' +
        (self ? ' disabled title="You cannot delete the account you are signed in with"' : "") + ">Delete</button></div></td></tr>";
    }).join("") : '<tr><td colspan="6">No users yet.</td></tr>') + "</tbody>";
}

function closeUserForm() { $("userForm").classList.add("hide"); editingUser = null; }
function openUserForm(u) {
  editingUser = u.id;
  $("userTitle").textContent = "Edit user: " + u.email;
  $("uUser").value = u.email; $("uName").value = u.name; $("uPhone").value = u.phone || "";
  $("uNotes").value = u.notes || ""; $("uPass").value = ""; $("uPass2").value = "";
  $("userError").textContent = ""; $("usersMsg").textContent = "";
  $("userForm").classList.remove("hide"); $("userForm").scrollIntoView({ block: "start" }); $("uName").focus();
}

// Edit and Delete buttons in the table
$("usersTable").onclick = async e => {
  const b = e.target.closest("[data-user]");
  if (!b) return;
  const u = userById(Number(b.dataset.id)), me = currentUser();
  if (!u) { await loadUsers(); toast("That user no longer exists.", "error"); return; }
  if (b.dataset.user === "edit") return openUserForm(u);
  if (me && u.email === me.email) return;
  const n = getOrders().filter(x => x.user === u.email).length;
  if (n) { toast(u.email + " has " + n + " booking(s), so the account cannot be deleted.", "error"); return; }
  if (!confirm('Delete user "' + u.email + '" (' + u.name + ")? This cannot be undone.")) return;
  const r = await api("admin_users.php", { action: "delete", id: u.id });
  if (editingUser === u.id) closeUserForm();
  const msg = r.ok ? 'User "' + u.email + '" deleted.' : r.error;
  $("usersMsg").textContent = msg; $("usersMsg").classList.toggle("ok", r.ok);
  toast(msg, r.ok ? "success" : "error");
  await loadUsers();
};

$("userCancel").onclick = closeUserForm;

// Save user: the server checks the rules and saves to MySQL
$("userForm").onsubmit = async e => {
  e.preventDefault();
  const fail = m => { $("userError").textContent = m; toast(m, "error"); };
  const pass = $("uPass").value, pass2 = $("uPass2").value;
  if ((pass || pass2) && pass !== pass2) return fail("New password and confirmation do not match.");
  const u = userById(editingUser);
  if (!u) { closeUserForm(); await loadUsers(); toast("That user no longer exists.", "error"); return; }
  const r = await api("admin_users.php", { action: "update", id: u.id,
    name: $("uName").value, phone: $("uPhone").value, notes: $("uNotes").value, password: pass });
  if (!r.ok) return fail(r.error);
  const msg = 'User "' + u.email + '" saved.' + (pass ? " The new password works from their next login." : "");
  $("usersMsg").textContent = msg; $("usersMsg").classList.add("ok");
  toast(msg);
  closeUserForm();
  const me = currentUser();
  if (me && u.email === me.email) await refreshMe();   // you edited yourself: update the sidebar name
  showName();
  await loadUsers();
};


// ---- Reports ----
// The report has one row per treatment (a line of an order), with its quantity and subtotal.
// Money per row: subtotal = price × people; deposit share = 40% of the subtotal.
const sum = (list, f) => round2(list.reduce((t, b) => t + f(b), 0));
const lineDeposit = l => depositOf(l.subtotal);
let reportRows = [];

// ---- Report period: Daily, Weekly (Monday to Sunday), Monthly or Custom ----
// Daily/Weekly/Monthly fill in the From and To dates for you; the arrows move one period back or forward.
// Dates are appointment dates, in the computer's local time (Malaysia for the shop).
let period = "week", anchor = today();
const PERIOD_NAMES = { day: "Daily report", week: "Weekly report", month: "Monthly report", custom: "Booking report" };
const toDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); };
const mondayOf = s => addDays(s, -((toDate(s).getDay() + 6) % 7));
const fmtDate = (s, opts) => toDate(s).toLocaleDateString("en-MY", opts);
const FULL = { day: "numeric", month: "short", year: "numeric" };

function periodRange(p, a) {
  if (p === "day") return [a, a];
  if (p === "week") { const m = mondayOf(a); return [m, addDays(m, 6)]; }
  const d = toDate(a); // month
  return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
}
// "14–20 Dec 2026", or "28 Dec 2026 – 3 Jan 2027" when the range crosses a month
function rangeText(from, to) {
  if (from === to) return fmtDate(from, FULL);
  const f = toDate(from), t = toDate(to);
  if (f.getFullYear() === t.getFullYear() && f.getMonth() === t.getMonth()) return f.getDate() + "–" + fmtDate(to, FULL);
  return fmtDate(from, FULL) + " – " + fmtDate(to, FULL);
}
function periodLabel(from, to) {
  if (period === "day") return fmtDate(from, { weekday: "short", ...FULL });
  if (period === "week") return "Week of " + rangeText(from, to);
  if (period === "month") return fmtDate(from, { month: "long", year: "numeric" });
  if (from && to) return from > to ? "Check the dates" : rangeText(from, to);
  return from ? "From " + fmtDate(from, FULL) : to ? "Up to " + fmtDate(to, FULL) : "All dates";
}
function drawPeriodBar() {
  document.querySelectorAll("[data-period]").forEach(b => {
    const on = b.dataset.period === period;
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  });
  ["rPrev", "rNext", "rToday"].forEach(id => { $(id).disabled = period === "custom"; });
  $("rPeriodLabel").textContent = periodLabel($("rFrom").value, $("rTo").value);
}
function setPeriod(p) {
  period = p;
  if (p !== "custom") { const [f, t] = periodRange(p, anchor); $("rFrom").value = f; $("rTo").value = t; }
  drawReport();
}
function movePeriod(step) {
  if (period === "day") anchor = addDays(anchor, step);
  else if (period === "week") anchor = addDays(anchor, 7 * step);
  else { const d = toDate(anchor); anchor = ymd(new Date(d.getFullYear(), d.getMonth() + step, 1)); }
  setPeriod(period);
}

// Breakdown rows for the period: hours of the day, days of the week, weeks of the month.
// Custom: one row per day for up to 31 days, otherwise one row per month.
function breakdownBuckets(rows, from, to) {
  const out = [];
  if (period === "day") {
    for (let h = SETTINGS.open / 60; h < SETTINGS.close / 60; h++)
      out.push({ label: clock(h * 60) + " – " + clock(h * 60 + 60), test: b => Math.floor(b.start / 60) === h });
    return { head: "Time", out };
  }
  const days = (f, t) => { for (let d = f; d <= t; d = addDays(d, 1)) out.push({ label: fmtDate(d, { weekday: "short", day: "numeric", month: "short" }), test: b => b.date === d }); };
  if (period === "week") { days(from, to); return { head: "Day", out }; }
  if (period === "month") {
    for (let s = from, n = 1; s <= to; n++) {
      const end = addDays(mondayOf(s), 6) < to ? addDays(mondayOf(s), 6) : to, start = s;
      out.push({ label: "Week " + n + ": " + rangeText(start, end), test: b => b.date >= start && b.date <= end });
      s = addDays(end, 1);
    }
    return { head: "Week", out };
  }
  const dates = rows.map(b => b.date).sort();
  const f = from || dates[0], t = to || dates[dates.length - 1];
  if (!f || !t) return { head: "Month", out };
  if ((toDate(t) - toDate(f)) / 864e5 < 31) { days(f, t); return { head: "Day", out }; }
  for (let d = toDate(f); ymd(d).slice(0, 7) <= t.slice(0, 7); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const key = ymd(d).slice(0, 7);
    out.push({ label: d.toLocaleDateString("en-MY", { month: "long", year: "numeric" }), test: b => b.date.slice(0, 7) === key });
  }
  return { head: "Month", out };
}
// One line of the breakdown: orders, people, booked value (not declined) and deposits received
function breakdownCells(list) {
  const paid = list.filter(b => b.status !== "Declined" || b.refund);
  return [new Set(list.map(b => b.ref)).size, list.reduce((n, b) => n + b.qty, 0),
    money(sum(list.filter(b => b.status !== "Declined"), b => b.subtotal)), money(sum(paid, lineDeposit))];
}
function drawBreakdown(rows, from, to) {
  const { head, out } = breakdownBuckets(rows, from, to);
  const titles = { Time: "By hour", Day: "By day", Week: "By week", Month: "By month" };
  $("rBreakTitle").textContent = titles[head];
  const line = (label, list, cls) => '<tr class="' + cls + '"><td>' + esc(label) + "</td>" +
    breakdownCells(list).map(v => '<td class="num">' + esc(v) + "</td>").join("") + "</tr>";
  $("rBreak").innerHTML = "<thead><tr><th>" + head + '</th><th class="num">Orders</th><th class="num">People</th>' +
    '<th class="num">Booked value</th><th class="num">Deposits received</th></tr></thead><tbody>' +
    (out.length ? out.map(k => { const list = rows.filter(k.test); return line(k.label, list, list.length ? "" : "empty"); }).join("") +
      line("Total", rows, "total") : '<tr><td colspan="5">No bookings match these filters.</td></tr>') + "</tbody>";
}
const reportTitle = () => PERIOD_NAMES[period] + (period === "custom" && !$("rFrom").value && !$("rTo").value ? "" : ": " + $("rPeriodLabel").textContent);

function filteredReport() {
  const q = $("rq").value.trim().toLowerCase(), qDigits = digits(q);
  const from = $("rFrom").value, to = $("rTo").value, status = $("rStatus").value;
  if (from && to && from > to) return { error: "The From date must be on or before the To date." };
  const rows = orderLines(getOrders()).filter(b =>
    (!status || b.status === status) && (!from || b.date >= from) && (!to || b.date <= to) &&
    (!q || [b.ref, b.name, b.phone, b.service].some(v => String(v || "").toLowerCase().includes(q)) ||
      (qDigits.length >= 3 && String(b.phone || "").includes(qDigits))))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  return { rows, q: $("rq").value.trim(), from, to, status };
}

function mostBooked(rows) {
  const counts = {};
  rows.filter(b => b.status !== "Declined").forEach(b => { counts[b.service] = (counts[b.service] || 0) + b.qty; }); // counts people
  const top = Math.max(0, ...Object.values(counts));
  if (!top) return "None";
  return Object.keys(counts).filter(k => counts[k] === top).join(", ") + " (" + top + ")";
}

function drawReport() {
  const r = filteredReport();
  drawPeriodBar();
  $("rTitle").textContent = r.error ? "Booking report" : reportTitle();
  $("rError").textContent = r.error || "";
  $("rPrint").disabled = $("rCsv").disabled = !!r.error;
  if (r.error) { reportRows = []; ["rSummary", "rTable", "rBreak", "rBreakTitle", "rDesc"].forEach(id => { $(id).innerHTML = ""; }); return; }
  const rows = reportRows = r.rows;
  const confirmed = rows.filter(b => b.status === "Confirmed"), refundsDue = rows.filter(b => b.refund === "Refund due");
  // A deposit counts as received unless the booking was declined with no deposit paid.
  const paid = rows.filter(b => b.status !== "Declined" || b.refund);
  $("rDesc").textContent = "Appointment dates: " + (r.from || "any") + " to " + (r.to || "any") + " · Status: " + (r.status || "all") +
    " · Search: " + (r.q ? "“" + r.q + "”" : "none") + " · Generated " + new Date().toLocaleString();
  const orderCount = new Set(rows.map(b => b.ref)).size;
  $("rSummary").innerHTML = [
    ["Orders · treatments", orderCount + " · " + rows.length], ["Customers (people)", rows.reduce((n, b) => n + b.qty, 0)],
    ["Confirmed", confirmed.length], ["Pending", rows.filter(b => b.status === "Pending").length], ["Declined", rows.filter(b => b.status === "Declined").length],
    ["Confirmed booking value", money(sum(confirmed, b => b.subtotal))], ["Deposits received", money(sum(paid, lineDeposit))],
    ["Balance to collect", money(sum(confirmed, b => b.subtotal - lineDeposit(b)))],
    ["Refunds due", new Set(refundsDue.map(b => b.ref)).size + " · " + money(sum(refundsDue, lineDeposit))],
    ["Most booked service", mostBooked(rows)]].map(s => statCard(s[0], s[1])).join("");
  drawBreakdown(rows, r.from, r.to);
  $("rTable").innerHTML = "<thead><tr><th>Reference</th><th>Date</th><th>Time</th><th>Customer</th><th>Phone</th><th>Service</th>" +
    '<th class="num">Price</th><th class="num">Qty</th><th class="num">Subtotal</th><th>Payment</th><th>Status</th><th>Refund</th></tr></thead><tbody>' +
    (rows.length ? rows.map(b => "<tr><td>" + esc(b.ref) + "</td><td>" + esc(b.date) + "</td><td>" + clock(b.start) + "</td><td>" + esc(b.name) +
      "</td><td>" + esc(b.phone) + "</td><td>" + esc(b.service) + '</td><td class="num">' + money(b.price) + '</td><td class="num">' + b.qty +
      '</td><td class="num">' + money(b.subtotal) + "</td><td>" + esc(b.method === "card" ? "Card" : "DuitNow") + " · " + esc(b.payStatus) +
      '</td><td><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span></td><td>" + esc(b.refund) + "</td></tr>").join("")
      : '<tr><td colspan="12">No bookings match these filters.</td></tr>') + "</tbody>";
}

// Quote every cell, and stop spreadsheet apps running a cell as a formula.
function csvCell(v) {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function downloadCsv() {
  const r = filteredReport();
  if (r.error) { drawReport(); toast(r.error, "error"); return; }
  const head = ["Reference", "Account", "Customer", "Phone", "Email", "Service", "Date", "Time", "Minutes", "Price (RM)", "Quantity",
    "Subtotal (RM)", "Deposit share (RM)", "Balance (RM)", "Payment method", "Payment status", "Status", "Decline reason", "Refund", "Ordered at"];
  // Notes and payment proofs are left out on purpose.
  const lines = [head].concat(r.rows.map(b => [b.ref, b.user || "", b.name, b.phone, b.email, b.service, b.date, clock(b.start), b.minutes,
    b.price.toFixed(2), b.qty, b.subtotal.toFixed(2), lineDeposit(b).toFixed(2), round2(b.subtotal - lineDeposit(b)).toFixed(2),
    b.method === "card" ? "Demo card" : "DuitNow", b.payStatus, b.status, b.reason, b.refund, b.created]))
    .map(row => row.map(csvCell).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const span = r.from && r.to ? (r.from === r.to ? r.from : r.from + "_to_" + r.to) : r.from ? "from_" + r.from : r.to ? "to_" + r.to : "all-dates";
  a.download = "zaraqish-" + (period === "custom" ? "" : period === "day" ? "daily-" : period + "ly-") + "report-" + span + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("CSV downloaded: " + r.rows.length + " booking(s) in " + a.download + ".");
}
// Filters: pop up the date error once, and confirm date/status changes (not every keystroke of the search).
function reportChanged(e) {
  const hadError = !!$("rError").textContent;
  drawReport();
  if ($("rError").textContent) { if (!hadError) toast($("rError").textContent, "error"); return; }
}
["rFrom", "rTo"].forEach(id => { $(id).onchange = e => { period = "custom"; reportChanged(e); }; }); // typing a date = Custom
$("rStatus").onchange = reportChanged;
document.querySelector(".period-tabs").onclick = e => {
  const b = e.target.closest("[data-period]");
  if (!b) return;
  setPeriod(b.dataset.period);
  if (period === "custom") $("rFrom").focus(); // ready to type the dates
};
$("rPrev").onclick = () => movePeriod(-1);
$("rNext").onclick = () => movePeriod(1);
$("rToday").onclick = () => { anchor = today(); setPeriod(period); };
$("rq").oninput = drawReport;
$("rq").onchange = reportChanged;
$("rClear").onclick = () => {
  ["rq", "rStatus"].forEach(id => { $(id).value = ""; });
  anchor = today(); setPeriod("week");
};
$("rPrint").onclick = () => {
  drawReport();
  if ($("rPrint").disabled) { toast($("rError").textContent, "error"); return; }
  const pageTitle = document.title;
  document.title = "Zaraqish " + $("rTitle").textContent; // suggested PDF file name
  setTimeout(() => { window.print(); document.title = pageTitle; }, 300);
};
$("rCsv").onclick = downloadCsv;
[$("rFrom").value, $("rTo").value] = periodRange(period, anchor); // the report opens on this week

// Alert while the page is open: every 30 seconds, ask the database for bookings we have not seen yet.
async function checkNewBookings() {
  if (document.hidden || !(await loadOrders(true))) return;
  const fresh = getOrders().filter(b => !seen.has(b.ref));
  fresh.forEach(b => seen.add(b.ref));
  if (fresh.length) {
    $("alert").textContent = fresh.length + " new booking(s) received. Check the Pending list.";
    $("alert").classList.remove("hide"); toast("New booking received.", "info");
    dbStatsCache = null;
  }
  draw(); drawUsers();
}


// ---- Dashboard Charts (Chart.js + dynamic MySQL data from php/dashboard_stats.php) ----
let catalogChart = null;
let bookingChart = null;
let dbStatsCache = null;

async function loadDashboardCharts() {
  if (typeof Chart === "undefined") return;
  if (!dbStatsCache) {
    const r = await api("dashboard_stats.php");
    if (r.ok) dbStatsCache = r;
  }

  // 1. Bar chart: Services & Average Price by Category (from MySQL)
  const catCanvas = $("chartCatalog");
  if (catCanvas && dbStatsCache && Array.isArray(dbStatsCache.categories)) {
    const labels = dbStatsCache.categories.map(c => c.category);
    const counts = dbStatsCache.categories.map(c => c.service_count);
    const avgPrices = dbStatsCache.categories.map(c => c.avg_price);
    if (catalogChart) catalogChart.destroy();
    catalogChart = new Chart(catCanvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Active Treatments", data: counts, backgroundColor: "#0F2E1D", borderRadius: 6, yAxisID: "y" },
          { label: "Avg Price (RM)", data: avgPrices, backgroundColor: "#C9A24B", borderRadius: 6, yAxisID: "y1" }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } },
        scales: {
          y:  { beginAtZero: true, position: "left", title: { display: true, text: "Treatments" }, ticks: { precision: 0 } },
          y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Avg RM" } }
        }
      }
    });
  }

  // 2. Doughnut chart: Bookings Breakdown + Registered Customers in MySQL
  const bookCanvas = $("chartBookings");
  if (bookCanvas) {
    const all = getOrders(); // one per checkout
    const pending   = all.filter(b => b.status === "Pending").length;
    const confirmed = all.filter(b => b.status === "Confirmed").length;
    const declined  = all.filter(b => b.status === "Declined").length;
    const customers = dbStatsCache && dbStatsCache.users ? (dbStatsCache.users.customer || 0) : 0;
    if ($("bookingChartNote")) {
      $("bookingChartNote").textContent = "Registered customers in MySQL: " + customers + " · Total orders: " + all.length;
    }
    if (bookingChart) bookingChart.destroy();
    bookingChart = new Chart(bookCanvas, {
      type: "doughnut",
      data: {
        labels: ["Confirmed Bookings", "Pending Bookings", "Declined Bookings", "Registered Customers (DB)"],
        datasets: [{
          data: [confirmed, pending, declined, customers],
          backgroundColor: ["#1B4A30", "#C9A24B", "#A33A2B", "#0F2E1D"],
          borderWidth: 2,
          borderColor: "#FAF7EF"
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } }
      }
    });
  }
}

const origDrawDashboard = drawDashboard;
drawDashboard = function(all) {
  origDrawDashboard(all);
  loadDashboardCharts();
};

// Start: load bookings and the menu from the database, then draw every section.
showName();
showView(location.hash.slice(1));
(async () => {
  await Promise.all([loadOrders(true), loadCatalog()]);
  getOrders().forEach(b => seen.add(b.ref));
  draw(); drawServices(); loadUsers();
  setInterval(checkNewBookings, 30000);
})();
