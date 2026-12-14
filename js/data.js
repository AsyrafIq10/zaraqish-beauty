// Shared data and helpers. The menu and bookings live in MySQL; the pages load them through php/.
// Keep these numbers in step with php/lib/booking_rules.php (the server checks them again).
const SETTINGS = { open: 10 * 60, close: 19 * 60, step: 30, capacity: 2, maxPeople: 2, maxCartLines: 10, depositRate: 0.4, shopPhone: "60168822238" };

// Copies of the server data, kept in memory while the page is open.
let CATALOG_DATA = null;  // {groups, services} from php/services.php
let ORDERS = [];          // orders (each with its treatments) from php/bookings.php (customer) or php/admin_bookings.php (admin)
const BUSY = {};          // date -> [{start, minutes, qty}] places taken, from php/slots.php

// Load the treatment menu. Returns true when it worked; shows a pop-up when it did not.
async function loadCatalog() {
  const r = await api("services.php");
  if (!r.ok) { toast("The treatment menu could not be loaded. " + r.error, "error"); return false; }
  CATALOG_DATA = { groups: r.groups, services: r.services };
  return true;
}
// Load orders: your own as a customer, or all of them with admin = true.
async function loadOrders(admin) {
  const r = await api(admin ? "admin_bookings.php" : "bookings.php");
  if (!r.ok) { toast("Bookings could not be loaded. " + r.error, "error"); return false; }
  ORDERS = r.orders;
  return true;
}
// Load the times already taken on one date (used by slotFree).
async function loadBusy(date) {
  const r = await api("slots.php?date=" + encodeURIComponent(date));
  BUSY[date] = r.ok ? r.busy : [];
  return r.ok;
}
// Small browser-storage helpers (auth.js keeps a display copy of the signed-in user).
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
const getOrders = () => ORDERS;
// Every treatment of every order as one flat list; each line also carries its order's details
// (ref, customer, status...). Used by the admin dashboard and reports.
const orderLines = orders => orders.flatMap(o => o.items.map(l => Object.assign({}, o, l, { items: undefined })));
const getCatalog = () => CATALOG_DATA || { groups: [], services: [] };
const findService = id => getCatalog().services.find(s => s.id === id);
const onPromo = s => s.promoOn && s.promo !== null;
const priceOf = s => onPromo(s) ? s.promo : s.normal;
const depositOf = price => Math.round(price * SETTINGS.depositRate * 100) / 100;
const money = n => "RM" + (Number.isInteger(n) ? n : n.toFixed(2));
const $ = id => document.getElementById(id);
const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const clock = m => ((Math.floor(m / 60) + 11) % 12 + 1) + ":" + pad(m % 60) + (m < 720 ? "am" : "pm");
const digits = p => p.replace(/\D/g, "").replace(/^60/, "0");

// A time has room for qty people only if, at every moment of the treatment, the people already booked
// plus qty fit in `capacity`. "extra" adds places that are not in the database yet (other cart lines).
// Call loadBusy(date) first. The server checks again at checkout.
function slotFree(date, start, mins, qty, extra) {
  qty = qty || 1;
  const end = start + mins;
  if (end > SETTINGS.close) return false;
  const now = new Date();
  if (date < today() || (date === today() && start <= now.getHours() * 60 + now.getMinutes())) return false;
  const busy = (BUSY[date] || []).concat(extra || []).filter(b => b.start < end && b.start + b.minutes > start);
  const points = [start].concat(busy.map(b => b.start).filter(t => t > start));
  return points.every(t => busy.filter(b => b.start <= t && b.start + b.minutes > t).reduce((n, b) => n + (b.qty || 1), 0) + qty <= SETTINGS.capacity);
}

// ---- Cart ----
// Kept in this browser (localStorage "zq_cart") so visitors can fill it before they register.
// It holds only choices, never prices or personal details: [{key, service, date, start, qty}].
// Prices always come from the menu, and the server checks everything again at checkout.
function getCart() {
  const c = load("zq_cart", []);
  return Array.isArray(c) ? c.filter(l => l && typeof l.service === "string" && typeof l.date === "string" && Number.isInteger(l.start)) : [];
}
function saveCart(lines) {
  const ok = save("zq_cart", lines);
  drawCartBadge();
  return ok;
}
const cartCount = () => getCart().length;
// The cart lines on one date as busy places, leaving out the line being changed (skipKey).
function cartBusy(date, skipKey) {
  return getCart().filter(l => l.date === date && l.key !== skipKey).map(l => {
    const s = findService(l.service);
    return s ? { start: l.start, minutes: s.minutes, qty: l.qty } : null;
  }).filter(Boolean);
}
// The small number on the Cart link in the header.
function drawCartBadge() {
  const n = cartCount();
  document.querySelectorAll("[data-cart-count]").forEach(b => { b.textContent = n; b.classList.toggle("hide", !n); });
}
window.addEventListener("storage", e => { if (e.key === "zq_cart") drawCartBadge(); });
// ---- Pop-up notifications ----
// toast("Saved") shows a message now. toastNext() keeps one for the next page, for actions that change page.
const TOAST_ICONS = { success: "M9 16.2l-3.5-3.5L4 14.2l5 5 11-11-1.5-1.5z", error: "M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-2h2zm0-4h-2V7h2z",
  info: "M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2zm0-8h-2V7h2z" };
