/* app.js: data, Gombak time, HUD, routing and café interiors. The 3D campus lives in world.js. */
const root = document.getElementById("root");
/* ---------- data ---------- */
const CAFES = [
  ["Uthman", "M"],
  ["Faruq", "M"],
  ["Siddiq", "M"],
  ["Bilal", "M"],
  ["Ali", "M"],
  ["Zubair", "M"],
  ["Safiyyah", "F"],
  ["Aminah", "F"],
  ["Asiah", "F"],
  ["Asma’", "F"],
  ["Hafsa", "F"],
  ["Halimah", "F"],
  ["Maryam", "F"],
  ["Nusaibah", "F"],
  ["Sumayyah", "F"],
  ["Ruqayyah", "X"],
  ["Salahuddin", "X"],
].map(([m, g]) => ({ id: m.toLowerCase().replace(/\W/g, ""), m, g }));
const Z = {
  male: { g: "M", t: "Male mahallahs" },
  female: { g: "F", t: "Female mahallahs" },
  mixed: { g: "X", t: "Mixed mahallahs" },
};
const GENDER = { M: "male", F: "female", X: "mixed" };
const OPEN_AT = 7 * 60 + 30,
  CLOSE_AT = 22 * 60; /* 7:30 AM to 10:00 PM, every day */
const HOURS_TXT = "7:30 AM – 10:00 PM";
const L = {
  land: {
    W: 1500,
    H: 1000,
    Z: {
      male: { x: 100, y: 130, c: 3 },
      female: { x: 840, y: 130, c: 3 },
      mixed: { x: 520, y: 750, c: 2 },
    },
    road: [
      [-20, 600],
      [400, 560],
      [1000, 660],
      [1520, 590],
    ],
    band: [530, 695],
    spurs: "M390 420 L410 580 M1120 545 L1100 640 M700 735 L700 650",
    lake: [755, 175, 1],
    park: [980, 710, 440, 120],
    mosque: [290, 742, 1.5],
    zebra: [408, 1105, 700],
    river: "M-20 975 C300 955 560 995 840 972 S1300 955 1520 985",
    riverY: [975, 985],
  },
  port: {
    W: 1000,
    H: 1500,
    Z: {
      male: { x: 60, y: 170, c: 2 },
      female: { x: 545, y: 170, c: 2 },
      mixed: { x: 300, y: 1100, c: 2 },
    },
    road: [
      [-20, 905],
      [300, 875],
      [700, 955],
      [1020, 900],
    ],
    band: [840, 975],
    spurs: "M500 250 L500 880 M760 820 L755 900",
    lake: [255, 735, 0.85],
    park: [560, 1300, 380, 110],
    mosque: [150, 1075, 1.35],
    zebra: [500, 757],
    river: "M-20 1475 C200 1455 420 1495 620 1472 S880 1455 1020 1485",
    riverY: [1475, 1485],
  },
};
const zsize = (z) => {
  const n = CAFES.filter((c) => c.g === z.g).length,
    rows = Math.ceil(n / z.c);
  return {
    w: 60 + (z.c - 1) * 165 + 130 + 40,
    h: 28 + (rows - 1) * 110 + 125 + 34,
  };
};
const tz = { timeZone: "Asia/Kuala_Lumpur" };
const SIGN = {
  open: ["OPEN", "Come on in"],
  closed: ["CLOSED", "See you at 7:30 AM"],
};
let cur = { v: "home" };

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === "class") e.className = attrs[k];
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), attrs[k]);
    else e.setAttribute(k, attrs[k]);
  }
  kids
    .flat()
    .forEach(
      (x) => x != null && e.append(x.nodeType ? x : document.createTextNode(x)),
    );
  return e;
}

