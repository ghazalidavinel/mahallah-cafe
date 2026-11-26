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
const PAD = 900; /* terrain drawn past the world on every side */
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
function sunGombak(d) {
  const rad = Math.PI / 180,
    lat = 3.2516,
    lon = 101.735;
  const n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5),
    g = ((2 * Math.PI) / 365) * (n - 1);
  const eqt =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const dec =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const ha =
    Math.acos(
      Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) -
        Math.tan(lat * rad) * Math.tan(dec),
    ) / rad;
  const noon = 720 - 4 * lon - eqt + 480;
  return { rise: noon - 4 * ha, set: noon + 4 * ha };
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

let sceneMode = "auto";
try {
  sceneMode = localStorage.getItem("scene") || "auto";
} catch (e) {}
const SUN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
const MOON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.5 3a8.5 8.5 0 1 0 6.4 13.9A7.5 7.5 0 0 1 14.5 3z"/></svg>';
const sceneBtn = h("button", {
  class: "pill scene",
  onclick: () => {
    sceneMode = { auto: "day", day: "night", night: "auto" }[sceneMode];
    try {
      localStorage.setItem("scene", sceneMode);
    } catch (e) {}
    applyScene();
  },
});
const nowPill = h("div", { class: "pill now", "aria-label": "Legend" });
const fade = h("div", { id: "fade" });
let curScene = null;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function applyScene() {
  const now = nowMin(),
    sun = sunGombak(new Date());
  const autoSc = now >= sun.rise && now < sun.set ? "day" : "night",
    sc = sceneMode === "auto" ? autoSc : sceneMode;
  if (curScene && sc !== curScene && !reduced.matches) {
    fade.style.background = sc === "night" ? "#101c24" : "#fff7e6";
    fade.getAnimations().forEach((a) => a.cancel());
    fade.animate(
      [
        { opacity: 0 },
        { opacity: 0.9, offset: 0.45 },
        { opacity: 0.9, offset: 0.55 },
        { opacity: 0 },
      ],
      { duration: 1100, easing: "ease-in-out" },
    );
    setTimeout(() => {
      document.documentElement.dataset.scene = sc;
    }, 500);
  } else document.documentElement.dataset.scene = sc;
  curScene = sc;
  sceneBtn.innerHTML = (sc === "day" ? SUN : MOON) + "<span></span>";
  sceneBtn.querySelector("span").textContent =
    sceneMode === "auto"
      ? clockTxt(now) + ", Gombak"
      : sc === "day"
        ? "Day view"
        : "Night view";
  sceneBtn.setAttribute(
    "aria-label",
    (sceneMode === "auto"
      ? "Lighting follows the sun in Gombak, now " + sc
      : "Lighting fixed to " + sc) + ". Tap to change.",
  );
}
applyScene();

/* ---------- isometric building, lit by status ---------- */
const P = (x, y, z) =>
  [
    ((x - y) * 0.866 * 20).toFixed(1),
    (((x + y) * 0.5 - z) * 20).toFixed(1),
  ].join(",");
const poly = (pts, f) =>
  '<polygon points="' +
  pts.map((p) => P(...p)).join(" ") +
  '" style="fill:' +
  f +
  '"/>';