function toast(message, type) {
  type = TOAST_ICONS[type] ? type : "success";
  if (!document.body) { document.addEventListener("DOMContentLoaded", () => toast(message, type)); return; }
  let box = document.getElementById("toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "toasts"; box.className = "toasts no-print";
    document.body.appendChild(box);
    showPendingToast(); // a message carried over from the previous page goes first
  }
  // The same message again replaces the old one; at most 2 show at once (the oldest goes first).
  [...box.children].forEach(old => { if (old.dataset.msg === message) old.remove(); });
  while (box.children.length >= 2) box.firstChild.remove();
  const t = document.createElement("div");
  t.className = "toast " + type;
  t.dataset.msg = message;
  t.setAttribute("role", type === "error" ? "alert" : "status");
  t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + TOAST_ICONS[type] + '"/></svg><span>' + esc(message) +
    '</span><button type="button" aria-label="Dismiss notification">&times;</button>';
  const close = () => { t.classList.add("out"); setTimeout(() => t.remove(), 250); };
  t.querySelector("button").onclick = close;
  box.appendChild(t);
  setTimeout(close, type === "error" ? 6000 : 3500);
}
function toastNext(message, type) {
  try { sessionStorage.setItem("zq_toast", JSON.stringify({ message, type })); } catch (e) {}
}
function showPendingToast() {
  if (window.REDIRECTING) return; // leave the message for the page we are going to
  try {
    const t = JSON.parse(sessionStorage.getItem("zq_toast"));
    sessionStorage.removeItem("zq_toast");
    if (t && t.message) toast(t.message, t.type);
  } catch (e) {}
}
document.addEventListener("DOMContentLoaded", showPendingToast);

const round2 = n => Math.round(n * 100) / 100;
// The treatments of one order as a list: name, date, time, people and subtotal.
const lineList = items => '<ul class="lines">' + items.map(l => "<li><b>" + esc(l.service) + "</b><br>" + esc(l.date) + ", " + clock(l.start) +
  " (" + l.minutes + " min) · " + money(l.price) + " × " + l.qty + (l.qty > 1 ? " people" : " person") + " = <b>" + money(l.subtotal) + "</b></li>").join("") + "</ul>";
// One order as the customer sees it: status, treatments, payment, decline reason, refund and receipt link.
const orderCard = o => '<div class="box"><p><span class="badge ' + esc(o.status) + '">' + esc(o.status) + "</span> <b>" + esc(o.ref) + "</b></p>" +
  lineList(o.items) +
  "<p>Total " + money(o.total) + " · Deposit " + money(o.deposit) + " (" + esc(o.payStatus.toLowerCase()) + ") · Balance at shop " + money(o.balance) + "</p>" +
  (o.reason ? "<p>Reason: " + esc(o.reason) + "</p>" : "") + (o.refund ? "<p>Deposit: " + esc(o.refund) + "</p>" : "") +
  '<p><a class="btn light" href="receipt.html?ref=' + encodeURIComponent(o.ref) + '">View receipt</a></p></div>';
const priceHtml = s => (onPromo(s) ? '<span class="old">' + money(s.normal) + "</span>" : "") + '<span class="price">' + money(priceOf(s)) + "</span>";

function catalog(tabsId, gridId, cardHtml) {
  let current = (getCatalog().groups[0] || {}).id;
  function draw() {
    const data = getCatalog();
    $(tabsId).innerHTML = data.groups.map(g =>
      '<button type="button" class="tab ' + (g.id === current ? "active" : "") + '" data-cat="' + g.id + '">' + esc(g.name) + "</button>").join("");
    $(gridId).innerHTML = data.services.filter(s => s.group === current).map(cardHtml).join("") || "<p>No services here yet.</p>";
  }
  $(tabsId).onclick = e => { if (e.target.dataset.cat) { current = e.target.dataset.cat; draw(); } };
  draw();
  return { draw, show: id => { if (getCatalog().groups.some(g => g.id === id)) current = id; draw(); } };
}
