const admin = requireRole("admin");
if (!admin) throw new Error("Admin login required");
let seen = getBookings().length;

const statCard = (label, value) => '<div class="card"><span class="small">' + esc(label) + "</span><h2>" + esc(value) + "</h2></div>";
const shortRow = b => '<p class="mini"><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span> " + clock(b.start) +
  (b.date === today() ? "" : " · " + esc(b.date)) + " · <b>" + esc(b.service) + "</b> · " + esc(b.name) + "</p>";

function drawDashboard(all) {
  const count = f => all.filter(f).length, pending = all.filter(b => b.status === "Pending");
  $("stats").innerHTML = [["Today", count(b => b.date === today() && b.status !== "Declined")],
    ["Upcoming confirmed", count(b => b.date >= today() && b.status === "Confirmed")],
    ["Waiting for you", pending.length],
    ["Refunds due", count(b => b.refund === "Refund due")]].map(s => statCard(s[0], s[1])).join("");
  const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;
  $("dashPending").innerHTML = pending.length ? pending.sort(byTime).slice(0, 6).map(shortRow).join("") +
    '<p><button type="button" class="btn light" data-go="bookings" data-status="Pending">Review pending bookings</button></p>'
    : '<p class="small">Nothing waiting.</p>';
  const todays = all.filter(b => b.date === today() && b.status !== "Declined").sort(byTime);
  $("dashToday").innerHTML = todays.length ? todays.map(shortRow).join("") : '<p class="small">No appointments today.</p>';
  $("pendingCount").textContent = pending.length;
  $("pendingCount").classList.toggle("hide", !pending.length);
}

function draw() {
  const all = getBookings();
  drawDashboard(all);
  drawReport();

  const list = all.filter(b => (!$("fStatus").value || b.status === $("fStatus").value) && (!$("fDate").value || b.date === $("fDate").value))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  $("list").innerHTML = list.length ? list.map(b => {
    const text = "Zaraqish: your booking " + b.ref + " (" + b.service + ", " + b.date + " " + clock(b.start) + ") is " + b.status.toLowerCase() +
      "." + (b.reason ? " Reason: " + b.reason : "");
    return '<div class="box"><p><span class="badge ' + b.status + '">' + b.status + "</span> <b>" + esc(b.ref) + "</b></p>" +
      "<p><b>" + esc(b.service) + "</b><br>" + esc(b.date) + ", " + clock(b.start) + " (" + b.minutes + " min)</p>" +
      "<p>" + esc(b.name) + " · " + esc(b.phone) + (b.email ? " · " + esc(b.email) : "") +
      '<br><span class="small">' + (b.user ? "Account: " + esc(b.user) + (USERS.length && !userByEmail(b.user) ? " (deleted)" : "") : "Made before accounts were added") + "</span></p>" +
      (b.notes ? "<p>Notes: " + esc(b.notes) + "</p>" : "") +
      "<p>Price " + money(b.price) + " · Deposit " + money(b.deposit) + "</p>" +
      (b.reason ? "<p>Reason: " + esc(b.reason) + "</p>" : "") + (b.refund ? "<p><b>" + b.refund + "</b></p>" : "") +
      '<details><summary>View receipt</summary><img class="receipt" src="' + esc(b.receipt) + '" alt="Deposit receipt"></details>' +
      '<div class="row">' +
      (b.status === "Pending" ? '<button class="btn" data-act="confirm" data-ref="' + b.ref + '">Confirm</button>' +
        '<button class="btn danger" data-act="decline" data-ref="' + b.ref + '">Decline</button>' : "") +
      (b.refund === "Refund due" ? '<button class="btn light" data-act="refunded" data-ref="' + b.ref + '">Mark refunded</button>' : "") +
      (b.status !== "Pending" ? '<a class="btn light" target="_blank" rel="noopener" href="https://wa.me/6' + b.phone + "?text=" + encodeURIComponent(text) + '">WhatsApp customer</a>' : "") +
      '<button class="btn danger" data-act="delete" data-ref="' + b.ref + '">Delete</button>' +
      '</div><div class="hide" id="d-' + b.ref + '"><label>Reason for declining<input id="r-' + b.ref + '" maxlength="150"></label>' +
      '<label><input type="checkbox" id="m-' + b.ref + '" checked>Deposit was received, so a refund is due</label>' +
      '<button class="btn danger" data-act="doDecline" data-ref="' + b.ref + '">Confirm decline</button><p class="error" id="e-' + b.ref + '"></p></div></div>';
  }).join("") : "<p>No bookings to show. Make one from the Book page.</p>";
}