/* ---------- Gombak time, sun and opening hours ---------- */
function nowMin() {
  const p = new Intl.DateTimeFormat("en-GB", {
    ...tz,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  return (
    +p.find((x) => x.type === "hour").value * 60 +
    +p.find((x) => x.type === "minute").value
  );
}
const clockTxt = (m) => {
  const hh = Math.floor(m / 60) % 24,
    mm = Math.round(m % 60);
  return (
    ((hh + 11) % 12) +
    1 +
    ":" +
    String(mm).padStart(2, "0") +
    (hh < 12 ? " am" : " pm")
  );
};
const statusAt = (m) => (m >= OPEN_AT && m < CLOSE_AT ? "open" : "closed");
const untilChange = (m) =>
  statusAt(m) === "open"
    ? CLOSE_AT - m
    : m < OPEN_AT
      ? OPEN_AT - m
      : 1440 - m + OPEN_AT;
const dur = (m) =>
  m >= 60
    ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "")
    : m + " min";
let ST = statusAt(nowMin());
const statusLine = () => (ST === "open" ? "Open" : "Closed");
const countdown = () =>
  (ST === "open" ? "Closes in " : "Opens in ") + dur(untilChange(nowMin()));

/* sun position over Gombak (elevation and compass azimuth, degrees) */
function sunPos(d) {
  const r = Math.PI / 180,
    lat = 3.2516 * r,
    lon = 101.735;
  const n = d.getTime() / 864e5 + 2440587.5 - 2451545;
  const Lm = (280.46 + 0.9856474 * n) % 360,
    g = ((357.528 + 0.9856003 * n) % 360) * r;
  const lam = (Lm + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r,
    eps = (23.439 - 4e-7 * n) * r;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)),
    dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (((18.697374558 + 24.06570982441908 * n) % 24) + 24) % 24,
    ha = (gmst * 15 + lon) * r - ra;
  const el = Math.asin(
    Math.sin(lat) * Math.sin(dec) +
      Math.cos(lat) * Math.cos(dec) * Math.cos(ha),
  );
  const az = Math.atan2(
    -Math.sin(ha),
    Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha),
  );
  return { e: el / r, a: (az / r + 360) % 360 };
}

/* ---------- lighting modes: real Gombak sun, or a fixed sunrise / day / sunset / night ---------- */
const MODES = ["auto", "sunrise", "day", "sunset", "night"];
const FIXED = {
  sunrise: { e: 4.6, a: 111 },
  day: { e: 58, a: 150 },
  sunset: { e: 4.6, a: 249 },
  night: { e: -24, a: 255 },
};
const MODE_TXT = {
  sunrise: "Sunrise view",
  day: "Day view",
  sunset: "Sunset view",
  night: "Night view",
};
let sceneMode = "auto";
try {
  sceneMode = localStorage.getItem("scene") || "auto";
} catch (e) {}
if (!MODES.includes(sceneMode)) sceneMode = "auto";
const SUN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
const MOON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.5 3a8.5 8.5 0 1 0 6.4 13.9A7.5 7.5 0 0 1 14.5 3z"/></svg>';
const HORIZON = (up) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 18h19M5.5 21h13"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 9.5v-6' +
  (up ? "M9.4 6 12 3.5 14.6 6" : "M9.4 7 12 9.5 14.6 7") +
  '"/><path d="M4.2 13.2l1.4.8M19.8 13.2l-1.4.8"/></svg>';
