// Gallery: photos scattered on a desk. Drag them around, click one to enlarge it,
// click it again to put it back. Needs GSAP + Draggable + InertiaPlugin (loaded in gallery.html).

// 1. Your photos. Change the captions to describe each picture.
const GALLERY = [
  { src: "img/gallery/1.jpeg", caption: "Photo 1" },
  { src: "img/gallery/2.jpeg", caption: "Photo 2" },
  { src: "img/gallery/3.jpeg", caption: "Photo 3" },
  { src: "img/gallery/4.jpeg", caption: "Photo 4" },
  { src: "img/gallery/5.jpeg", caption: "Photo 5" },
  { src: "img/gallery/6.jpeg", caption: "Photo 6" },
  { src: "img/gallery/7.jpeg", caption: "Photo 7" },
  { src: "img/gallery/8.jpeg", caption: "Photo 8" }
];

gsap.registerPlugin(Draggable, InertiaPlugin);

const board = document.getElementById("photos");
let active = null; // the photo that is enlarged right now

// A whole random number between min and max
function random(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// 2. Put one white photo frame on the desk for each picture
function buildPhotos() {
  board.innerHTML = GALLERY.map((p, i) =>
    '<div class="drag" data-i="' + i + '"><figure class="spin">' +
    '<img src="' + esc(p.src) + '" alt="' + esc(p.caption) + '">' +
    '<figcaption>' + esc(p.caption) + '</figcaption></figure></div>').join("");
}

// 3. Throw the photos across the desk at random places and angles
function scatterPhotos() {
  const drags = [...board.querySelectorAll(".drag")];
  const w = board.offsetWidth, h = board.offsetHeight;

  drags.slice().reverse().forEach((el, index) => {
    gsap.to(el, { duration: .5, delay: index * .1, x: random(-w / 3, w / 3), y: random(-h / 3, h / 3) });
    gsap.to(el.querySelector(".spin"), { duration: .5, delay: index * .1, rotation: random(-30, 30) });
  });

  // Let each photo be dragged (and thrown) inside the desk
  Draggable.create(drags, {
    type: "x,y",
    bounds: board,
    inertia: true,
    edgeResistance: 0,
    zIndexBoost: false,
    onClick: function () { toggle(this.target); },
    onDrag: function () { if (active === this.target) putBack(this.target, false); }
  });
}

// 4. Enlarge a photo in the middle of the desk
function enlarge(el) {
  if (active) putBack(active, true);
  const spin = el.querySelector(".spin");
  el.dataset.x = gsap.getProperty(el, "x");      // remember where it was
  el.dataset.y = gsap.getProperty(el, "y");
  el.dataset.r = gsap.getProperty(spin, "rotation");
  board.appendChild(el);                         // bring it on top of the others
  gsap.to(el, { duration: .2, scale: 2, x: 0, y: 0 });
  gsap.to(spin, { duration: .2, rotation: 0 });
  el.classList.add("active");
  active = el;
}

// 5. Put an enlarged photo back where it was (or just shrink it while dragging)
function putBack(el, toOldPlace) {
  const move = { duration: .2, scale: 1 };
  if (toOldPlace) { move.x = Number(el.dataset.x); move.y = Number(el.dataset.y); }
  gsap.to(el, move);
  if (toOldPlace) gsap.to(el.querySelector(".spin"), { duration: .2, rotation: Number(el.dataset.r) });
  el.classList.remove("active");
  active = null;
}

function toggle(el) {
  if (active === el) putBack(el, true); else enlarge(el);
}

buildPhotos();
scatterPhotos();