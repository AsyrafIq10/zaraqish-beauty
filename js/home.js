// Home page: "Our Services" slider.
// Builds one card per service category from the service list, then lets people
// move between them with the arrow buttons, the dots, swiping, or the keyboard.

// Photo for each category (by category id). A category the admin adds later uses the logo.
const SERVICE_IMAGES = {
  g0: "facial.jpeg",        // Facial Treatment
  g1: "skin.jpeg",          // Skin Enhancement
  g2: "body.jpeg",          // Body Contouring
  g3: "waxing.jpeg",        // Waxing
  g4: "combo waxing.jpeg"   // Waxing Combo
};

const ARROW_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

const slider = $("serviceSlider");
const stage = $("slides");
const dotsBox = $("sliderDots");
let current = 0;   // which card is in the middle
let slides = [];   // the card elements
let dots = [];     // the dot buttons

// 1. Build the cards and the dots from the service list
function buildSlider() {
  const data = getCatalog();
  stage.innerHTML = data.groups.map((g, i) => {
    const count = data.services.filter(s => s.group === g.id).length;
    const src = SERVICE_IMAGES[g.id] ? "img/services/" + encodeURI(SERVICE_IMAGES[g.id]) : "img/logo.jpg";
    return '<article class="slide" data-i="' + i + '" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + data.groups.length + ": " + esc(g.name) + '">' +
      '<img src="' + esc(src) + '" alt="" draggable="false">' +
      '<span class="slide-tag">' + count + (count === 1 ? " treatment" : " treatments") + "</span>" +
      '<div class="slide-band"><h3>' + esc(g.name) + "</h3>" +
      '<a class="slide-btn" href="services.html#' + esc(g.id) + '">Explore ' + ARROW_ICON + "</a></div></article>";
  }).join("");
  dotsBox.innerHTML = data.groups.map((g, i) =>
    '<button type="button" data-i="' + i + '" aria-label="Show ' + esc(g.name) + '"></button>').join("");
  slides = [...stage.querySelectorAll(".slide")];
  dots = [...dotsBox.querySelectorAll("button")];
  current = 0;
  update();
}

// 2. Put every card in its place around the current one.
//    offset 0 = middle, -1 = previous (left), +1 = next (right), further = hidden.
function update() {
  const n = slides.length;
  if (!n) return;
  const step = slides[0].offsetWidth + parseFloat(getComputedStyle(slider).getPropertyValue("--gap"));
  slides.forEach((el, i) => {
    let offset = (i - current + n) % n;      // 0 .. n-1
    if (offset > n / 2) offset -= n;          // go the short way round (so it loops)
    const isCurrent = offset === 0;
    el.style.transform = "translateX(" + offset * step + "px) scale(" + (isCurrent ? 1 : .88) + ")";
    el.style.zIndex = isCurrent ? 2 : 1;
    el.classList.toggle("side", Math.abs(offset) === 1);
    el.classList.toggle("away", Math.abs(offset) > 1);
    // Only the middle card can be read by screen readers or reached with Tab
    el.setAttribute("aria-hidden", isCurrent ? "false" : "true");
    el.querySelector(".slide-btn").tabIndex = isCurrent ? 0 : -1;
  });
  dots.forEach((d, i) => d.setAttribute("aria-current", i === current ? "true" : "false"));
}

function goTo(i) {
  const n = slides.length;
  current = (i + n) % n;   // wrap round: after the last comes the first
  update();
}

// 3. Arrow buttons and dots
$("sliderPrev").onclick = () => goTo(current - 1);
$("sliderNext").onclick = () => goTo(current + 1);
dotsBox.onclick = e => { const d = e.target.closest("button[data-i]"); if (d) goTo(Number(d.dataset.i)); };

// 4. Keyboard: left / right arrow keys while the slider has focus
slider.addEventListener("keydown", e => {
  if (e.key === "ArrowLeft") { e.preventDefault(); goTo(current - 1); }
  if (e.key === "ArrowRight") { e.preventDefault(); goTo(current + 1); }
});

// 5. Swipe (phones) or drag (mouse): move more than 40px sideways to change card
let startX = null, moved = false;
stage.addEventListener("pointerdown", e => { startX = e.clientX; moved = false; });
stage.addEventListener("pointermove", e => { if (startX !== null && Math.abs(e.clientX - startX) > 10) moved = true; });
stage.addEventListener("pointerup", e => {
  if (startX === null) return;
  const dx = e.clientX - startX;
  startX = null;
  if (dx > 40) goTo(current - 1);
  else if (dx < -40) goTo(current + 1);
});
stage.addEventListener("pointercancel", () => { startX = null; });

// A swipe should not also count as a click on Explore. Clicking a side card brings it to the middle.
stage.addEventListener("click", e => {
  if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; return; }
  const card = e.target.closest(".slide");
  if (card && Number(card.dataset.i) !== current) { e.preventDefault(); goTo(Number(card.dataset.i)); }
}, true);

// 6. Keep the cards in place when the window is resized (the card size changes on phones)
window.addEventListener("resize", update);

buildSlider();

// If the admin changes the services in another tab, rebuild the page
window.addEventListener("storage", () => location.reload());