const ICON = {
  sunrise: HORIZON(true),
  day: SUN,
  sunset: HORIZON(false),
  night: MOON,
};
const sceneBtn = h("button", {
  class: "pill scene",
  onclick: () => {
    sceneMode = MODES[(MODES.indexOf(sceneMode) + 1) % MODES.length];
    try {
      localStorage.setItem("scene", sceneMode);
    } catch (e) {}
    applyScene(false);
  },
});
const nowPill = h("div", { class: "key now", "aria-label": "Legend" });
let W3 = null;
function sunNow() {
  return sceneMode === "auto" ? sunPos(new Date()) : FIXED[sceneMode];
}
function applyScene(instant) {
  const now = nowMin(),
    s = sunNow();
  document.documentElement.dataset.scene = s.e < -4 ? "night" : "day";
  if (W3) W3.setSun(s.e, s.a, instant);
  const ha = (((now / 60) % 12) * 30 * Math.PI) / 180,
    ma = ((now % 60) * 6 * Math.PI) / 180;
  const dial =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fbfaf3"/><path d="M12 3v1.6M12 19.4V21M3 12h1.6M19.4 12H21" stroke="#0e3b2a" stroke-width="1.4" stroke-linecap="round"/><line x1="12" y1="12" x2="' +
    (12 + 5 * Math.sin(ha)).toFixed(2) +
    '" y2="' +
    (12 - 5 * Math.cos(ha)).toFixed(2) +
    '" stroke="#0e3b2a" stroke-width="2.2" stroke-linecap="round"/><line x1="12" y1="12" x2="' +
    (12 + 7.6 * Math.sin(ma)).toFixed(2) +
    '" y2="' +
    (12 - 7.6 * Math.cos(ma)).toFixed(2) +
    '" stroke="#0e3b2a" stroke-width="1.5" stroke-linecap="round"/></svg>';
  sceneBtn.innerHTML =
    (sceneMode === "auto" ? dial : ICON[sceneMode]) + "<span></span>";
  sceneBtn.querySelector("span").textContent =
    sceneMode === "auto" ? clockTxt(now) + ", Gombak" : MODE_TXT[sceneMode];
  sceneBtn.setAttribute(
    "aria-label",
    (sceneMode === "auto"
      ? "Lighting follows the sun in Gombak"
      : MODE_TXT[sceneMode]) +
      ". Tap for " +
      (
        MODE_TXT[MODES[(MODES.indexOf(sceneMode) + 1) % MODES.length]] ||
        "live Gombak lighting"
      ).toLowerCase() +
      ".",
  );
}

/* ---------- page furniture ---------- */
const stage = h("div", { id: "stage" });
const labels = h("div", { id: "labels" });
const inter = h("div", { id: "inter" });
const back = h(
  "button",
  {
    class: "pill back",
    onclick: () => nav(cur.v === "cafe" ? zoneOf(cur.c) : "home"),
  },
  "Back",
);
back.insertAdjacentHTML(
  "afterbegin",
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);
const ttl = h("span", { class: "pill ttl" }, "");
const hud = h("div", { class: "hud" }, back, ttl, nowPill, sceneBtn);
const dock = h("div", { class: "dock" });
const load = h(
  "div",
  { id: "load", role: "status" },
  h("div", { class: "pill" }, "Loading the campus"),
);
root.append(stage, labels, inter, hud, dock, load);
const zoneOf = (c) => Object.keys(Z).find((k) => Z[k].g === c.g);
function renderNow() {
  nowPill.replaceChildren(
    h("span", {}, h("i", { class: "win open" }), "Open"),
    h("span", {}, h("i", { class: "win closed" }), "Closed"),
  );
}
const layoutKey = () => (innerWidth / innerHeight < 0.85 ? "port" : "land");
let LK = null;

/* scale the room so its walls, floor and ceiling always cover the screen, offset around the HUD and the info sheet */
function roomFit() {
  const vp = inter.querySelector(".vp");
  if (!vp) return;
  const vw = innerWidth,
    vh = innerHeight,
    tall = vw / vh < 1.15,
    G = tall ? { W: 600, H: 1000 } : { W: 900, H: 520 };
  inter.classList.toggle("tall", tall);
  const top = hud.offsetHeight + 8,
    shown = getComputedStyle(dock).display !== "none" && dock.childElementCount,
    dr = dock.getBoundingClientRect();
  let dx = 0,
    dy = top / 2;
  if (shown && dr.height > vh * 0.6) {
    dx = -(dr.width + 12) / 2;
    dy = top / 2;
  } else if (shown) dy = (top - dr.height) / 2;
  vp.style.inset = dy + "px " + -dx + "px " + -dy + "px " + dx + "px";
  const near = 1300 / (1300 - 350);
  const k =
    Math.max(
      (vw + 2 * Math.abs(dx)) / (near * G.W),
      (vh + 2 * Math.abs(dy)) / (near * G.H),
    ) * 1.05;
  document.documentElement.style.setProperty("--k", k.toFixed(4));
}

