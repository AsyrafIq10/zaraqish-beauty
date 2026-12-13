const me = requireRole("customer");
if (!me) throw new Error("Login required");
let step = 0, service = null, start = null, receipt = null;
const panels = document.querySelectorAll(".panel");
const value = id => $(id).value.trim();
// Show a message under the form and as a pop-up (errors only; an empty message just clears it).
const say = m => { $("error").textContent = m; if (m) toast(m, "error"); };
const niceDate = d => new Date(d + "T00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const view = catalog("tabs", "list", s => '<div class="card ' + (service && service.id === s.id ? "selected" : "") + '"><h3>' + esc(s.name) + "</h3><p>" +
  priceHtml(s) + '</p><p class="small">' + s.minutes + " minutes</p>" +
  (!s.available ? '<button class="btn light" disabled>Not available</button>' : s.enquire ? '<button class="btn light" disabled>Enquire at shop</button>'
             : '<button class="btn" data-id="' + s.id + '">' + (service && service.id === s.id ? "Selected" : "Select") + "</button>") + "</div>");

function choose(id, quiet) {
  const s = findService(id);
  if (!s || !s.available || s.enquire) return;
  const changed = service && service.id !== s.id && start !== null;
  service = s; start = null; view.show(s.group);
  if (!quiet) toast(s.name + " selected (" + money(priceOf(s)) + ", " + s.minutes + " minutes)." + (changed ? " Please choose the time again." : ""));
}
$("list").onclick = e => { if (e.target.dataset.id) { $("error").textContent = ""; choose(e.target.dataset.id); } };

function drawSlots() {
  const date = $("date").value;
  let html = "";
  for (let t = SETTINGS.open; t < SETTINGS.close; t += SETTINGS.step) {
    const free = date && slotFree(date, t, service.minutes);
    html += '<button type="button" class="tab ' + (t === start ? "active" : "") + '" data-t="' + t + '"' + (free ? "" : " disabled") + ">" + clock(t) + "</button>";
  }
  $("slots").innerHTML = date ? html : '<p class="small">Pick a date to see times.</p>';
}
$("date").min = today();
$("date").onchange = () => {
  start = null; drawSlots();
  if (!$("date").value) return;
  if ($("date").value < today()) { say("Choose today or a later date."); return; }
  const free = $("slots").querySelectorAll("button:not([disabled])").length;
  $("error").textContent = "";
  toast(niceDate($("date").value) + " selected. " + (free ? free + " time" + (free > 1 ? "s" : "") + " available." : "No times left on this day, try another date."), free ? "success" : "info");
};
$("slots").onclick = e => {
  if (!e.target.dataset.t) return;
  start = Number(e.target.dataset.t); drawSlots(); $("error").textContent = "";
  toast("Time selected: " + clock(start) + " to " + clock(start + service.minutes) + " on " + niceDate($("date").value) + ".");
};

// Shrink the receipt so it fits in browser storage.
$("receipt").onchange = () => {
  const file = $("receipt").files[0];
  receipt = null; $("error").textContent = "";
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 2 * 1024 * 1024) {
    say("Receipt must be a JPG or PNG of 2MB or less."); $("receipt").value = ""; return;
  }
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const scale = Math.min(1, 700 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    receipt = c.toDataURL("image/jpeg", 0.7); URL.revokeObjectURL(url);
    toast("Receipt uploaded: " + file.name);
  };
  img.onerror = () => { say("That file is not a readable image."); $("receipt").value = ""; };
  img.src = url;
};

function problem() {
  if (step === 0 && !service) return "Select a service.";
  if (step === 1 && start === null) return "Choose a date and an available time.";
  if (step === 2 && !/^01\d{8,9}$/.test(who().phone || "")) return "Add your phone number in your profile before booking, so the shop can reach you.";
  if (step === 3 && !$("agree").checked) return "Tick the box to continue.";
  if (step === 4 && !receipt) return "Upload your deposit receipt.";
  return "";
}

