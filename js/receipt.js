// Payment receipt for one order (receipt.html?ref=ZQ-XXXXXX), from php/order.php.
// Shown to the customer who placed the order and to the admin. Print / Save as PDF uses the browser.
const viewer = requireRole(["customer", "admin"]);
if (!viewer) throw new Error("Login required");
const ref = new URLSearchParams(location.search).get("ref") || "";
const niceDate = d => new Date(d + "T00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const niceStamp = s => { const d = new Date(String(s).replace(" ", "T")); return isNaN(d) ? s : d.toLocaleString("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); };

if (viewer.role === "admin") { $("backLink").href = "admin.html#bookings"; $("backLink").textContent = "Back to bookings"; }

function drawReceipt(o) {
  const paid = o.payStatus === "Paid";
  const depositLabel = paid ? "Deposit paid (40%)" : o.payStatus === "Pending verification" ? "Deposit (40%), pending verification" : "Deposit (40%), not accepted";
  $("receipt").innerHTML =
    '<div class="receipt-head"><img src="img/logo-96.jpg" srcset="img/logo-96.jpg 96w, img/logo-240.jpg 240w" sizes="64px" alt="" width="64" height="64"><div><h1>Zaraqish Beauty Spa &amp; Aesthetic Centre</h1>' +
    '<p class="small">Sublot 12, 2nd Floor, Petronas Jalan Matang, Petra Jaya, 93050 Kuching, Sarawak<br>WhatsApp 016-882 2238</p></div></div>' +
    '<h2 class="receipt-title">Payment receipt</h2>' +
    '<div class="receipt-meta"><dl>' +
      "<dt>Receipt no.</dt><dd><b>" + esc(o.ref) + "</b></dd>" +
      "<dt>Date paid</dt><dd>" + esc(niceStamp(o.paidAt || o.created)) + "</dd>" +
      "<dt>Payment</dt><dd>" + esc(o.methodText) + ' · <span class="pay-status">' + esc(o.payStatus) + "</span></dd>" +
      '<dt>Booking status</dt><dd><span class="badge ' + esc(o.status) + '">' + esc(o.status) + "</span></dd>" +
    "</dl><dl>" +
      "<dt>Billed to</dt><dd><b>" + esc(o.name) + "</b><br>" + esc(o.email) + "<br>" + esc(o.phone) + "</dd>" +
    "</dl></div>" +
    '<div class="table-wrap receipt-table"><table><thead><tr><th>#</th><th>Treatment</th><th>Date</th><th>Time</th><th class="num">Price</th><th class="num">Qty</th><th class="num">Subtotal</th></tr></thead><tbody>' +
    o.items.map((l, i) => "<tr><td>" + (i + 1) + "</td><td>" + esc(l.service) + '<br><span class="small">' + l.minutes + " minutes</span></td><td>" + esc(niceDate(l.date)) +
      "</td><td>" + clock(l.start) + '</td><td class="num">' + money(l.price) + '</td><td class="num">' + l.qty + '</td><td class="num">' + money(l.subtotal) + "</td></tr>").join("") +
    "</tbody></table></div>" +
    '<div class="receipt-totals">' +
      '<p class="sum-row"><span>Total</span><b>' + money(o.total) + "</b></p>" +
      '<p class="sum-row"><span>' + depositLabel + "</span><b>" + money(o.deposit) + "</b></p>" +
      '<p class="sum-row grand"><span>Balance to pay at the shop</span><b>' + money(o.balance) + "</b></p>" +
      (o.refund ? '<p class="sum-row"><span>Deposit refund</span><b>' + esc(o.refund) + "</b></p>" : "") +
    "</div>" +
    (o.reason ? '<p class="box">Declined: ' + esc(o.reason) + "</p>" : "") +
    (o.notes ? '<p class="small">Notes: ' + esc(o.notes) + "</p>" : "") +
    '<p class="small receipt-foot">The deposit is part of the total. ' +
      (o.status === "Pending" ? "The shop will confirm your booking time and email you. " : "") +
      "This is a computer-generated receipt from a student prototype (demo payments only).</p>";
  document.title = "Receipt " + o.ref + " | Zaraqish";
}

$("print").onclick = () => window.print();

(async () => {
  if (!/^ZQ-[A-Z0-9]{6}$/.test(ref)) { $("receipt").innerHTML = '<p class="box">No receipt chosen. Open one from My Booking.</p>'; return; }
  const r = await api("order.php?ref=" + encodeURIComponent(ref));
  if (!r.ok) { $("receipt").innerHTML = '<p class="box">' + esc(r.error) + "</p>"; toast(r.error, "error"); return; }
  drawReceipt(r.order);
})();