const hs = (a, b, c) => {
  const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return x - Math.floor(x);
};
const WIN = {
  open: ["var(--win-open)", "var(--win-open)"],
  closed: ["var(--win-closed)", "var(--win-closed-s)"],
};
function blk(x0, y0, w, d, hh, r, s, seed) {
  const q = (x, y, z) => [x0 + x, y0 + y, z],
    a = d / 2;
  let o = "",
    lit = "";
  o += poly([q(0, d, 0), q(w, d, 0), q(w, d, hh), q(0, d, hh)], "var(--wf)");
  o += poly([q(w, 0, 0), q(w, d, 0), q(w, d, hh), q(w, 0, hh)], "var(--ws)");
  o += poly(
    [q(0, d, 0), q(w, d, 0), q(w, d, 0.14), q(0, d, 0.14)],
    "var(--wpf)",
  );
  o += poly(
    [q(w, 0, 0), q(w, d, 0), q(w, d, 0.14), q(w, 0, 0.14)],
    "var(--wps)",
  );
  const nf = Math.max(1, Math.round(hh / 0.9));
  for (let f = 0; f < nf; f++) {
    for (let c = 0, k = Math.round(w / 0.7); c < k; c++) {
      const u0 = ((c + 0.25) / k) * w,
        u1 = ((c + 0.75) / k) * w,
        v0 = ((f + 0.3) / nf) * hh,
        v1 = ((f + 0.75) / nf) * hh,
        pts = [q(u0, d, v0), q(u1, d, v0), q(u1, d, v1), q(u0, d, v1)];
      o += poly(pts, WIN[s][0]);
      if (s === "open" && hs(seed, f, c) > 0.2) lit += poly(pts, "var(--lit)");
    }
    for (let c = 0, k = Math.round(d / 0.7); c < k; c++) {
      const u0 = ((c + 0.25) / k) * d,
        u1 = ((c + 0.75) / k) * d,
        v0 = ((f + 0.3) / nf) * hh,
        v1 = ((f + 0.75) / nf) * hh,
        pts = [q(w, u0, v0), q(w, u1, v0), q(w, u1, v1), q(w, u0, v1)];
      o += poly(pts, WIN[s][1]);
      if (s === "open" && hs(seed + 9, f, c) > 0.2)
        lit += poly(pts, "var(--lit-s)");
    }
  }
  if (lit) o += '<g class="lit" filter="url(#glow)">' + lit + "</g>";
  o += poly(
    [
      q(-0.15, d + 0.15, hh),
      q(w + 0.15, d + 0.15, hh),
      q(w - a, a, hh + r),
      q(a, a, hh + r),
    ],
    "var(--roof)",
  );
  o += poly(
    [q(w + 0.15, -0.1, hh), q(w + 0.15, d + 0.15, hh), q(w - a, a, hh + r)],
    "var(--roof-s)",
  );
  o += poly(
    [
      q(-0.15, d + 0.15, hh),
      q(w + 0.15, d + 0.15, hh),
      q(w + 0.15, d + 0.15, hh - 0.08),
      q(-0.15, d + 0.15, hh - 0.08),
    ],
    "var(--eave)",
  );
  return o;
}
function bsvg(i, s) {
  const ax = [0.1, 0.9, 1.5, 0.4, 1.1, 0.6, 1.7, 0.3, 1.3][i % 9],
    hh = 1.8 + (i % 2) * 0.9,
    w = 3 + (i % 3) * 0.3;
  let o =
    '<ellipse cx="14" cy="48" rx="60" ry="14" style="fill:var(--shadow)"/>';
  if (s === "open")
    o +=
      '<ellipse cx="18" cy="62" rx="74" ry="22" fill="url(#pool)" style="opacity:var(--pool-o)"/>';
  o += blk(0, 0, w, 1.6, hh, 0.9, s, i);
  o += blk(ax, 1.6, 1.5, 1.1, hh - 0.7, 0.55, s, i + 3);
  const door = [
    [ax + 0.35, 2.7, 0],
    [ax + 1.15, 2.7, 0],
    [ax + 1.15, 2.7, 0.72],
    [ax + 0.35, 2.7, 0.72],
  ];
  if (s === "closed") {
    o += poly(door, "var(--shutter)");
    for (let z = 0.1; z < 0.72; z += 0.1) {
      const a = P(ax + 0.35, 2.7, z).split(","),
        b = P(ax + 1.15, 2.7, z).split(",");
      o +=
        '<line x1="' +
        a[0] +
        '" y1="' +
        a[1] +
        '" x2="' +
        b[0] +
        '" y2="' +
        b[1] +
        '" style="stroke:var(--shutter-line)" stroke-width="1"/>';
    }
  } else
    o +=
      '<g class="lit" filter="url(#glow)">' + poly(door, "var(--lit)") + "</g>";
  return '<svg viewBox="-62 -62 134 130" aria-hidden="true">' + o + "</svg>";
}