function show() {
  panels.forEach((p, i) => p.classList.toggle("hide", i !== step));
  document.querySelectorAll("#steps li").forEach((li, i) => li.classList.toggle("on", i <= step));
  $("back").disabled = step === 0;
  $("next").textContent = step === 4 ? "Submit booking" : "Next";
  if (step === 1) drawSlots();
  if (step === 2) drawWho();
  if (step === 3) $("summary").innerHTML = "<p><b>" + esc(service.name) + "</b><br>" + $("date").value + ", " + clock(start) +
    " (" + service.minutes + " minutes)</p><p>" + esc(who().name) + "<br>" + esc(who().phone) + (who().email ? "<br>" + esc(who().email) : "") + "</p>" +
    (value("notes") ? "<p>Notes: " + esc(value("notes")) + "</p>" : "") + "<p>Price: " + money(priceOf(service)) +
    "<br><b>Pay now (40% deposit): " + money(depositOf(priceOf(service))) + "</b><br>Balance at shop: " +
    money(Math.round((priceOf(service) - depositOf(priceOf(service))) * 100) / 100) + "</p>";
  if (step === 4) $("pay").innerHTML = "<p><b>Deposit (40%): " + money(depositOf(priceOf(service))) +
    '</b></p><p>Bank: Maybank<br>Account: 123456789</p><p>DuitNow QR:</p><img class="qr" src="img/qr.jpg" alt="DuitNow QR code">' +
    "<p><b>Sample details. Do not pay.</b></p>";
}

function submit() {
  const date = $("date").value;
  const latest = findService(service.id);
  if (!latest || !latest.available || latest.enquire || priceOf(latest) !== priceOf(service) || latest.minutes !== service.minutes) {
    service = null; start = null; receipt = null; $("receipt").value = ""; step = 0; view.draw(); show();
    say("That service has just changed. Please choose again."); return;
  }
  if (!slotFree(date, start, service.minutes)) {
    start = null; step = 1; show(); say("That time has just been taken. Choose another."); return;
  }
  const bookings = getBookings();
  const ref = "ZQ-" + Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "X");
  bookings.push({ ref, user: me.username, service: service.name, price: priceOf(service), deposit: depositOf(priceOf(service)), date, start,
    minutes: service.minutes, name: who().name, phone: who().phone, email: who().email || "",
    notes: value("notes"), receipt, status: "Pending", reason: "", refund: "", created: new Date().toISOString() });
  if (!save("zq_bookings", bookings)) { say("This browser could not save the booking. Check storage settings or reset the demo data."); return; }
  toast("Booking submitted. Your reference is " + ref + ".");
  if (who().email) {
    api("notify_booking.php", {
      event: "submitted", email: who().email, name: who().name,
      ref, service: service.name, date, time: clock(start)
    });
  }
  [...panels, $("buttons"), $("steps")].forEach(el => el.classList.add("hide"));
  $("done").classList.remove("hide");
  $("done").innerHTML = '<h2>Booking received</h2><div class="box"><p>Your reference: <b id="newRef">' + ref +
    '</b></p><p><span class="badge Pending">Pending</span> The shop will check your deposit, then confirm or decline.</p></div>' +
    '<p class="small">You can follow its status under My Booking.</p><a class="btn" href="check.html">See my bookings</a>';
}

const STEP_DONE = ["Service confirmed.", "Date and time confirmed.", "Details confirmed.", "Terms accepted. Please pay the deposit."];
$("next").onclick = () => {
  const msg = problem();
  say(msg);
  if (msg) return;
  if (step === 2 && value("notes") !== (who().notes || "")) toast("Notes saved for this booking.");
  if (step === 4) submit(); else { toast(STEP_DONE[step], "info"); step++; show(); }
};
$("back").onclick = () => { $("error").textContent = ""; step--; show(); };

// Contact details come from the customer's account; only the notes can be changed per booking.
const who = () => currentUser() || me;
function drawWho() {
  const u = who();
  $("who").innerHTML = "<p><b>" + esc(u.name) + "</b><br>" + (u.phone ? esc(u.phone) : '<span class="error">No phone number yet</span>') +
    (u.email ? "<br>" + esc(u.email) : "") + '</p><p class="small"><a href="profile.html" target="_blank" rel="noopener">Edit in my profile</a> (opens a new tab, your booking stays here)</p>';
}
window.addEventListener("storage", e => { if (e.key === "zq_users" && step === 2) { drawWho(); $("error").textContent = ""; toast("Your profile details were updated.", "info"); } });
$("notes").value = me.notes || "";

const preset = new URLSearchParams(location.search).get("service");
choose(preset, true);
if (service) toast(service.name + " selected. Press Next to choose a date.");
else if (preset) toast("That service cannot be booked online. Please choose another.", "info");
show();
