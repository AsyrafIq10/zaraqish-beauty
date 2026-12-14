// Login, registration and logout go through the PHP endpoints in php/ (sessions, hashed passwords in MySQL).
// The PHP session is the only real login. The browser keeps a display-only copy of the signed-in user
// (no password) in localStorage "zq_me" so pages can draw at once; it is checked against php/me.php on
// every page load, and every PHP endpoint checks the session itself.
// Pages that need a login, and which role (or roles) may open them.
// booking.html and cart.html are open to everyone: visitors fill a cart, then register at checkout.
const PAGE_ROLES = { "checkout.html": "customer", "check.html": "customer", "profile.html": "customer", "admin.html": "admin",
  "receipt.html": ["customer", "admin"] };
const PAGES = ["index.html", "services.html", "login.html", "register.html", "gallery.html", "contact.html", "booking.html", "cart.html"]
  .concat(Object.keys(PAGE_ROLES));
const roleAllows = (role, u) => !!u && (Array.isArray(role) ? role.includes(u.role) : role === u.role);
let GUARD_ROLE = null;
let CSRF = null;

// Calls a php/ endpoint. GET when body is undefined, otherwise POST JSON with the CSRF token.
// Resolves to { ok: true, ...data } or { ok: false, status, error }.
async function api(path, body, retried) {
  const opts = { credentials: "same-origin", headers: { Accept: "application/json" } };
  if (body !== undefined) {
    opts.method = "POST";
    opts.headers["Content-Type"] = "application/json";
    opts.headers["X-CSRF-Token"] = CSRF || "";
    opts.body = JSON.stringify(body);
  }
  let res, data = null;
  try { res = await fetch("php/" + path, opts); } catch (e) {
    return { ok: false, status: 0, error: "Cannot reach the server. Check that it is running and try again." };
  }
  try { data = await res.json(); } catch (e) {}
  if (data && data.csrf) CSRF = data.csrf;
  // Token missing or out of date (for example the session timed out): get a fresh one and try once more.
  if (res.status === 403 && data && data.code === "csrf" && !retried && body !== undefined) {
    const me = await api("me.php");
    if (me.ok) return api(path, body, true);
  }
  if (!res.ok) return { ok: false, status: res.status, error: (data && data.error) || "Something went wrong on the server. Please try again." };
  return Object.assign({ ok: true }, data);
}

// The user's email is their login, so it also serves as `username`, the key bookings are saved under.
function cacheUser(u) {
  if (u) save("zq_me", Object.assign({}, u, { username: u.email }));
  else try { localStorage.removeItem("zq_me"); } catch (e) {}
}
function currentUser() {
  const u = load("zq_me", null);
  return u && u.email && u.role ? u : null;
}
// Asks the server who is logged in and updates the local copy.
// Resolves to the user, null when logged out, or undefined when the server could not be reached.
async function refreshMe() {
  const r = await api("me.php");
  if (!r.ok) return undefined;
  const before = JSON.stringify(currentUser()), u = r.user || null;
  cacheUser(u);
  if (JSON.stringify(currentUser()) !== before) renderNav();
  if (r.expired) toast("Your session timed out. Please log in again.", "info");
  return u;
}
async function logIn(email, password) {
  const r = await api("login.php", { email: email.trim(), password });
  if (!r.ok) return { error: r.error };
  cacheUser(r.user);
  return { user: currentUser() };
}
async function logOut() {
  await api("logout.php", {});
  cacheUser(null);
  try { localStorage.removeItem("zq_cart"); } catch (e) {} // the next person on this device starts with an empty cart
  toastNext("You have logged out.", "info");
  location.href = "index.html";
}
// New customer accounts only; admins are created with php/create_admin.php.
async function registerCustomer(data) {
  const r = await api("register.php", data);
  if (!r.ok) return { error: r.error };
  cacheUser(r.user);
  return { user: currentUser() };
}
// Saves the signed-in user's own details (name, phone, notes) to the database.
async function saveProfile(data) {
  const r = await api("profile.php", data);
  if (!r.ok) return { error: r.error };
  cacheUser(r.user);            // update the browser's display copy (header name etc.)
  return { user: currentUser() };
}
// Changes the signed-in user's password.
async function changePassword(current, password) {
  const r = await api("password.php", { current, password });
  return r.ok ? {} : { error: r.error };
}