/* ---------- world, with terrain running past every edge ---------- */
function bgSvg(Lc) {
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const W = Lc.W,
    H = Lc.H,
    X0 = -PAD,
    Y0 = -PAD,
    EW = W + 2 * PAD,
    EH = H + 2 * PAD;
  const rect = Object.keys(Z).map((k) => {
    const z = { ...Z[k], ...Lc.Z[k] },
      q = zsize(z);
    return { x: z.x - 50, y: z.y - 80, w: q.w + 100, h: q.h + 100 };
  });
  const R = Lc.road,
    bez = (t) => {
      const u = 1 - t,
        k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      return [0, 1, 2, 3].reduce(
        (a, i) => [a[0] + k[i] * R[i][0], a[1] + k[i] * R[i][1]],
        [0, 0],
      );
    };
  const [lx, ly, lk] = Lc.lake,
    [px, py, pw, ph] = Lc.park,
    rv = (Lc.riverY[0] + Lc.riverY[1]) / 2;
  const roadY = (x) => (x < 0 ? R[0][1] : x > W ? R[3][1] : null);
  const bad = (x, y) =>
    rect.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) ||
    (x >= 0 && x <= W
      ? y > Lc.band[0] && y < Lc.band[1]
      : Math.abs(y - roadY(x)) < 70) ||
    Math.abs(y - rv) < 45 ||
    (x - lx) ** 2 / (140 * lk) ** 2 + (y - ly) ** 2 / (95 * lk) ** 2 < 1 ||
    (x > px - 20 && x < px + pw + 20 && y > py - 20 && y < py + ph + 20);
  const road =
    "M" +
    X0 +
    " " +
    R[0][1] +
    " L" +
    R[0].join(" ") +
    " C" +
    R.slice(1)
      .map((p) => p.join(" "))
      .join(" ") +
    " L" +
    (W + PAD) +
    " " +
    R[3][1];
  const river =
    "M" +
    X0 +
    " " +
    Lc.riverY[0] +
    " L" +
    Lc.river.slice(1) +
    " L" +
    (W + PAD) +
    " " +
    Lc.riverY[1];
  let o =
    '<defs><radialGradient id="gnd" cx="50%" cy="46%" r="62%"><stop offset="0" style="stop-color:var(--g-lit)"/><stop offset=".5" style="stop-color:var(--g-base)"/><stop offset="1" style="stop-color:var(--g-edge)"/></radialGradient><pattern id="stp" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><rect width="28" height="14" style="fill:var(--park-a)"/><rect y="14" width="28" height="14" style="fill:var(--park-b)"/></pattern></defs>';
  o +=
    '<rect x="' +
    X0 +
    '" y="' +
    Y0 +
    '" width="' +
    EW +
    '" height="' +
    EH +
    '" fill="url(#gnd)"/>';
  o +=
    '<rect x="' +
    px +
    '" y="' +
    py +
    '" width="' +
    pw +
    '" height="' +
    ph +
    '" rx="6" fill="url(#stp)"/><rect x="' +
    px +
    '" y="' +
    py +
    '" width="' +
    pw +
    '" height="' +
    ph +
    '" rx="6" fill="none" style="stroke:var(--park-line)" stroke-opacity=".6" stroke-width="3"/>';
  o +=
    '<g transform="translate(' +
    lx +
    "," +
    ly +
    ") scale(" +
    lk +
    ') translate(-755,-175)"><path d="M650 150 C690 95 810 85 865 125 C905 170 855 250 785 258 C705 270 615 205 650 150Z" style="stroke:var(--river-edge);fill:var(--river)" stroke-opacity=".6" stroke-width="5"/><path d="M690 160 q40 -22 82 0 t74 -6 M700 200 q36 -18 70 2 t60 -4" style="stroke:var(--ripple)" fill="none" stroke-width="3" stroke-linecap="round" opacity=".4"/></g>';
  o +=
    '<path d="' +
    Lc.spurs +
    '" stroke-linecap="round" fill="none" style="stroke:var(--road)" stroke-width="24"/>';
  o +=
    '<path d="' +
    road +
    '" stroke-width="76" fill="none" style="stroke:var(--road)"/><path d="' +
    road +
    '" style="stroke:var(--dash)" stroke-opacity=".75" stroke-width="3" stroke-dasharray="30 24" fill="none"/>';
  o +=
    '<path d="' +
    river +
    '" stroke-width="34" fill="none" style="stroke:var(--river)"/>';
  const T = [];
  for (let i = 0; i < 420; i++) {
    const x = rnd() * W,
      y = 20 + rnd() * (H - 40),
      k = rnd(),
      sc = 0.8 + rnd() * 0.55;
    if (!bad(x, y)) T.push([x, y, k, sc]);
  }
  for (let i = 0; i < 1100; i++) {
    const x = X0 + rnd() * EW,
      y = Y0 + rnd() * EH,
      k = rnd(),
      sc = 0.8 + rnd() * 0.6;
    if ((x < -10 || x > W + 10 || y < 10 || y > H - 10) && !bad(x, y))
      T.push([x, y, k, sc]);
  }
  T.sort((a, b) => a[1] - b[1]).forEach(([x, y, k, sc]) => {
    const t =
      "translate(" +
      x.toFixed(0) +
      "," +
      y.toFixed(0) +
      ") scale(" +
      sc.toFixed(2) +
      ")";
    o +=
      k < 0.35
        ? '<g transform="' +
          t +
          '"><ellipse cx="4" cy="2" rx="9" ry="2.5" style="fill:var(--shadow)"/><rect x="-1.5" y="-22" width="3" height="22" style="fill:var(--trunk)"/><path d="M0 -22 q-12 -8 -17 5 M0 -22 q12 -8 17 5 M0 -22 q-5 -15 -13 -12 M0 -22 q5 -15 13 -12 M0 -22 v-9" style="stroke:var(--palm)" stroke-width="4" fill="none" stroke-linecap="round"/></g>'
        : '<g transform="' +
          t +
          '"><ellipse cx="5" cy="2" rx="11" ry="3" style="fill:var(--shadow)"/><rect x="-1.5" y="-10" width="3" height="11" style="fill:var(--trunk)"/><circle cy="-17" r="11" style="fill:var(' +
          (k < 0.7 ? "--tree-a" : "--tree-b") +
          ')"/><circle cx="-4" cy="-20" r="5" style="fill:var(--tree-hi)"/></g>';
  });
  const lamp = (x, y) =>
    '<g transform="translate(' +
    x.toFixed(0) +
    "," +
    (y - 50).toFixed(0) +
    ')"><circle cy="-32" r="14" style="fill:var(--bulb);opacity:var(--halo-o)"/><rect x="-1.5" y="-30" width="3" height="30" style="fill:var(--post)"/><circle cy="-32" r="4.5" style="fill:var(--bulb);stroke:var(--post)" stroke-width="2"/></g>';
  for (let t = 0.05; t < 1; t += 0.09) {
    const [x, y] = bez(t);
    o += lamp(x, y);
  }
  for (let x = -120; x > X0; x -= 125) o += lamp(x, R[0][1]);
  for (let x = W + 120; x < W + PAD; x += 125) o += lamp(x, R[3][1]);
  return (
    '<svg id="bg" style="left:' +
    X0 +
    "px;top:" +
    Y0 +
    "px;width:" +
    EW +
    "px;height:" +
    EH +
    'px" viewBox="' +
    X0 +
    " " +
    Y0 +
    " " +
    EW +
    " " +
    EH +
    '" aria-hidden="true">' +
    o +
    "</svg>"
  );
}
const root = document.getElementById("root");
root.insertAdjacentHTML(
  "beforeend",
  '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><radialGradient id="pool"><stop offset="0" style="stop-color:var(--lamp)" stop-opacity=".9"/><stop offset="1" style="stop-color:var(--lamp)" stop-opacity="0"/></radialGradient></defs></svg>',
);
const world = h("div", { id: "world" });
const pos = {},
  zpos = {};
