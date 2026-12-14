// Cart page: the treatments chosen on the Book page, with date, time, price, number of people,
// subtotal and total. Open to everyone; Checkout asks visitors to register (or log in) first.

// Each cart line joined with the menu, so prices are always today's prices from the database.
function cartRows() {
  return getCart().map(l => {
    const s = findService(l.service);
    const ok = s && s.available && !s.enquire;
    const price = s ? priceOf(s) : 0;
    return { line: l, s, ok, price, subtotal: round2(price * l.qty) };
  });
}
const niceDate = d => new Date(d + "T00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const isPast = l => { const now = new Date(); return l.date < today() || (l.date === today() && l.start <= now.getHours() * 60 + now.getMinutes()); };

function drawCart() {
  const rows = cartRows();
  if (!rows.length) {
    $("cartBody").innerHTML = '<div class="box narrow"><p>Your cart is empty.</p><p class="small">Choose a treatment, a time and the number of people, then add it here.</p>' +
      '<p><a class="btn" href="booking.html">Book a treatment</a> <a class="btn light" href="services.html">See the menu</a></p></div>';
    return;
  }
  const problems = rows.filter(r => !r.ok || isPast(r.line));
  const total = round2(rows.filter(r => r.ok).reduce((t, r) => t + r.subtotal, 0)), deposit = depositOf(total);
  $("cartBody").innerHTML =
    '<div class="table-wrap"><table class="cart-table"><caption class="sr-only">Treatments in your cart</caption><thead><tr><th>Treatment</th><th>Date</th><th>Time</th>' +
    '<th class="num">Price</th><th>People</th><th class="num">Subtotal</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>' +
    rows.map(r => {
      const l = r.line, note = !r.s ? "No longer on the menu" : !r.ok ? "Cannot be booked online now" : isPast(l) ? "This time has passed" : "";
      return "<tr" + (note ? ' class="bad"' : "") + "><td><b>" + esc(r.s ? r.s.name : "Removed treatment") + "</b>" +
        (note ? '<br><span class="error-text">' + note + ". Please remove it.</span>" : r.s ? '<br><span class="small">' + r.s.minutes + " minutes</span>" : "") +
        "</td><td>" + esc(niceDate(l.date)) + "</td><td>" + (r.s ? clock(l.start) + "–" + clock(l.start + r.s.minutes) : clock(l.start)) +
        '</td><td class="num">' + (r.s ? money(r.price) : "-") + "</td><td>" +
        '<select data-qty="' + esc(l.key) + '" aria-label="Number of people for ' + esc(r.s ? r.s.name : "this treatment") + '"' + (r.ok ? "" : " disabled") + ">" +
        [1, 2].map(n => '<option value="' + n + '"' + (n === l.qty ? " selected" : "") + ">" + n + "</option>").join("") + "</select></td>" +
        '<td class="num"><b>' + (r.ok ? money(r.subtotal) : "-") + '</b></td><td><button type="button" class="btn light small-btn" data-remove="' + esc(l.key) + '">Remove</button></td></tr>';
    }).join("") + "</tbody></table></div>" +
    '<div class="cart-summary"><div class="box">' +
    '<p class="sum-row"><span>Total (' + rows.length + " treatment" + (rows.length > 1 ? "s" : "") + ")</span><b>" + money(total) + "</b></p>" +
    '<p class="sum-row"><span>Pay now: 40% deposit</span><b>' + money(deposit) + "</b></p>" +
    '<p class="sum-row"><span>Balance to pay at the shop</span><b>' + money(round2(total - deposit)) + "</b></p></div>" +
    '<p class="error" id="cartError" role="alert">' + (problems.length ? "Remove the treatments marked in red before checking out." : "") + "</p>" +
    '<div class="row"><a class="btn light" href="booking.html">Add another treatment</a>' +
    '<button type="button" class="btn" id="checkout"' + (problems.length ? " disabled" : "") + ">Checkout</button>" +
    '<button type="button" class="btn danger" id="clearCart">Empty cart</button></div></div>';
}

$("cartBody").onchange = async e => {
  const key = e.target.dataset.qty;
  if (!key) return;
  const cart = getCart(), l = cart.find(x => x.key === key), s = l && findService(l.service), n = Number(e.target.value);
  if (!l || !s) return drawCart();
  // Going from 1 to 2 people needs a free place at that time: ask the server again first.
  if (n > l.qty) {
    await loadBusy(l.date);
    if (!slotFree(l.date, l.start, s.minutes, n, cartBusy(l.date, l.key))) {
      toast("There is no room for " + n + " people at " + clock(l.start) + " on " + niceDate(l.date) + ". Book another time for the second person.", "error");
      return drawCart();
    }
  }
  l.qty = n; saveCart(cart); drawCart();
};

$("cartBody").onclick = e => {
  const key = e.target.dataset.remove;
  if (key) {
    const row = cartRows().find(r => r.line.key === key);
    saveCart(getCart().filter(l => l.key !== key)); drawCart();
    toast((row && row.s ? row.s.name : "Treatment") + " removed from your cart.", "info");
    return;
  }
  if (e.target.id === "clearCart") {
    if (!confirm("Remove every treatment from your cart?")) return;
    saveCart([]); drawCart(); toast("Your cart is empty.", "info");
    return;
  }
  if (e.target.id === "checkout") {
    const u = currentUser();
    if (!u) {
      // Rubric: a visitor who checks out is sent to Member Registration. The cart stays in this browser.
      toastNext("Create an account to check out. Your cart is saved. Already a member? Use Log in on the next page.", "info");
      location.href = "register.html?next=" + encodeURIComponent("checkout.html");
      return;
    }
    if (u.role !== "customer") { toast("Only customer accounts can check out.", "error"); return; }
    location.href = "checkout.html";
  }
};

(async () => {
  await loadCatalog();
  drawCart();
})();
