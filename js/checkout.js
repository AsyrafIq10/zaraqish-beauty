// Checkout: details, review, then pay the 40% deposit with a demo card or a DuitNow transfer.
// The server (php/checkout.php) works out every price itself and books every treatment together.
const me = requireRole("customer");
if (!me) throw new Error("Login required");
let step = 0, proof = null, sending = false;
const panels = document.querySelectorAll(".panel");
const value = id => $(id).value.trim();
const say = m => { $("error").textContent = m; if (m) toast(m, "error"); };
const niceDate = d => new Date(d + "T00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const method = () => document.querySelector("input[name=method]:checked").value;
// Contact details come from the customer's account; only the notes can be changed per booking.
const who = () => currentUser() || me;

// The cart joined with today's menu prices.
function cartRows() {
  return getCart().map(l => {
    const s = findService(l.service);
    return { line: l, s, ok: !!(s && s.available && !s.enquire), price: s ? priceOf(s) : 0, subtotal: s ? round2(priceOf(s) * l.qty) : 0 };
  });
}
const totals = () => { const total = round2(cartRows().reduce((t, r) => t + r.subtotal, 0)), deposit = depositOf(total); return { total, deposit, balance: round2(total - deposit) }; };

function drawWho() {
  const u = who();
  $("who").innerHTML = "<p><b>" + esc(u.name) + "</b><br>" + (u.phone ? esc(u.phone) : '<span class="error">No phone number yet</span>') +
    (u.email ? "<br>" + esc(u.email) : "") + '</p><p class="small"><a href="profile.html" target="_blank" rel="noopener">Edit in my profile</a> (opens a new tab, your checkout stays here)</p>';
}

function drawSummary() {
  const rows = cartRows(), t = totals();
  $("summary").innerHTML = '<div class="table-wrap"><table class="cart-table"><thead><tr><th>Treatment</th><th>Date</th><th>Time</th><th class="num">Price</th>' +
    '<th class="num">People</th><th class="num">Subtotal</th></tr></thead><tbody>' +
    rows.map(r => "<tr><td><b>" + esc(r.s.name) + '</b><br><span class="small">' + r.s.minutes + " minutes</span></td><td>" + esc(niceDate(r.line.date)) +
      "</td><td>" + clock(r.line.start) + '</td><td class="num">' + money(r.price) + '</td><td class="num">' + r.line.qty + '</td><td class="num"><b>' +
      money(r.subtotal) + "</b></td></tr>").join("") + "</tbody></table></div>" +
    '<div class="box cart-summary"><p class="sum-row"><span>Total</span><b>' + money(t.total) + '</b></p><p class="sum-row"><span>Pay now: 40% deposit</span><b>' +
    money(t.deposit) + '</b></p><p class="sum-row"><span>Balance to pay at the shop</span><b>' + money(t.balance) + "</b></p></div>" +
    '<div class="box"><p>' + esc(who().name) + "<br>" + esc(who().phone) + "<br>" + esc(who().email) + "</p>" +
    (value("notes") ? "<p>Notes: " + esc(value("notes")) + "</p>" : "") + "</div>";
}

// Payment method: show the matching form.
document.querySelectorAll("input[name=method]").forEach(r => r.onchange = () => {
  $("cardBox").classList.toggle("hide", method() !== "card");
  $("duitnowBox").classList.toggle("hide", method() !== "duitnow");
  $("error").textContent = "";
});
// Card number in groups of 4, expiry as MM/YY.
$("cNumber").oninput = () => { $("cNumber").value = $("cNumber").value.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 "); };
$("cExpiry").oninput = () => { const d = $("cExpiry").value.replace(/\D/g, "").slice(0, 4); $("cExpiry").value = d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d; };
$("cCvv").oninput = () => { $("cCvv").value = $("cCvv").value.replace(/\D/g, "").slice(0, 3); };

// Shrink the payment proof before sending it (smaller upload). The server checks the file again and stores it.
$("proof").onchange = () => {
  const file = $("proof").files[0];
  proof = null; $("error").textContent = "";
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 2 * 1024 * 1024) {
    say("Payment proof must be a JPG or PNG of 2MB or less."); $("proof").value = ""; return;
  }
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const scale = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    proof = c.toDataURL("image/jpeg", 0.75); URL.revokeObjectURL(url);
  };
  img.onerror = () => { say("That file is not a readable image."); $("proof").value = ""; };
  img.src = url;
};