$("list").onclick = e => {
  const act = e.target.dataset.act, ref = e.target.dataset.ref;
  if (!act) return;
  if (act === "decline") { $("d-" + ref).classList.remove("hide"); $("r-" + ref).focus(); toast("Enter a reason to decline " + ref + ".", "info"); return; }
  const all = getBookings(), b = all.find(x => x.ref === ref);
  if (!b) { toast("That booking no longer exists.", "error"); draw(); return; }
  if (act === "delete") {
    const warn = b.refund === "Refund due" ? " A refund is still due on it." : "";
    if (!confirm("Delete booking " + ref + "?" + warn + " This cannot be undone.")) { toast("Delete cancelled.", "info"); return; }
    if (!save("zq_bookings", all.filter(x => x.ref !== ref))) { toast("This browser could not save the change.", "error"); return; }
    seen = all.length - 1; draw(); drawUsers(); toast("Booking " + ref + " deleted."); return;
  }
  let done = "";
  if (act === "confirm") { b.status = "Confirmed"; done = "Booking " + ref + " confirmed for " + b.name + "."; }
  if (act === "refunded") { b.refund = "Refunded"; done = "Deposit for " + ref + " marked as refunded."; }
  if (act === "doDecline") {
    const reason = $("r-" + ref).value.trim();
    if (!reason) { $("e-" + ref).textContent = "Give a short reason."; toast("Give a short reason for declining.", "error"); return; }
    b.status = "Declined"; b.reason = reason; b.refund = $("m-" + ref).checked ? "Refund due" : "";
    done = "Booking " + ref + " declined." + (b.refund ? " A refund is due." : "");
  }
  if (!done) return;
  if (!save("zq_bookings", all)) { toast("This browser could not save the change.", "error"); return; }
  $("alert").classList.add("hide"); draw(); toast(done);
  if ((act === "confirm" || act === "doDecline") && b.email) {
    api("notify_booking.php", {
      event: act === "confirm" ? "confirmed" : "declined",
      email: b.email, name: b.name, ref: b.ref, service: b.service,
      date: b.date, time: clock(b.start), reason: b.reason || ""
    });
  }
};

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

function saveCatalog(data, message) {
  const ok = save("zq_catalog", data);
  $("svcMsg").textContent = ok ? "" : "This browser could not save the change.";
  toast(ok ? message || "Saved." : "This browser could not save the change.", ok ? "success" : "error");
  drawServices();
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
$("cancel").onclick = () => { closeForm(); toast("Changes cancelled.", "info"); };

$("svcForm").onsubmit = e => {
  e.preventDefault();
  const name = $("sName").value.trim(), normal = Number($("sNormal").value), minutes = Number($("sMinutes").value);
  const promo = $("sPromo").value === "" ? null : Number($("sPromo").value), promoOn = $("sPromoOn").checked;
  const fail = m => { $("formError").textContent = m; toast(m, "error"); };
  if (!name) return fail("Enter a service name.");
  if (!(normal > 0)) return fail("Enter a normal price.");
  if (promo !== null && !(promo > 0 && promo < normal)) return fail("Promotion price must be above 0 and below the normal price.");
  if (promoOn && promo === null) return fail("Enter a promotion price, or turn the promotion off.");
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 240) return fail("Duration must be 15 to 240 minutes.");
  const data = getCatalog();
  const item = { id: editing || "s" + Date.now(), group: $("sGroup").value, name, normal, promo, promoOn,
    available: $("sAvailable").checked, enquire: $("sEnquire").checked, minutes };
  const i = data.services.findIndex(s => s.id === item.id);
  if (i < 0) data.services.push(item); else data.services[i] = item;
  closeForm(); saveCatalog(data, (i < 0 ? "Service added: " : "Service updated: ") + name + ".");
};

$("groupForm").onsubmit = e => {
  e.preventDefault();
  const name = $("groupName").value.trim(), data = getCatalog();
  if (!name) { $("svcMsg").textContent = "Enter a group name."; toast("Enter a group name.", "error"); return; }
  data.groups.push({ id: "g" + Date.now(), name }); $("groupName").value = ""; saveCatalog(data, "Group added: " + name + ".");
};

$("groups").onchange = e => {
  const data = getCatalog(), s = data.services.find(x => x.id === e.target.dataset.id);
  if (!s) return;
  s[e.target.dataset.toggle] = e.target.checked; closeForm();
  saveCatalog(data, e.target.dataset.toggle === "promoOn" ? "Promotion " + (s.promoOn ? "on" : "off") + " for " + s.name + "."
    : s.name + " is now " + (s.available ? "available" : "not available") + " for booking.");
};