/* ---------- routing: home → zone → café ---------- */
function nav(k) {
  location.hash = CAFES.some((c) => c.id === k) ? "cafe-" + k : k;
}
let roomT = 0,
  pauseT = 0;
function route() {
  const k = location.hash.slice(1),
    c = k.startsWith("cafe-") ? CAFES.find((x) => x.id === k.slice(5)) : null;
  const prev = cur.v;
  cur = c ? { v: "cafe", c } : Z[k] ? { v: "zone", z: k } : { v: "home" };
  document.body.className = "v-" + cur.v;
  clearTimeout(roomT);
  clearTimeout(pauseT);
  if (W3) W3.setPaused(false);
  if (cur.v === "cafe") {
    ttl.textContent = "Mahallah " + c.m + " café";
    if (W3) W3.view("cafe", c.id, prev === "cafe");
    roomT = setTimeout(
      () => openRoom(c, true),
      prev === "cafe" || !W3 ? 0 : 820,
    );
    pauseT = setTimeout(() => {
      if (cur.v === "cafe" && W3) W3.setPaused(true);
    }, 2500);
  } else {
    inter.classList.remove("show");
    dock.replaceChildren();
    ttl.textContent =
      cur.v === "zone" ? "Pick a café" : "Mahallah cafés, IIUM Gombak";
    if (W3) W3.view(cur.v, cur.z, false);
  }
}

/* ---------- interior ---------- */
const PLANT =
  '<path d="M30 62C10 42 8 20 14 6c12 12 16 30 16 56zM30 62c20-20 22-42 16-56-12 12-16 30-16 56z" fill="#3f7a4a"/><path d="M14 66h32l-5 28H19z" fill="#8a6a4c"/>';
function openRoom(c, animate) {
  const s = ST,
    keep = !animate && inter.classList.contains("show");
  inter.className = "st-" + s + (keep ? " show" : "");
  inter.innerHTML =
    '<div class="stage"><div class="vp"><div class="room"><div class="f rback"><div class="dado"></div><i class="tube t1"></i><i class="tube t2"></i><div class="clock"><i class="hh2" style="height:22px"></i><i class="mm" style="height:32px"></i></div><svg class="plant" style="left:8px" viewBox="0 0 60 96">' +
    PLANT +
    '</svg><svg class="plant" style="right:8px" viewBox="0 0 60 96">' +
    PLANT +
    '</svg><div class="lbox"></div><div class="board hrsb"><h3>Opening hours</h3><div class="hang ' +
    s +
    '"><b></b><small></small></div><p class="hh"></p><p class="cd"></p></div><div class="board infb"><h3>Notice board</h3><div class="note a"></div><div class="note n2 b"></div></div></div><div class="f lw"></div><div class="f rw"></div><div class="f fl"></div><div class="f ce"><div class="fan"><svg viewBox="-60 -60 120 120"><g class="blades"><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z"/><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z" transform="rotate(120)"/><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z" transform="rotate(240)"/></g><circle r="9" fill="#e9e4d8" stroke="#9a9384" stroke-width="2"/></svg></div><div class="fan"><svg viewBox="-60 -60 120 120"><g class="blades"><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z"/><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z" transform="rotate(120)"/><path d="M-4 -6 C-10 -30 -6 -52 0 -54 C6 -52 10 -30 4 -6Z" transform="rotate(240)"/></g><circle r="9" fill="#e9e4d8" stroke="#9a9384" stroke-width="2"/></svg></div></div><div class="counter"><div class="ct"><i class="tray"></i><i class="tray"></i><i class="tray"></i><i class="tray"></i></div><div class="cf"></div><div class="isteam"><b></b><b></b><b></b><b></b></div></div></div></div></div>';
  const q = (x) => inter.querySelector(x);
  q(".lbox").textContent = "Mahallah " + c.m + " café";
  const m = nowMin();
  q(".hh2").style.transform = "rotate(" + ((m / 60) % 12) * 30 + "deg)";
  q(".mm").style.transform = "rotate(" + (m % 60) * 6 + "deg)";
  q(".hang b").textContent = SIGN[s][0];
  q(".hang small").textContent = SIGN[s][1];
  q(".hh").textContent = "Every day, " + HOURS_TXT;
  q(".cd").textContent = countdown();
  q(".a").textContent =
    s === "open"
      ? "Kitchen is serving. Closing at 10:00 PM."
      : "Closed for the night. Back at 7:30 AM.";
  q(".b").textContent =
    "Mahallah " + c.m + " is a " + GENDER[c.g] + " mahallah.";
  dock.replaceChildren(
    h(
      "div",
      { class: "info" },
      h(
        "div",
        { class: "ihang " + s },
        h("b", {}, SIGN[s][0]),
        h("small", {}, SIGN[s][1]),
      ),
      h(
        "div",
        { class: "itext" },
        h("p", { class: "big" }, "Every day, " + HOURS_TXT),
        h("p", { class: "cd" }, countdown()),
        h(
          "p",
          { class: "sub" },
          "Mahallah " + c.m + ", " + GENDER[c.g] + " mahallah",
        ),
      ),
    ),
  );
  roomFit();
  if (!keep) {
    void inter.offsetWidth;
    inter.classList.add("show");
  }
}