let LK = null;
const layoutKey = () => (innerWidth / innerHeight < 0.85 ? "port" : "land");
function buildWorld() {
  LK = layoutKey();
  const Lc = L[LK];
  world.style.width = Lc.W + "px";
  world.style.height = Lc.H + "px";
  world.innerHTML = bgSvg(Lc);
  Object.keys(Z).forEach((key) => {
    const z = { ...Z[key], ...Lc.Z[key] },
      list = CAFES.filter((c) => c.g === z.g);
    const { w: zw, h: zh } = zsize(z);
    zpos[key] = { x: z.x, y: z.y - 120, w: zw, h: zh + 120 };
    const el = h(
      "div",
      {
        class: "zone",
        style:
          "left:" +
          z.x +
          "px;top:" +
          z.y +
          "px;width:" +
          zw +
          "px;height:" +
          zh +
          "px",
        onclick: () => {
          if (cur.v === "home") nav(key);
        },
      },
      h("div", { class: "sign" }, h("b", {}, z.t)),
    );
    list.forEach((c, i) => {
      const r = Math.floor(i / z.c),
        col = i % z.c,
        lx = 30 + col * 165 + (r % 2) * 40,
        ly = 28 + r * 110;
      pos[c.id] = { x: z.x + lx, y: z.y + ly, w: 130, h: 125 };
      const nm = h(
        "div",
        {
          class: "nm",
          style: "left:" + (lx + 65) + "px;top:" + (ly + 112) + "px",
        },
        "Mahallah " + c.m,
        h("span", { class: "s-" + ST }, ST === "open" ? "Open now" : "Closed"),
      );
      const b = h("div", {
        class: "bld",
        style:
          "left:" + lx + "px;top:" + ly + "px;z-index:" + (r + 1) + ";--i:" + i,
        tabindex: "0",
        role: "button",
        "aria-label":
          "Mahallah " + c.m + " café, " + (ST === "open" ? "open" : "closed"),
        onkeydown: (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.currentTarget.click();
          }
        },
        onclick: (e) => {
          e.stopPropagation();
          nav(cur.v === "home" ? key : "cafe-" + c.id);
        },
      });
      b.innerHTML = bsvg(i + r, ST);
      el.append(b, nm);
    });
    world.append(el);
  });
}
const inter = h("div", { id: "inter" });
const back = h(
  "button",
  {
    class: "pill back",
    onclick: () => nav(cur.v === "cafe" ? zoneOf(cur.c) : "home"),
  },
  "Back",
);
const ttl = h("span", { class: "pill ttl" }, "");
const hud = h("div", { class: "hud" }, back, ttl, nowPill, sceneBtn);
const dock = h("div", { class: "dock" });
root.append(world, h("div", { class: "vig" }), inter, fade, hud, dock);
const zoneOf = (c) => Object.keys(Z).find((k) => Z[k].g === c.g);
function renderNow() {
  nowPill.replaceChildren(
    h("span", {}, h("i", { class: "win open" }), "Open"),
    h("span", {}, h("i", { class: "win closed" }), "Closed"),
  );
}