$("groups").onclick = e => {
  const action = e.target.dataset.do, id = e.target.dataset.id;
  if (!action) return;
  const data = getCatalog(), s = data.services.find(x => x.id === id), g = data.groups.find(x => x.id === id);
  if (action === "add") { openForm(null, id); toast("Add a new service to " + g.name + ".", "info"); return; }
  if (action === "edit") { openForm(s); toast("Editing " + s.name + ".", "info"); return; }
  let message = "";
  if (action === "del") {
    if (!confirm('Delete "' + s.name + '"?')) { toast("Delete cancelled.", "info"); return; }
    data.services = data.services.filter(x => x.id !== id);
    message = "Service deleted: " + s.name + ".";
  }
  if (action === "rename") {
    const name = (prompt("New group name", g.name) || "").trim();
    if (!name) { toast("Rename cancelled.", "info"); return; }
    message = "Group renamed: " + g.name + " to " + name.slice(0, 50) + ".";
    g.name = name.slice(0, 50);
  }
  if (action === "delGroup") {
    const n = data.services.filter(x => x.group === id).length;
    if (!confirm('Delete group "' + g.name + '"' + (n ? " and its " + n + " service(s)" : "") + "?")) { toast("Delete cancelled.", "info"); return; }
    data.groups = data.groups.filter(x => x.id !== id);
    data.services = data.services.filter(x => x.group !== id);
    message = "Group deleted: " + g.name + (n ? " and " + n + " service(s)." : ".");
  }
  closeForm(); saveCatalog(data, message);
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
const shownCount = () => $("list").querySelectorAll(":scope > .box").length;
$("fStatus").onchange = $("fDate").onchange = () => { draw(); toast("Showing " + shownCount() + " booking(s).", "info"); };
$("clear").onclick = () => { $("fStatus").value = ""; $("fDate").value = ""; draw(); toast("Filter cleared. Showing all " + shownCount() + " booking(s).", "info"); };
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
  const me = currentUser(), all = getBookings();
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
  toast("Editing user " + u.email + ".", "info");
}

// Edit and Delete buttons in the table
$("usersTable").onclick = async e => {
  const b = e.target.closest("[data-user]");
  if (!b) return;
  const u = userById(Number(b.dataset.id)), me = currentUser();
  if (!u) { await loadUsers(); toast("That user no longer exists.", "error"); return; }
  if (b.dataset.user === "edit") return openUserForm(u);
  if (me && u.email === me.email) return;
  const n = getBookings().filter(x => x.user === u.email).length;
  if (!confirm('Delete user "' + u.email + '" (' + u.name + ")?" + (n ? " Their " + n + " booking(s) stay in the system." : "") + " This cannot be undone.")) { toast("Delete cancelled.", "info"); return; }
  const r = await api("admin_users.php", { action: "delete", id: u.id });
  if (editingUser === u.id) closeUserForm();
  const msg = r.ok ? 'User "' + u.email + '" deleted.' : r.error;
  $("usersMsg").textContent = msg; $("usersMsg").classList.toggle("ok", r.ok);
  toast(msg, r.ok ? "success" : "error");
  await loadUsers();
};

$("userCancel").onclick = () => { closeUserForm(); toast("Changes cancelled.", "info"); };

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
const sum = (list, f) => round2(list.reduce((t, b) => t + f(b), 0));
let reportRows = [];

function filteredReport() {
  const q = $("rq").value.trim().toLowerCase(), qDigits = digits(q);
  const from = $("rFrom").value, to = $("rTo").value, status = $("rStatus").value;
  if (from && to && from > to) return { error: "The From date must be on or before the To date." };
  const rows = getBookings().filter(b =>
    (!status || b.status === status) && (!from || b.date >= from) && (!to || b.date <= to) &&
    (!q || [b.ref, b.name, b.phone, b.service].some(v => String(v || "").toLowerCase().includes(q)) ||
      (qDigits.length >= 3 && String(b.phone || "").includes(qDigits))))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  return { rows, q: $("rq").value.trim(), from, to, status };
}

function mostBooked(rows) {
  const counts = {};
  rows.filter(b => b.status !== "Declined").forEach(b => { counts[b.service] = (counts[b.service] || 0) + 1; });
  const top = Math.max(0, ...Object.values(counts));
  if (!top) return "None";
  return Object.keys(counts).filter(k => counts[k] === top).join(", ") + " (" + top + ")";
}