/* ---------- clock tick: sun, opening hours, countdowns ---------- */
function tick() {
  applyScene(false);
  const st = statusAt(nowMin());
  if (st !== ST) {
    ST = st;
    if (W3) W3.setStatus(ST);
    if (cur.v === "cafe") openRoom(cur.c, false);
  }
  renderNow();
  document.querySelectorAll(".cd").forEach((e) => {
    e.textContent = countdown();
  });
}

/* ---------- start ---------- */
renderNow();
applyScene(true);
route();
addEventListener("hashchange", route);
setInterval(tick, 30000);
let rz;
addEventListener("resize", () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (W3 && layoutKey() !== LK) {
      LK = layoutKey();
      W3.build(LK);
      W3.setStatus(ST);
      applyScene(true);
      W3.view(cur.v, cur.v === "cafe" ? cur.c.id : cur.z, true);
    }
    if (cur.v === "cafe") roomFit();
  }, 150);
});

const insets = () => ({
  t: hud.getBoundingClientRect().bottom + 14,
  b: 18,
  l: 14,
  r: 14,
});
import("./world.js")
  .then(async ({ createWorld }) => {
    const w = await createWorld({
      mount: stage,
      labels,
      CAFES,
      Z,
      L,
      zsize,
      nav,
      insets,
    });
    LK = layoutKey();
    w.build(LK);
    w.setStatus(ST);
    W3 = w;
    applyScene(true);
    W3.view(cur.v, cur.v === "cafe" ? cur.c.id : cur.z, true);
    if (cur.v === "cafe") W3.setPaused(true);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        load.classList.add("done");
        document.documentElement.classList.add("intro");
        setTimeout(
          () => document.documentElement.classList.remove("intro"),
          2500,
        );
      }),
    );
  })
  .catch((err) => {
    console.error(err);
    load.replaceChildren(
      h(
        "div",
        { class: "key fail" },
        h("b", {}, "The 3D campus could not start here."),
        h(
          "span",
          {},
          "Your browser needs WebGL 2. Opening hours: every day, " +
            HOURS_TXT +
            ". Right now: " +
            statusLine() +
            ".",
        ),
      ),
    );
  });