function cardProblem() {
  if (!value("cName")) return "Enter the name on the card.";
  if (value("cNumber").replace(/\s/g, "").length !== 16) return "Card number must be 16 digits.";
  const m = value("cExpiry").match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
  if (!m) return "Enter the expiry date as MM/YY.";
  const now = new Date(), y = 2000 + Number(m[2]), mo = Number(m[1]);
  if (y < now.getFullYear() || (y === now.getFullYear() && mo < now.getMonth() + 1)) return "This card has expired.";
  if (!/^\d{3}$/.test(value("cCvv"))) return "CVV must be 3 digits.";
  return "";
}

function problem() {
  if (step === 0 && !/^01\d{8,9}$/.test(who().phone || "")) return "Add your phone number in your profile before booking, so the shop can reach you.";
  if (step === 1 && !$("agree").checked) return "Tick the box to continue.";
  if (step === 2) return method() === "card" ? cardProblem() : (proof ? "" : "Upload your payment proof.");
  return "";
}

function show() {
  panels.forEach((p, i) => p.classList.toggle("hide", i !== step));
  document.querySelectorAll("#steps li").forEach((li, i) => li.classList.toggle("on", i <= step));
  $("back").textContent = step === 0 ? "Back to cart" : "Back";
  $("next").textContent = step === 2 ? "Pay " + money(totals().deposit) + " and book" : "Next";
  if (step === 0) drawWho();
  if (step === 1) drawSummary();
  if (step === 2) $("payAmount").innerHTML = "Deposit to pay now (40%): <b>" + money(totals().deposit) + "</b>. Balance at the shop: " + money(totals().balance) + ".";
}

async function submit() {
  if (sending) return;
  sending = true; $("next").disabled = true; $("next").textContent = "Paying...";
  const body = { items: getCart().map(l => ({ service: l.service, date: l.date, start: l.start, qty: l.qty })), notes: value("notes"), method: method() };
  if (method() === "card") body.card = { name: value("cName"), number: value("cNumber"), expiry: value("cExpiry"), cvv: value("cCvv") };
  else body.proof = proof;
  const r = await api("checkout.php", body);
  sending = false; $("next").disabled = false; show();
  if (!r.ok) {
    if (r.code === "slot" || r.code === "service" || r.code === "item") {
      toastNext(r.error, "error"); location.href = "cart.html"; return; // fix the cart line, then check out again
    }
    if (r.code === "proof") { proof = null; $("proof").value = ""; }
    say(r.error); return;
  }
  ["cNumber", "cCvv"].forEach(id => { $(id).value = ""; });
  saveCart([]);
  toastNext("Payment received. Your booking reference is " + r.order.ref + ". We have emailed you this receipt.");
  location.href = "receipt.html?ref=" + encodeURIComponent(r.order.ref);
}

$("next").onclick = () => {
  const msg = problem();
  say(msg);
  if (msg) return;
  if (step === 2) submit(); else { step++; show(); }
};
$("back").onclick = () => { $("error").textContent = ""; if (step === 0) { location.href = "cart.html"; return; } step--; show(); };
window.addEventListener("storage", e => { if (e.key === "zq_me" && step === 0) { drawWho(); $("error").textContent = ""; } });

// Start: the cart must have something bookable in it.
(async () => {
  $("notes").value = me.notes || "";
  await loadCatalog();
  const rows = cartRows();
  if (!rows.length || rows.some(r => !r.ok)) {
    toastNext(rows.length ? "Some treatments in your cart need changing first." : "Your cart is empty. Add a treatment first.", "info");
    location.replace("cart.html"); return;
  }
  show();
})();
