// Book page: choose a treatment, a date, a time and the number of people, then add it to the cart.
// Open to everyone. Paying happens later, at checkout (checkout.html), which needs an account.
let step = 0, service = null, start = null;
const panels = document.querySelectorAll(".panel");
// Show a message under the form and as a pop-up (errors only; an empty message just clears it).
const say = m => { $("error").textContent = m; if (m) toast(m, "error"); };
const niceDate = d => new Date(d + "T00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const qty = () => Number($("qty").value);

let view = null; // the treatment tabs and cards, set up once the menu has loaded (see the end of this file)
const serviceCard = s => '<div class="card ' + (service && service.id === s.id ? "selected" : "") + '"><h3>' + esc(s.name) + "</h3><p>" +
  priceHtml(s) + '</p><p class="small">' + s.minutes + " minutes · per person</p>" +
  (!s.available ? '<button class="btn light" disabled>Not available</button>' : s.enquire ? '<button class="btn light" disabled>Enquire at shop</button>'
             : '<button class="btn" data-id="' + s.id + '">' + (service && service.id === s.id ? "Selected" : "Select") + "</button>") + "</div>";

function choose(id) {
  const s = findService(id);
  if (!s || !s.available || s.enquire) return;
  service = s; start = null; view.show(s.group);
}
$("list").onclick = e => { if (e.target.dataset.id) { $("error").textContent = ""; choose(e.target.dataset.id); } };

// Time buttons: a time is greyed out when it has no room for the chosen number of people,
// counting bookings in the database and the treatments already in your cart.
function drawSlots() {
  const date = $("date").value;
  let html = "";
  for (let t = SETTINGS.open; t < SETTINGS.close; t += SETTINGS.step) {
    const free = date && slotFree(date, t, service.minutes, qty(), cartBusy(date));
    html += '<button type="button" class="tab ' + (t === start ? "active" : "") + '" data-t="' + t + '"' + (free ? "" : " disabled") + ">" + clock(t) + "</button>";
  }
  $("slots").innerHTML = date ? html : '<p class="small">Pick a date to see times.</p>';
}
// Ask the server which places are taken on the chosen date, then redraw the time buttons.
async function refreshSlots() {
  const date = $("date").value;
  if (date) await loadBusy(date);
  if ($("date").value === date) drawSlots(); // ignore an old answer if the date changed meanwhile
}
const freeCount = () => $("slots").querySelectorAll("button:not([disabled])").length;
$("date").min = today();
$("date").onchange = async () => {
  start = null; drawSlots();
  if (!$("date").value) return;
  if ($("date").value < today()) { say("Choose today or a later date."); return; }
  $("slots").innerHTML = '<p class="small">Checking available times...</p>';
  await refreshSlots();
  const free = freeCount();
  $("error").textContent = "";
  if (!free) toast("No times left on " + niceDate($("date").value) + ". Please try another date.", "info");
};
$("qty").onchange = () => {
  const had = start;
  drawSlots();
  const btn = $("slots").querySelector('[data-t="' + had + '"]');
  if (had !== null && (!btn || btn.disabled)) { start = null; drawSlots(); toast("That time has no room for " + qty() + " people. Please choose another time.", "info"); }
};
$("slots").onclick = e => {
  if (!e.target.dataset.t) return;
  start = Number(e.target.dataset.t); drawSlots(); $("error").textContent = "";
};

function problem() {
  if (step === 0 && !service) return "Select a treatment.";
  if (step === 1 && start === null) return "Choose a date and an available time.";
  return "";
}

function show() {
  panels.forEach((p, i) => p.classList.toggle("hide", i !== step));
  document.querySelectorAll("#steps li").forEach((li, i) => li.classList.toggle("on", i <= step));
  $("back").disabled = step === 0;
  $("next").textContent = step === 1 ? "Add to cart" : "Next";
  if (step === 1) {
    $("chosen").innerHTML = "<p><b>" + esc(service.name) + "</b><br>" + priceHtml(service) + ' <span class="small">per person · ' + service.minutes + " minutes</span></p>";
    drawSlots(); refreshSlots();
  }
}

// Put the choice in the cart (this browser only), then offer the cart or another treatment.
function addToCart() {
  const cart = getCart(), date = $("date").value, n = qty();
  if (cart.length >= SETTINGS.maxCartLines) { say("Your cart is full (" + SETTINGS.maxCartLines + " treatments). Check out first, then book more."); return; }
  if (cart.some(l => l.service === service.id && l.date === date && l.start === start)) { say("That treatment at that time is already in your cart. Change the number of people in the cart instead."); return; }
  if (!slotFree(date, start, service.minutes, n, cartBusy(date))) { start = null; drawSlots(); say("That time has no room left. Choose another time."); return; }
  cart.push({ key: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), service: service.id, date, start, qty: n });
  if (!saveCart(cart)) { say("This browser could not save your cart. Check its storage settings."); return; }
  toast("Added to cart: " + service.name + " (" + n + (n > 1 ? " people" : " person") + ").");
  [...panels, $("buttons"), $("steps")].forEach(el => el.classList.add("hide"));
  $("done").classList.remove("hide");
  $("done").innerHTML = '<h2>Added to your cart</h2><div class="box"><p><b>' + esc(service.name) + "</b><br>" + niceDate(date) + ", " + clock(start) +
    " to " + clock(start + service.minutes) + "<br>" + n + (n > 1 ? " people" : " person") + " · " + money(round2(priceOf(service) * n)) + "</p></div>" +
    '<p class="small">Your cart has ' + cart.length + " treatment" + (cart.length > 1 ? "s" : "") + ". Nothing is booked until you check out.</p>" +
    '<div class="row"><a class="btn" href="cart.html">Go to cart</a><button type="button" class="btn light" id="another">Add another treatment</button></div>';
  $("another").onclick = () => {
    service = null; start = null; step = 0; $("date").value = ""; $("qty").value = "1";
    $("done").classList.add("hide"); [$("buttons"), $("steps")].forEach(el => el.classList.remove("hide"));
    view.draw(); show(); window.scrollTo(0, 0);
  };
}

$("next").onclick = () => {
  const msg = problem();
  say(msg);
  if (msg) return;
  if (step === 1) addToCart(); else { step++; show(); }
};
$("back").onclick = () => { $("error").textContent = ""; step--; show(); };

// Start: load the menu from the server, then show step 1 (or step 2 when the Services page sent a treatment).
(async () => {
  const u = currentUser();
  if (u && u.role === "admin") {
    document.querySelector("main").innerHTML = '<h1>Book an appointment</h1><p class="box">Bookings are made by customers. Use the admin area to manage them.</p>';
    return;
  }
  $("list").innerHTML = '<p class="small">Loading treatments...</p>';
  await loadCatalog();
  view = catalog("tabs", "list", serviceCard);
  const preset = new URLSearchParams(location.search).get("service");
  choose(preset);
  if (service) step = 1;
  else if (preset) toast("That treatment cannot be booked online. Please choose another.", "info");
  show();
})();
