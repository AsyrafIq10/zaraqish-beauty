// PROTOTYPE LOGIN ONLY - NOT SECURE.
// Accounts and plain-text passwords live in this browser's localStorage and are checked in JavaScript,
// so anyone using the browser can read or bypass them. Replace with server-side login (PHP + hashed passwords).
const DEFAULT_USERS = [
  { username: "Admin", password: "Admin123", role: "admin", name: "Admin", phone: "", email: "", notes: "" },
  { username: "Asyraf", password: "Asyraf10", role: "customer", name: "Iqbal", phone: "", email: "", notes: "" }
];
// Pages that need a login, and which role may open them.
const PAGE_ROLES = { "booking.html": "customer", "check.html": "customer", "profile.html": "customer", "admin.html": "admin" };
const PAGES = ["index.html", "services.html", "login.html", "register.html", "gallery.html", "contact.html"].concat(Object.keys(PAGE_ROLES));
let GUARD_ROLE = null;

function getUsers() {
  const users = load("zq_users", null);
  if (Array.isArray(users) && users.length) return users;
  save("zq_users", DEFAULT_USERS);
  return DEFAULT_USERS.map(u => Object.assign({}, u));
}
const findUser = name => getUsers().find(u => u.username.toLowerCase() === String(name || "").trim().toLowerCase());
function currentUser() {
  const s = load("zq_session", null);
  return s && s.username ? findUser(s.username) || null : null;
}
function logIn(username, password) {
  const u = findUser(username);
  if (!u || u.password !== password) return null;
  return save("zq_session", { username: u.username }) ? u : null;
}
function logOut() {
  try { localStorage.removeItem("zq_session"); } catch (e) {}
  toastNext("You have logged out.", "info");
  location.href = "index.html";
}
function updateUser(username, changes) {
  const users = getUsers(), u = users.find(x => x.username === username);
  if (!u) return false;
  Object.assign(u, changes);
  return save("zq_users", users);
}
// New customer accounts only; admins are never created here.
function registerCustomer(data) {
  const users = getUsers();
  if (users.some(u => u.username.toLowerCase() === data.username.toLowerCase())) return { error: "That username is already taken. Try another." };
  users.push({ username: data.username, password: data.password, role: "customer", name: data.name,
    phone: data.phone, email: data.email, notes: data.notes, created: new Date().toISOString() });
  if (!save("zq_users", users)) return { error: "This browser could not save your account. Check storage settings." };
  return { user: logIn(data.username, data.password) };
}
const homeFor = u => u.role === "admin" ? "admin.html" : "index.html";
const thisPage = () => location.pathname.split("/").pop() || "index.html";

// Only allow our own pages as a return address, never another site.
function safeNext(next) {
  if (!next) return null;
  try {
    const url = new URL(next, location.href);
    if (url.origin !== location.origin) return null;
    const page = url.pathname.split("/").pop();
    return PAGES.includes(page) && page !== "login.html" && page !== "register.html" ? page + url.search + url.hash : null;
  } catch (e) { return null; }
}
// Where a user should land: the requested page if their role may open it, otherwise their home page.
function destination(next, u) {
  const role = next ? PAGE_ROLES[next.split(/[?#]/)[0]] : undefined;
  return next && (!role || role === u.role) ? next : homeFor(u);
}

// Call at the top of a protected page. Returns the user, or redirects and returns null.
function requireRole(role) {
  GUARD_ROLE = role;
  const u = currentUser();
  if (u && u.role === role) return u;
  document.documentElement.style.display = "none";
  window.REDIRECTING = true;
  toastNext(u ? "That page is not available for your account." : "Please log in to continue.", "info");
  location.replace(u ? homeFor(u) : "login.html?next=" + encodeURIComponent(thisPage() + location.search + location.hash));
  return null;
}

const USER_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7z"/></svg>';
function renderNav() {
  const nav = document.querySelector("header nav");
  if (!nav) return;
  const u = currentUser();
  const brand = '<a class="brand" href="index.html"><img src="img/logo.jpg" alt="Zaraqish logo">ZARAQISH</a>';
  const visitorLinks = '<a href="index.html">Home</a><a href="services.html">Services</a><a href="gallery.html">Gallery</a><a href="contact.html">Contact Us</a>';
  const customerLinks = '<a href="index.html">Home</a><a href="services.html">Services</a><a href="booking.html">Book</a><a href="check.html">My Booking</a>';
  const out = '<button type="button" class="linkish" data-logout>Logout</button>';
    nav.innerHTML = !u ? brand + visitorLinks + '<a class="push" href="login.html">' + USER_ICON + " Login</a>"
    : u.role === "admin" ? brand + '<a class="push" href="admin.html">' + USER_ICON + " Admin</a>" + out
    : brand + customerLinks + '<div class="user-menu push"><button type="button" class="user-btn" id="userBtn" aria-haspopup="true" aria-expanded="false" aria-controls="userMenu">' +
        USER_ICON + "<span>" + esc(u.name) + '</span><svg class="caret" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8l7 8 7-8z"/></svg></button>' +
        '<div class="user-drop hide" id="userMenu" role="menu"><a role="menuitem" href="profile.html">Profile</a>' +
        '<button type="button" role="menuitem" data-logout>Logout</button></div></div>';
  nav.querySelectorAll("a:not(.brand)").forEach(a => { if (a.getAttribute("href") === thisPage()) a.setAttribute("aria-current", "page"); });
}

function setUserMenu(open) {
  const btn = document.getElementById("userBtn"), menu = document.getElementById("userMenu");
  if (!btn || !menu) return;
  btn.setAttribute("aria-expanded", String(open));
  menu.classList.toggle("hide", !open);
  if (open) menu.querySelector("[role=menuitem]").focus();
}

document.addEventListener("DOMContentLoaded", renderNav);
document.addEventListener("click", e => {
  if (e.target.closest("[data-logout]")) { e.preventDefault(); logOut(); return; }
  const btn = e.target.closest("#userBtn");
  if (btn) { setUserMenu(btn.getAttribute("aria-expanded") !== "true"); return; }
  if (!e.target.closest("#userMenu")) setUserMenu(false);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && document.getElementById("userMenu") && !document.getElementById("userMenu").classList.contains("hide")) {
    setUserMenu(false); document.getElementById("userBtn").focus();
  }
});
// Logging in or out in another tab updates this one.
window.addEventListener("storage", e => {
  if (e.key !== "zq_session" && e.key !== "zq_users" && e.key !== null) return;
  const u = currentUser();
  if (GUARD_ROLE && !(u && u.role === GUARD_ROLE)) location.reload();
  else { renderNav(); if (e.key === "zq_session") toast(u ? "Signed in as " + u.name + " in another tab." : "You were logged out in another tab.", "info"); }
});