// Registration rules (marking rubric). php/lib/validate.php applies the same rules with the same
// messages; change both together. Returns the first error message, or "" when everything is valid.
function validateRegistration(d) {
  const name = d.name.trim().replace(/ +/g, " "), email = d.email.trim(), pass = d.password;
  if (!name) return "Enter your full name.";
  if (!/^[A-Za-z ]+$/.test(name)) return "Full name can only contain letters and spaces.";
  if (name.length < 2 || name.length > 100) return "Full name must be 2 to 100 characters.";
  if (!email) return "Enter your email address.";
  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Check the email address.";
  if (!/^[\d\s+-]+$/.test(d.phone) || !/^01\d{8,9}$/.test(digits(d.phone))) return "Enter a Malaysian mobile number, such as 012-345 6789.";
  if ([...d.notes.trim()].length > 300) return "Notes can be at most 300 characters.";
  if (/\s/.test(pass)) return "Password cannot contain spaces.";
  if ([...pass].length < 6 || [...pass].length > 8) return "Password must be 6 to 8 characters.";
  if (!/[A-Z]/.test(pass)) return "Password needs at least 1 uppercase letter.";
  if (!/\d/.test(pass)) return "Password needs at least 1 number.";
  if (!/[^A-Za-z0-9]/.test(pass)) return "Password needs at least 1 special character, such as ! @ # $.";
  if (d.agree !== true) return "Tick the box to continue.";
  return "";
}

// LEGACY, browser-only accounts: still used by the admin Users panel (js/admin.js) and js/profile.js
// until they get PHP endpoints. They no longer create demo accounts or hold the real login.
const getUsers = () => { const users = load("zq_users", []); return Array.isArray(users) ? users : []; };
const findUser = name => getUsers().find(u => u.username.toLowerCase() === String(name || "").trim().toLowerCase());
function updateUser(username, changes) {
  const users = getUsers(), u = users.find(x => x.username === username);
  if (!u) return false;
  Object.assign(u, changes);
  return save("zq_users", users);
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
  return next && (!role || roleAllows(role, u)) ? next : homeFor(u);
}

// Asked once per page load; pages can wait on it.
const SERVER_CHECK = refreshMe();

// Call at the top of a protected page. Returns the user, or redirects and returns null.
// The local copy decides at once; when the server disagrees, the page reloads and decides again.
function requireRole(role) {
  GUARD_ROLE = role;
  const u = currentUser();
  if (roleAllows(role, u)) {
    SERVER_CHECK.then(s => { if (s !== undefined && !roleAllows(role, s)) location.reload(); });
    return u;
  }
  document.documentElement.style.display = "none";
  window.REDIRECTING = true;
  toastNext(u ? "That page is not available for your account." : "Please log in to continue.", "info");
  location.replace(u ? homeFor(u) : "login.html?next=" + encodeURIComponent(thisPage() + location.search + location.hash));
  return null;
}

const CART_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 18a2 2 0 100 4 2 2 0 000-4zm10 0a2 2 0 100 4 2 2 0 000-4zM5.2 4H2V2h4.8l.9 2H21l-3 9H8.4l-.9 2H19v2H4.4l2.4-4.6z"/></svg>';
const USER_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7z"/></svg>';
function renderNav() {
  const nav = document.querySelector("header nav");
  if (!nav) return;
  const u = currentUser();
  const brand = '<a class="brand" href="index.html"><img src="img/logo-96.jpg" srcset="img/logo-96.jpg 96w, img/logo-240.jpg 240w" sizes="48px" width="48" height="48" alt="Zaraqish logo">ZARAQISH</a>';
  // Cart sits on the right, just before Login (or the profile menu); the two stay together when the header wraps.
  const cartLink = '<a href="cart.html" class="cart-link">' + CART_ICON + 'Cart <span class="cart-count hide" data-cart-count aria-label="items in cart"></span></a>';
  const visitorLinks = '<a href="index.html">Home</a><a href="services.html">Services</a><a href="gallery.html">Gallery</a><a href="contact.html">Contact Us</a>';
  const customerLinks = '<a href="index.html">Home</a><a href="services.html">Services</a><a href="booking.html">Book</a><a href="check.html">My Booking</a>';
  const out = '<button type="button" class="linkish" data-logout>Logout</button>';
    nav.innerHTML = !u ? brand + visitorLinks + '<div class="nav-end">' + cartLink + '<a class="push" href="login.html">' + USER_ICON + " Login</a></div>"
    : u.role === "admin" ? brand + '<a class="push" href="admin.html">' + USER_ICON + " Admin</a>" + out
    : brand + customerLinks + '<div class="nav-end">' + cartLink + '<div class="user-menu push"><button type="button" class="user-btn" id="userBtn" aria-haspopup="true" aria-expanded="false" aria-controls="userMenu">' +
        USER_ICON + "<span>" + esc(u.name) + '</span><svg class="caret" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8l7 8 7-8z"/></svg></button>' +
        '<div class="user-drop hide" id="userMenu" role="menu"><a role="menuitem" href="profile.html">Profile</a>' +
        '<button type="button" role="menuitem" data-logout>Logout</button></div></div></div>';
  nav.querySelectorAll("a:not(.brand)").forEach(a => { if (a.getAttribute("href") === thisPage()) a.setAttribute("aria-current", "page"); });
  drawCartBadge();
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
  if (e.key !== "zq_me" && e.key !== null) return;
  const u = currentUser();
  if (GUARD_ROLE && !roleAllows(GUARD_ROLE, u)) location.reload();
  else { renderNav(); if (e.key === "zq_me") toast(u ? "Signed in as " + u.name + " in another tab." : "You were logged out in another tab.", "info"); }
});
