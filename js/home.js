// Home page: "Our Services" slider.
// Builds one card per service category from the service list, then lets people
// move between them with the arrow buttons, the dots, swiping, or the keyboard.

// Photo for each category, by category id ("g" + the id in the MySQL categories table).
// file = the original, small = the name of its smaller copies (small-480.jpg, small-800.jpg), w/h = original size.
// A category the admin adds later uses the logo.
const SERVICE_IMAGES = {
  g1: { file: "facial.jpeg", small: "facial", w: 1080, h: 1080 },             // Facial Treatment
  g2: { file: "skin.jpeg", small: "skin", w: 810, h: 1080 },                  // Skin Enhancement
  g3: { file: "body.jpeg", small: "body", w: 960, h: 1280 },                  // Body Contouring
  g4: { file: "waxing.jpeg", small: "waxing", w: 1080, h: 1080 },             // Waxing
  g5: { file: "combo waxing.jpeg", small: "combo-waxing", w: 1080, h: 1080 }  // Waxing Combo
};
// A card is about 420px wide on a computer and most of the screen on a phone.
function slideImg(id) {
  const p = SERVICE_IMAGES[id];
  const attrs = ' sizes="(max-width: 600px) 82vw, 420px" loading="lazy" decoding="async" alt="" draggable="false">';
  if (!p) return '<img src="img/logo-480.jpg" srcset="img/logo-480.jpg 480w, img/logo.jpg 600w" width="600" height="600"' + attrs;
  const base = "img/services/" + p.small;
  const set = [480, 800].filter(w => w < p.w - 20).map(w => base + "-" + w + ".jpg " + w + "w").concat("img/services/" + encodeURI(p.file) + " " + p.w + "w");
  return '<img src="' + base + '-480.jpg" srcset="' + set.join(", ") + '" width="' + p.w + '" height="' + p.h + '"' + attrs;
}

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
    return '<article class="slide" data-i="' + i + '" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + data.groups.length + ": " + esc(g.name) + '">' +
      slideImg(g.id) +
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

// Load the categories from the database (php/services.php), then build the cards
loadCatalog().then(buildSlider);