function drawReport() {
  const r = filteredReport();
  $("rError").textContent = r.error || "";
  $("rPrint").disabled = $("rCsv").disabled = !!r.error;
  if (r.error) { reportRows = []; $("rSummary").innerHTML = ""; $("rTable").innerHTML = ""; $("rDesc").textContent = ""; return; }
  const rows = reportRows = r.rows;
  const confirmed = rows.filter(b => b.status === "Confirmed"), refundsDue = rows.filter(b => b.refund === "Refund due");
  // A deposit counts as received unless the booking was declined with no deposit paid.
  const paid = rows.filter(b => b.status !== "Declined" || b.refund);
  $("rDesc").textContent = "Appointment dates: " + (r.from || "any") + " to " + (r.to || "any") + " · Status: " + (r.status || "all") +
    " · Search: " + (r.q ? "“" + r.q + "”" : "none") + " · Generated " + new Date().toLocaleString();
  $("rSummary").innerHTML = [
    ["Total bookings", rows.length], ["Confirmed", confirmed.length],
    ["Pending", rows.filter(b => b.status === "Pending").length], ["Declined", rows.filter(b => b.status === "Declined").length],
    ["Confirmed booking value", money(sum(confirmed, b => b.price))], ["Deposits received", money(sum(paid, b => b.deposit))],
    ["Balance to collect", money(sum(confirmed, b => b.price - b.deposit))],
    ["Refunds due", refundsDue.length + " · " + money(sum(refundsDue, b => b.deposit))],
    ["Most booked service", mostBooked(rows)]].map(s => statCard(s[0], s[1])).join("");
  $("rTable").innerHTML = "<thead><tr><th>Reference</th><th>Date</th><th>Time</th><th>Customer</th><th>Phone</th><th>Service</th>" +
    '<th class="num">Price</th><th class="num">Deposit</th><th>Status</th><th>Refund</th></tr></thead><tbody>' +
    (rows.length ? rows.map(b => "<tr><td>" + esc(b.ref) + "</td><td>" + esc(b.date) + "</td><td>" + clock(b.start) + "</td><td>" + esc(b.name) +
      "</td><td>" + esc(b.phone) + "</td><td>" + esc(b.service) + '</td><td class="num">' + money(b.price) + '</td><td class="num">' + money(b.deposit) +
      '</td><td><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span></td><td>" + esc(b.refund) + "</td></tr>").join("")
      : '<tr><td colspan="10">No bookings match these filters.</td></tr>') + "</tbody>";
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
  const head = ["Reference", "Account", "Customer", "Phone", "Email", "Service", "Date", "Time", "Minutes", "Price (RM)", "Deposit (RM)",
    "Balance (RM)", "Status", "Decline reason", "Refund", "Booked at"];
  // Notes and receipts are left out on purpose.
  const lines = [head].concat(r.rows.map(b => [b.ref, b.user || "", b.name, b.phone, b.email, b.service, b.date, clock(b.start), b.minutes,
    b.price.toFixed(2), b.deposit.toFixed(2), round2(b.price - b.deposit).toFixed(2), b.status, b.reason, b.refund, b.created]))
    .map(row => row.map(csvCell).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "zaraqish-report-" + today() + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("CSV downloaded: " + r.rows.length + " booking(s) in " + a.download + ".");
}
// Filters: pop up the date error once, and confirm date/status changes (not every keystroke of the search).
function reportChanged(e) {
  const hadError = !!$("rError").textContent;
  drawReport();
  if ($("rError").textContent) { if (!hadError) toast($("rError").textContent, "error"); return; }
  if (e.type === "change") toast("Report updated: " + reportRows.length + " booking(s).", "info");
}
["rFrom", "rTo", "rStatus"].forEach(id => { $(id).onchange = reportChanged; });
$("rq").oninput = drawReport;
$("rq").onchange = reportChanged;
$("rClear").onclick = () => { ["rq", "rFrom", "rTo", "rStatus"].forEach(id => { $(id).value = ""; }); drawReport(); toast("Report filters cleared.", "info"); };
$("rPrint").onclick = () => {
  drawReport();
  if ($("rPrint").disabled) { toast($("rError").textContent, "error"); return; }
  toast("Opening print. Choose Save as PDF to keep a copy.", "info");
  setTimeout(() => window.print(), 300);
};
$("rCsv").onclick = downloadCsv;

// Alert while the page is open: fires when another tab of this browser adds a booking.
window.addEventListener("storage", e => {
  if (e.key === "zq_catalog") { drawServices(); return; }
  if (e.key !== "zq_bookings") return;
  const n = getBookings().length;
  if (n > seen) { $("alert").textContent = "New booking received. Check the Pending list."; $("alert").classList.remove("hide"); toast("New booking received.", "info"); }
  seen = n; draw();
});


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
    const all = getBookings();
    const pending   = all.filter(b => b.status === "Pending").length;
    const confirmed = all.filter(b => b.status === "Confirmed").length;
    const declined  = all.filter(b => b.status === "Declined").length;
    const customers = dbStatsCache && dbStatsCache.users ? (dbStatsCache.users.customer || 0) : 0;
    if ($("bookingChartNote")) {
      $("bookingChartNote").textContent = "Registered customers in MySQL: " + customers + " · Total bookings: " + all.length;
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

showName();
draw(); drawServices(); loadUsers();
showView(location.hash.slice(1));
