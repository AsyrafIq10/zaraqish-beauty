// Shared data and helpers. Sample storage uses localStorage; PHP + MySQL will replace it.
const SETTINGS = { open: 10 * 60, close: 19 * 60, step: 30, capacity: 2, depositRate: 0.4, shopPhone: "60168822238" };

// [name, normal price, promo price, placeholder minutes, enquiry only]
const CATALOG = {
  "Facial Treatment": [
    ["Classic Facial",69,49,60],["Sinus (Resdung) Facial",89,69,60],["Scrubber Facial",99,79,60],
    ["Dermaplanning Facial",119,99,60],["Oxy Facial",129,89,60],["Relaxing Cooling Facial",129,89,60],
    ["Face Lifting Facial",129,89,60],["LED Light Hydro Facial",139,110,75],["Whitening Facial",150,120,75],
    ["Acne Frequency Facial",150,120,75],["Dermapen Facial",159,130,90],["Oxy HA Serum Facial",160,130,75],
    ["Whitening + Dermaplan Facial",190,160,90]],
  "Skin Enhancement": [
    ["Babyskin Booster",250,150,60,true],["DNA Salmon",250,180,60,true],["Placenta",220,100,60,true],
    ["Acne Treatment",200,100,60],["Scars Treatment",220,100,60],["Pigmentation",220,100,60],
    ["Eyebag / Wrinkle",180,100,45],["Eye Filler",450,300,45,true],["Cheek Filler",550,400,45,true],["Lips Filler",450,300,45,true]],
  "Body Contouring": [
    ["V-Shape Treatment (1 treatment)",300,200,60],["Lipofat Melting (1 set)",220,170,60],
    ["Lipofat Melting (3 sets)",620,400,60],["Lipofat Melting (5 sets)",1020,700,60]],
  "Waxing": [
    ["Armpit Wax",59,49,30],["Hands Wax",69,59,45],["Legs Wax",79,69,60],["Eyebrow Wax",39,29,30],
    ["Chest Wax",79,69,45],["Moustache Wax",25,15,30],["Brazilian Wax",180,170,60]],
  "Waxing Combo": [
    ["Eyebrow + Moustache",null,40,45],["Chest + Moustache",null,79,60],
    ["Armpit + Hands",null,99,60],["Armpit + Legs",null,109,90]]
};
function defaultCatalog() {
  const groups = [], services = [];
  Object.keys(CATALOG).forEach((name, g) => {
    groups.push({ id: "g" + g, name });
    CATALOG[name].forEach(r => services.push({ id: "s" + services.length, group: "g" + g, name: r[0],
      normal: r[1] || r[2], promo: r[1] ? r[2] : null, promoOn: !!r[1], available: true, enquire: !!r[4], minutes: r[3] }));
  });
  return { groups, services };
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
const getBookings = () => load("zq_bookings", []);
const getCatalog = () => load("zq_catalog", null) || defaultCatalog();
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

// A slot is free only if fewer than `capacity` active bookings overlap at every moment of it.
function slotFree(date, start, mins) {
  const end = start + mins;
  if (end > SETTINGS.close) return false;
  const now = new Date();
  if (date < today() || (date === today() && start <= now.getHours() * 60 + now.getMinutes())) return false;
  const busy = getBookings().filter(b => b.date === date && b.status !== "Declined" && b.start < end && b.start + b.minutes > start);
  const points = [start].concat(busy.map(b => b.start).filter(t => t > start));
  return points.every(t => busy.filter(b => b.start <= t && b.start + b.minutes > t).length < SETTINGS.capacity);
}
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
  while (box.children.length >= 3) box.firstChild.remove();
  const t = document.createElement("div");
  t.className = "toast " + type;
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
// One booking as the customer sees it: status, decline reason and deposit refund.
const bookingCard = b => '<div class="box"><p><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span> <b>" + esc(b.ref) + "</b></p>" +
  "<p><b>" + esc(b.service) + "</b><br>" + esc(b.date) + ", " + clock(b.start) + " (" + b.minutes + " minutes)</p>" +
  "<p>Price " + money(b.price) + " · Deposit " + money(b.deposit) + " · Balance at shop " + money(round2(b.price - b.deposit)) + "</p>" +
  (b.reason ? "<p>Reason: " + esc(b.reason) + "</p>" : "") + (b.refund ? "<p>Deposit: " + esc(b.refund) + "</p>" : "") + "</div>";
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