/* ---------- camera + routing ---------- */
function cam(r) {
  const vw = innerWidth,
    vh = innerHeight,
    top = hud.offsetHeight + 8,
    Lc = L[LK];
  let s, cx, cy;
  if (!r) {
    s = Math.min(vw / Lc.W, (vh - top) / Lc.H) * 0.98;
    cx = Lc.W / 2;
    cy = Lc.H / 2 - top / 2 / s;
  } else if (r.w < 200) {
    s = Math.min((vw * 0.9) / r.w, (vh * 0.72) / r.h, 3.4);
    cx = r.x + r.w / 2;
    cy = r.y + r.h / 2 + 10;
  } else {
    s = Math.min((vw * 0.92) / r.w, ((vh - top - 16) * 0.94) / r.h, 3.6);
    cx = r.x + r.w / 2;
    cy = r.y + r.h / 2 - top / 2 / s;
  }
  world.style.transform =
    "translate(" +
    (vw / 2 - s * cx) +
    "px," +
    (vh / 2 - s * cy) +
    "px) scale(" +
    s +
    ")";
  world.style.setProperty("--s", s);
}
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
function nav(k) {
  location.hash = k;
}
function route() {
  const k = location.hash.slice(1),
    c = k.startsWith("cafe-") ? CAFES.find((x) => x.id === k.slice(5)) : null;
  const prev = cur.v;
  cur = c ? { v: "cafe", c } : Z[k] ? { v: "zone", z: k } : { v: "home" };
  world.style.transition =
    cur.v === "cafe"
      ? "transform .95s cubic-bezier(.55,0,.25,1)"
      : prev === "cafe"
        ? "transform 1s cubic-bezier(.3,0,.2,1) .2s"
        : "transform 1.1s cubic-bezier(.65,0,.25,1)";
  document.body.className = "v-" + cur.v;
  if (cur.v === "cafe") {
    ttl.textContent = "Mahallah " + c.m + " café";
    cam(pos[c.id]);
    openRoom(c, true);
  } else {
    inter.classList.remove("show");
    dock.replaceChildren();
    ttl.textContent =
      cur.v === "zone" ? "Pick a café" : "Mahallah cafés, IIUM Gombak";
    cam(cur.v === "zone" ? zpos[cur.z] : null);
  }
}
const recam = () => {
  cam(cur.v === "cafe" ? pos[cur.c.id] : cur.v === "zone" ? zpos[cur.z] : null);
  if (cur.v === "cafe") roomFit();
};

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
    '"><b></b><small></small></div><p class="hh"></p><p class="cd"></p></div><div class="board infb"><h3>Notice board</h3><div class="note a"></div><div class="note n2 b"></div></div></div><div class="f lw"></div><div class="f rw"></div><div class="f fl"></div><div class="f ce"></div><div class="counter"><div class="ct"><i class="tray"></i><i class="tray"></i><i class="tray"></i><i class="tray"></i></div><div class="cf"></div></div></div></div></div>';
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

/* ---------- clock tick: lighting, opening hours, countdowns ---------- */
function tick() {
  applyScene();
  const st = statusAt(nowMin());
  if (st !== ST) {
    ST = st;
    document.documentElement.classList.add("noanim");
    buildWorld();
    recam();
    if (cur.v === "cafe") openRoom(cur.c, false);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document.documentElement.classList.remove("noanim"),
      ),
    );
  }
  renderNow();
  document.querySelectorAll(".cd").forEach((e) => {
    e.textContent = countdown();
  });
}

document.documentElement.classList.add("noanim");
renderNow();
buildWorld();
route();
requestAnimationFrame(() =>
  requestAnimationFrame(() =>
    document.documentElement.classList.remove("noanim"),
  ),
);
addEventListener("hashchange", route);
document.documentElement.classList.add("intro");
setTimeout(() => document.documentElement.classList.remove("intro"), 4500);
setInterval(tick, 30000);
let rz;
addEventListener("resize", () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (layoutKey() !== LK) {
      document.documentElement.classList.add("noanim");
      buildWorld();
      recam();
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document.documentElement.classList.remove("noanim"),
        ),
      );
    } else recam();
  }, 120);
});
