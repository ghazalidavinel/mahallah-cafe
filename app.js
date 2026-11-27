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
const PAD = 900;
const ROOF = [
  ["var(--roof)", "var(--roof-s)"],
  ["var(--roof2)", "var(--roof2-s)"],
  ["var(--roof3)", "var(--roof3-s)"],
]; /* terrain drawn past the world on every side */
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
const nowPill = h("div", { class: "key now", "aria-label": "Legend" });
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
    (sceneMode === "auto" ? dial : sc === "day" ? SUN : MOON) + "<span></span>";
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
function blk(x0, y0, w, d, hh, r, s, seed, rf = 0) {
  const RF = ROOF[rf];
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
    RF[0],
  );
  o += poly(
    [q(w + 0.15, -0.1, hh), q(w + 0.15, d + 0.15, hh), q(w - a, a, hh + r)],
    RF[1],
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
    w = 3 + (i % 3) * 0.3,
    rf = [0, 1, 0, 2, 1, 0, 2, 0, 1][i % 9];
  let o =
    '<ellipse cx="14" cy="48" rx="60" ry="14" style="fill:var(--shadow)"/>';
  if (s === "open")
    o +=
      '<ellipse cx="18" cy="62" rx="74" ry="22" fill="url(#pool)" style="opacity:var(--pool-o)"/>';
  o += blk(0, 0, w, 1.6, hh, 0.9, s, i, rf);
  o += blk(ax, 1.6, 1.5, 1.1, hh - 0.7, 0.55, s, i + 3, rf);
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
  /* striped café awning over the door */
  const xa = ax + 0.22,
    xb = ax + 1.28;
  o += poly(
    [
      [xa, 2.7, 1],
      [xb, 2.7, 1],
      [xb, 2.7, 0.86],
      [xa, 2.7, 0.86],
    ],
    "rgba(0,0,0,.16)",
  );
  for (let j = 0; j < 6; j++) {
    const x0 = xa + (j * (xb - xa)) / 6,
      x1 = x0 + (xb - xa) / 6,
      col = j % 2 ? "var(--aw-a)" : "var(--aw-b)";
    o += poly(
      [
        [x0, 2.7, 1],
        [x1, 2.7, 1],
        [x1, 3.04, 0.8],
        [x0, 3.04, 0.8],
      ],
      col,
    );
    o += poly(
      [
        [x0, 3.04, 0.8],
        [x1, 3.04, 0.8],
        [x1, 3.04, 0.7],
        [x0, 3.04, 0.7],
      ],
      col,
    );
  }
  /* outdoor tables with parasols while open */
  if (s === "open")
    [
      [ax + 1.85, 3.4],
      [ax - 0.25, 3.3],
    ].forEach(([x, y]) => {
      const [gx, gy] = P(x, y, 0).split(",").map(Number),
        [tx, ty] = P(x, y, 0.36).split(",").map(Number),
        [cx, cy] = P(x, y, 0.9).split(",").map(Number);
      o +=
        '<ellipse cx="' +
        (gx + 5) +
        '" cy="' +
        (gy + 2) +
        '" rx="12" ry="4.5" style="fill:var(--shadow)"/>';
      o +=
        '<rect x="' +
        (tx - 9) +
        '" y="' +
        (ty + 1) +
        '" width="4" height="5" rx="1" fill="#8a6a4c"/><rect x="' +
        (tx + 5) +
        '" y="' +
        (ty + 1) +
        '" width="4" height="5" rx="1" fill="#8a6a4c"/>';
      o +=
        '<line x1="' +
        gx +
        '" y1="' +
        gy +
        '" x2="' +
        cx +
        '" y2="' +
        cy +
        '" stroke="#6b5a45" stroke-width="1.4"/>';
      o +=
        '<ellipse cx="' +
        tx +
        '" cy="' +
        ty +
        '" rx="5.5" ry="2.6" fill="#ece5d5"/>';
      o +=
        '<polygon points="' +
        (cx - 12) +
        "," +
        cy +
        " " +
        (cx + 12) +
        "," +
        cy +
        " " +
        cx +
        "," +
        (cy - 7) +
        '" style="fill:var(--aw-b)"/><path d="M' +
        (cx - 12) +
        " " +
        cy +
        " Q" +
        cx +
        " " +
        (cy + 6) +
        " " +
        (cx + 12) +
        " " +
        cy +
        ' Z" style="fill:var(--aw-a)"/>';
    });
  return '<svg viewBox="-62 -62 134 130" aria-hidden="true">' + o + "</svg>";
}

/* ---------- landmarks and traffic ---------- */
/* the blue-domed campus mosque, drawn in the same isometric grid as the cafés */
function mosqueSvg(cx, ty, k) {
  const W = 3,
    D = 3,
    H = 1.5,
    mx = W + 0.2,
    my = -0.65;
  let o = "";
  const at = (x, y, z) => P(x, y, z).split(",").map(Number);
  const [sx, sy] = at(1.5, 1.5, 0);
  o +=
    '<ellipse cx="' +
    (sx + 12) +
    '" cy="' +
    (sy + 8) +
    '" rx="78" ry="30" style="fill:var(--shadow)"/>';
  o += poly(
    [
      [mx, my + 0.5, 0],
      [mx + 0.5, my + 0.5, 0],
      [mx + 0.5, my + 0.5, 4.2],
      [mx, my + 0.5, 4.2],
    ],
    "var(--wf)",
  );
  o += poly(
    [
      [mx + 0.5, my, 0],
      [mx + 0.5, my + 0.5, 0],
      [mx + 0.5, my + 0.5, 4.2],
      [mx + 0.5, my, 4.2],
    ],
    "var(--ws)",
  );
  o += poly(
    [
      [mx - 0.12, my + 0.62, 3.35],
      [mx + 0.62, my + 0.62, 3.35],
      [mx + 0.62, my - 0.12, 3.35],
      [mx - 0.12, my - 0.12, 3.35],
    ],
    "var(--wps)",
  );
  o += poly(
    [
      [mx, my + 0.5, 4.2],
      [mx + 0.5, my + 0.5, 4.2],
      [mx + 0.25, my + 0.25, 5.2],
    ],
    "var(--dome)",
  );
  o += poly(
    [
      [mx + 0.5, my, 4.2],
      [mx + 0.5, my + 0.5, 4.2],
      [mx + 0.25, my + 0.25, 5.2],
    ],
    "var(--dome-s)",
  );
  o += poly(
    [
      [0, D, 0],
      [W, D, 0],
      [W, D, H],
      [0, D, H],
    ],
    "var(--wf)",
  );
  o += poly(
    [
      [W, 0, 0],
      [W, D, 0],
      [W, D, H],
      [W, 0, H],
    ],
    "var(--ws)",
  );
  o += poly(
    [
      [0, 0, H],
      [W, 0, H],
      [W, D, H],
      [0, D, H],
    ],
    "var(--wps)",
  );
  for (let c = 0; c < 4; c++) {
    const u0 = 0.28 + c * 0.66,
      u1 = u0 + 0.32;
    o += poly(
      [
        [u0, D, 0.22],
        [u1, D, 0.22],
        [u1, D, 1.05],
        [u0, D, 1.05],
      ],
      "var(--mwin)",
    );
    o += poly(
      [
        [W, u0, 0.22],
        [W, u1, 0.22],
        [W, u1, 1.05],
        [W, u0, 1.05],
      ],
      "var(--mwin)",
    );
  }
  const [dx, dy] = at(1.5, 1.5, H),
    r = 27;
  o +=
    '<rect x="' +
    (dx - r * 0.82) +
    '" y="' +
    (dy - 10) +
    '" width="' +
    r * 1.64 +
    '" height="12" style="fill:var(--wf)"/>';
  o +=
    '<path d="M' +
    (dx - r) +
    " " +
    (dy - 9) +
    " A" +
    r +
    " " +
    r * 1.1 +
    " 0 0 1 " +
    (dx + r) +
    " " +
    (dy - 9) +
    ' Z" style="fill:var(--dome)"/>';
  o +=
    '<path d="M' +
    (dx - r * 0.62) +
    " " +
    (dy - 14) +
    " A" +
    r * 0.62 +
    " " +
    r * 0.8 +
    " 0 0 1 " +
    (dx - r * 0.05) +
    " " +
    (dy - 9 - r * 0.98) +
    '" fill="none" style="stroke:var(--dome-hi)" stroke-width="4" stroke-linecap="round" opacity=".7"/>';
  o +=
    '<line x1="' +
    dx +
    '" y1="' +
    (dy - 9 - r * 1.1) +
    '" x2="' +
    dx +
    '" y2="' +
    (dy - 22 - r * 1.1) +
    '" stroke="#d6ae55" stroke-width="2.5"/><circle cx="' +
    dx +
    '" cy="' +
    (dy - 24 - r * 1.1) +
    '" r="3" fill="#d6ae55"/>';
  return (
    '<g transform="translate(' +
    (cx - 13 * k) +
    "," +
    (ty + 80 * k) +
    ") scale(" +
    k +
    ')">' +
    o +
    "</g>"
  );
}
/* cars and the campus shuttle bus, looping along the road in both lanes */
function trafficSvg(path) {
  const car = (body, len, dur, begin, back) =>
    '<g><g transform="translate(0,-15)"><polygon points="' +
    (len / 2 + 2) +
    ",-4 " +
    (len / 2 + 46) +
    ",-16 " +
    (len / 2 + 46) +
    ",16 " +
    (len / 2 + 2) +
    ',4" style="fill:var(--bulb);opacity:calc(var(--hl) * .22)"/><rect x="' +
    -len / 2 +
    '" y="-7" width="' +
    len +
    '" height="14" rx="3.5" fill="' +
    body +
    '"/><rect x="' +
    (len / 2 - 11) +
    '" y="-5.5" width="6" height="11" rx="1.5" fill="#cfe3ec" opacity=".85"/><rect x="' +
    (-len / 2 + 3) +
    '" y="-5" width="5" height="10" rx="1.5" fill="#cfe3ec" opacity=".6"/><circle cx="' +
    (len / 2 - 1) +
    '" cy="-4.5" r="1.6" style="fill:var(--bulb)"/><circle cx="' +
    (len / 2 - 1) +
    '" cy="4.5" r="1.6" style="fill:var(--bulb)"/></g><animateMotion dur="' +
    dur +
    's" begin="' +
    begin +
    's" repeatCount="indefinite" rotate="' +
    (back ? "auto-reverse" : "auto") +
    '"' +
    (back ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : "") +
    ' path="' +
    path +
    '"/></g>';
  const bus = (dur, begin, back) =>
    car("#2f7d6f", 44, dur, begin, back).replace(
      '<rect x="-22" y="-7" width="44" height="14" rx="3.5" fill="#2f7d6f"/>',
      '<rect x="-22" y="-7" width="44" height="14" rx="3.5" fill="#2f7d6f"/><rect x="-18" y="-2" width="34" height="4" rx="2" fill="#e9efe9" opacity=".85"/>',
    );
  return (
    car("#c4473a", 22, 46, -4, false) +
    car("#e8e2d4", 22, 52, -30, true) +
    bus(70, -20, false) +
    car("#3d5f86", 22, 58, -12, true) +
    car("#d9a23a", 22, 49, -38, false)
  );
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
    [mqx, mqy, mqk] = Lc.mosque,
    rv = (Lc.riverY[0] + Lc.riverY[1]) / 2;
  const roadY = (x) => (x < 0 ? R[0][1] : x > W ? R[3][1] : null);
  const bad = (x, y) =>
    rect.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) ||
    (x >= 0 && x <= W
      ? y > Lc.band[0] && y < Lc.band[1]
      : Math.abs(y - roadY(x)) < 70) ||
    Math.abs(y - rv) < 45 ||
    (x - lx) ** 2 / (140 * lk) ** 2 + (y - ly) ** 2 / (95 * lk) ** 2 < 1 ||
    (x > px - 20 && x < px + pw + 20 && y > py - 20 && y < py + ph + 20) ||
    (x > mqx - 95 * mqk &&
      x < mqx + 110 * mqk &&
      y > mqy - 10 &&
      y < mqy + 160 * mqk);
  const roadAt = (x) => {
    if (x <= 0) return R[0][1];
    if (x >= W) return R[3][1];
    let best = 0,
      bd = 1e9;
    for (let t = 0; t <= 1; t += 0.005) {
      const p = bez(t),
        d = Math.abs(p[0] - x);
      if (d < bd) {
        bd = d;
        best = p[1];
      }
    }
    return best;
  };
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
    '<defs><radialGradient id="gnd" cx="50%" cy="46%" r="62%"><stop offset="0" style="stop-color:var(--g-lit)"/><stop offset=".5" style="stop-color:var(--g-base)"/><stop offset="1" style="stop-color:var(--g-edge)"/></radialGradient><pattern id="tuft" width="46" height="46" patternUnits="userSpaceOnUse"><path d="M6 10l2-5 1 5M30 28l2-5 1 5M18 40l1.5-4 1 4M40 8l1.5-4 1 4" stroke-width="1.3" fill="none" style="stroke:var(--tuft)" stroke-linecap="round"/></pattern><pattern id="stp" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><rect width="28" height="14" style="fill:var(--park-a)"/><rect y="14" width="28" height="14" style="fill:var(--park-b)"/></pattern></defs>';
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
  /* soft patches of lighter and darker grass, then fine tufts */
  for (let i = 0; i < 46; i++) {
    const x = X0 + rnd() * EW,
      y = Y0 + rnd() * EH,
      r = 70 + rnd() * 160;
    o +=
      '<ellipse cx="' +
      x.toFixed(0) +
      '" cy="' +
      y.toFixed(0) +
      '" rx="' +
      r.toFixed(0) +
      '" ry="' +
      (r * 0.6).toFixed(0) +
      '" style="fill:var(' +
      (i % 2 ? "--blot" : "--blot2") +
      ')" opacity=".35"/>';
  }
  o +=
    '<rect x="' +
    X0 +
    '" y="' +
    Y0 +
    '" width="' +
    EW +
    '" height="' +
    EH +
    '" fill="url(#tuft)" opacity=".55"/>';
  /* footpaths: a loop round the lake, and paths from the mosque and the field to the road */
  o +=
    '<ellipse cx="' +
    lx +
    '" cy="' +
    (ly + 2) +
    '" rx="' +
    (140 * lk + 24) +
    '" ry="' +
    (95 * lk + 22) +
    '" fill="none" style="stroke:var(--path)" stroke-width="9"/>';
  const mqDoor = [mqx + 10 * mqk, mqy + 150 * mqk],
    fdC = [px + pw / 2, py];
  [
    [mqDoor[0], mqDoor[1], roadAt(mqDoor[0])],
    [fdC[0], fdC[1], roadAt(fdC[0])],
  ].forEach(([x, y1, y2]) => {
    o +=
      '<path d="M' +
      x +
      " " +
      y1 +
      " C" +
      (x + 30) +
      " " +
      (y1 + y2) / 2 +
      " " +
      (x - 30) +
      " " +
      (y1 + y2) / 2 +
      " " +
      x +
      " " +
      y2 +
      '" fill="none" style="stroke:var(--path)" stroke-width="9" stroke-linecap="round"/>';
  });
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
    '<g fill="none" style="stroke:var(--park-line)" stroke-opacity=".7" stroke-width="2"><line x1="' +
    (px + pw / 2) +
    '" y1="' +
    (py + 6) +
    '" x2="' +
    (px + pw / 2) +
    '" y2="' +
    (py + ph - 6) +
    '"/><circle cx="' +
    (px + pw / 2) +
    '" cy="' +
    (py + ph / 2) +
    '" r="' +
    ph * 0.2 +
    '"/><rect x="' +
    (px + 6) +
    '" y="' +
    (py + ph * 0.27) +
    '" width="' +
    pw * 0.11 +
    '" height="' +
    ph * 0.46 +
    '"/><rect x="' +
    (px + pw - 6 - pw * 0.11) +
    '" y="' +
    (py + ph * 0.27) +
    '" width="' +
    pw * 0.11 +
    '" height="' +
    ph * 0.46 +
    '"/></g>';
  o +=
    '<g transform="translate(' +
    lx +
    "," +
    ly +
    ") scale(" +
    lk +
    ') translate(-755,-175)"><path d="M650 150 C690 95 810 85 865 125 C905 170 855 250 785 258 C705 270 615 205 650 150Z" style="stroke:var(--shallow);fill:var(--river)" stroke-width="16"/><path d="M650 150 C690 95 810 85 865 125 C905 170 855 250 785 258 C705 270 615 205 650 150Z" fill="none" style="stroke:var(--river-edge)" stroke-opacity=".7" stroke-width="3"/><g style="fill:var(--lily)"><path d="M712 222a9 6 0 1 0 8 -5l-8 5z"/><path d="M826 150a7 5 0 1 0 6 -4l-6 4z"/><path d="M842 196a6 4 0 1 0 5 -3l-5 3z"/></g><path d="M690 160 q40 -22 82 0 t74 -6 M700 200 q36 -18 70 2 t60 -4" class="rip" style="stroke:var(--ripple)" fill="none" stroke-width="3" stroke-linecap="round" opacity=".4"/></g>';
  o +=
    '<path d="' +
    Lc.spurs +
    '" stroke-linecap="round" fill="none" style="stroke:var(--curb)" stroke-width="32"/><path d="' +
    road +
    '" stroke-width="88" fill="none" style="stroke:var(--curb)"/>';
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
  Lc.zebra.forEach((x) => {
    const y = roadAt(x);
    o +=
      '<rect x="' +
      (x - 13) +
      '" y="' +
      (y - 36) +
      '" width="26" height="72" style="fill:var(--road)"/>';
    for (let k = -30; k <= 26; k += 11)
      o +=
        '<rect x="' +
        (x - 12) +
        '" y="' +
        (y + k) +
        '" width="24" height="6" rx="1" style="fill:var(--dash)" opacity=".85"/>';
  });
  o += trafficSvg(road);
  o +=
    '<path d="' +
    river +
    '" stroke-width="46" fill="none" style="stroke:var(--bank)"/><path d="' +
    river +
    '" stroke-width="34" fill="none" style="stroke:var(--river)"/><path class="flow" d="' +
    river +
    '" stroke-width="3" fill="none" style="stroke:var(--ripple)" stroke-opacity=".35" stroke-dasharray="40 60" stroke-linecap="round"/>';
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
          '"><ellipse cx="4" cy="2" rx="9" ry="2.5" style="fill:var(--shadow)"/><rect x="-1.5" y="-22" width="3" height="22" style="fill:var(--trunk)"/><path d="M0 -22 q-12 -8 -17 5 M0 -22 q12 -8 17 5 M0 -22 q-5 -15 -13 -12 M0 -22 q5 -15 13 -12 M0 -22 v-9" style="stroke:var(--shade)" stroke-width="4.4" fill="none" stroke-linecap="round" transform="translate(1,1.5)"/><path d="M0 -22 q-12 -8 -17 5 M0 -22 q12 -8 17 5 M0 -22 q-5 -15 -13 -12 M0 -22 q5 -15 13 -12 M0 -22 v-9" style="stroke:var(--palm)" stroke-width="3.6" fill="none" stroke-linecap="round"/></g>'
        : k > 0.9
          ? '<g transform="' +
            t +
            '"><ellipse cx="3" cy="1" rx="12" ry="3" style="fill:var(--shadow)"/><ellipse cx="-4" cy="-4" rx="8" ry="6" style="fill:var(--shade)"/><ellipse cx="5" cy="-4" rx="7" ry="5.5" style="fill:var(--shade)"/><ellipse cx="-5" cy="-5.5" rx="6.5" ry="4.5" style="fill:var(--tree-b)"/><ellipse cx="4" cy="-5.5" rx="5.5" ry="4" style="fill:var(--tree-b)"/></g>'
          : '<g transform="' +
            t +
            '"><ellipse cx="6" cy="2" rx="12" ry="3.2" style="fill:var(--shadow)"/><rect x="-1.5" y="-10" width="3" height="11" style="fill:var(--trunk)"/><circle cy="-17" r="11.5" style="fill:var(--shade)"/><circle cx="-1.6" cy="-18.6" r="9.6" style="fill:var(' +
            (k < 0.43 ? "--bloom" : k < 0.7 ? "--tree-a" : "--tree-b") +
            ')"/><circle cx="-4.5" cy="-21.5" r="4.4" style="fill:var(' +
            (k < 0.43 ? "--bloom-hi" : "--tree-hi") +
            ')"/>' +
            "</g>";
  });
  o += mosqueSvg(mqx, mqy, mqk);
  const lamp = (x, y) =>
    '<g transform="translate(' +
    x.toFixed(0) +
    "," +
    (y - 50).toFixed(0) +
    ')"><ellipse cy="36" rx="34" ry="13" fill="url(#pool)" style="opacity:calc(var(--halo-o) * 2.6)"/><circle cy="-32" r="14" style="fill:var(--bulb);opacity:var(--halo-o)"/><rect x="-1.5" y="-30" width="3" height="30" style="fill:var(--post)"/><circle cy="-32" r="4.5" style="fill:var(--bulb);stroke:var(--post)" stroke-width="2"/></g>';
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
      if (ST === "open")
        b.insertAdjacentHTML(
          "beforeend",
          '<i class="steam" style="--sd:' +
            (-(i * 0.77) % 3.2).toFixed(2) +
            's"><b></b><b></b><b></b></i>',
        );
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
back.insertAdjacentHTML(
  "afterbegin",
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);
const ttl = h("span", { class: "pill ttl" }, "");
const hud = h("div", { class: "hud" }, back, ttl, nowPill, sceneBtn);
const dock = h("div", { class: "dock" });
const sky = h("div", { class: "sky", "aria-hidden": "true" });
root.append(
  world,
  h("div", { class: "grade" }),
  sky,
  h("div", { class: "vig" }),
  inter,
  fade,
  hud,
  dock,
);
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
/* shared with the sky: whether the camera is zoomed in, and the screen point it is diving towards */
var skyParted = false,
  skyFocus = null;
function screenOf(x, y) {
  try {
    const p = new DOMMatrix(getComputedStyle(world).transform).transformPoint(
      new DOMPoint(x, y),
    );
    return { x: p.x, y: p.y };
  } catch (e) {
    return { x: innerWidth / 2, y: innerHeight / 2 };
  }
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
  if (cur.v !== "home" && !skyParted) {
    const r = cur.v === "cafe" ? pos[c.id] : zpos[cur.z];
    skyFocus = r ? screenOf(r.x + r.w / 2, r.y + r.h / 2) : null;
  }
  skyParted = cur.v !== "home";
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

/* ---------- sky: clouds and birds hold still, and travel right to left only while the page is scrolled or swiped ---------- */
const clouds = [];
let cloudN = 0;
/* each cloud is one silhouette drawn three times: a blue-grey underside, the body nudged up inside it, and a sunlit crown on top */
function cloudSvg(w, seed) {
  let s = seed;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const id = "cl" + cloudN++,
    ht = w * 0.46,
    H = ht * 1.2,
    n = 6 + Math.floor(r() * 4);
  let body = "";
  for (let i = 0; i < n; i++) {
    const rr = w * (0.1 + r() * 0.11),
      cx = w * (0.14 + (0.72 * i) / (n - 1)) + (r() - 0.5) * w * 0.05,
      cy = ht * 0.7 - rr * (0.2 + r() * 0.7);
    body +=
      '<circle cx="' +
      cx.toFixed(1) +
      '" cy="' +
      cy.toFixed(1) +
      '" r="' +
      rr.toFixed(1) +
      '"/>';
  }
  for (let i = 0; i < 3; i++) {
    const rr = w * (0.13 + r() * 0.07),
      cx = w * (0.3 + (0.4 * i) / 2);
    body +=
      '<circle cx="' +
      cx.toFixed(1) +
      '" cy="' +
      (ht * 0.4 - r() * ht * 0.12).toFixed(1) +
      '" r="' +
      rr.toFixed(1) +
      '"/>';
  }
  body +=
    '<rect x="' +
    (w * 0.08).toFixed(1) +
    '" y="' +
    (ht * 0.55).toFixed(1) +
    '" width="' +
    (w * 0.84).toFixed(1) +
    '" height="' +
    (ht * 0.3).toFixed(1) +
    '" rx="' +
    (ht * 0.15).toFixed(1) +
    '"/>';
  return (
    '<svg width="' +
    w.toFixed(0) +
    '" height="' +
    H.toFixed(0) +
    '" viewBox="0 0 ' +
    w.toFixed(0) +
    " " +
    H.toFixed(0) +
    '"><defs><g id="' +
    id +
    '">' +
    body +
    '</g><clipPath id="' +
    id +
    'c">' +
    body +
    "</clipPath></defs>" +
    '<use href="#' +
    id +
    '" style="fill:var(--cloud-under)"/><g clip-path="url(#' +
    id +
    'c)"><use href="#' +
    id +
    '" style="fill:var(--cloud)" transform="translate(' +
    (-w * 0.02).toFixed(1) +
    "," +
    (-ht * 0.14).toFixed(1) +
    ')"/><use href="#' +
    id +
    '" style="fill:var(--cloud-hi)" transform="translate(' +
    (-w * 0.045).toFixed(1) +
    "," +
    (-ht * 0.33).toFixed(1) +
    ')"/></g></svg>'
  );
}
/* clouds are dealt into a loose grid so they spread over the whole screen instead of bunching up */
const cloudScale = Math.min(1, innerWidth / 1300 + 0.28),
  cloudCount = Math.max(
    7,
    Math.min(16, Math.round((innerWidth * innerHeight) / 80000)),
  );
const gCols = Math.max(
    2,
    Math.round(Math.sqrt((cloudCount * innerWidth) / innerHeight)),
  ),
  gRows = Math.ceil(cloudCount / gCols);
const cells = [...Array(gCols * gRows).keys()].sort(() => Math.random() - 0.5);
function placeCloud(c, fresh) {
  const cw = innerWidth / gCols,
    ch = innerHeight / gRows;
  c.x = fresh
    ? (c.col + 0.15 + Math.random() * 0.7) * cw - c.w / 2
    : innerWidth + 30 + Math.random() * cw;
  c.y = (c.row + 0.1 + Math.random() * 0.8) * ch - c.h / 2;
}
for (let i = 0; i < cloudCount; i++) {
  const w = (100 + Math.random() * 210) * cloudScale,
    el = h("div", { class: "cloud" });
  el.innerHTML = cloudSvg(w, 17 + i * 101);
  const c = {
    el,
    w,
    h: w * 0.552,
    depth: 0.5 + w / 300,
    col: cells[i] % gCols,
    row: Math.floor(cells[i] / gCols),
    ox: 0,
    oy: 0,
    dl: 0,
  };
  placeCloud(c, true);
  clouds.push(c);
  sky.append(el);
}
/* a loose flock of small birds seen from above: barn swallows by day, pale egrets flying to roost by night */
const SW = {
  wing: "M-4.5 -1.4C-5.6 -4.8 -5 -8.2 -3.4 -10.4C-1.7 -12.8 1.4 -15.3 5.4 -17.2C3.7 -14.6 3.2 -12.6 3.4 -10.4C3.2 -7.8 4.5 -4.6 3.9 -1.4Z",
  body: "M-11.6 0C-11.6 -1.9 -10.1 -2.6 -8.3 -2.4C-6.1 -2.2 -4 -2.7 -1 -2.4C2.6 -2.1 5.2 -1.3 6.8 -1L12.4 -3.4L9.6 0L12.4 3.4L6.8 1C5.2 1.3 2.6 2.1 -1 2.4C-4 2.7 -6.1 2.2 -8.3 2.4C-10.1 2.6 -11.6 1.9 -11.6 0Z",
  beak: "M-11.4 -.6L-13.2 0L-11.4 .6Z",
};
const EG = {
  wing: "M-5 -1.6C-6.6 -6 -6.1 -11 -3.6 -14C-1 -16.9 3 -18.1 6.6 -17.5C5.6 -15.9 6.2 -13.8 5.3 -12C5.6 -9 6 -5 5.1 -1.6Z",
  body: "M-12 0C-12 -1.6 -10.6 -2.2 -9 -2C-7 -1.8 -5 -2.6 -1.5 -2.7C3 -2.8 6 -2 8 -.9C8.8 -.4 8.8 .4 8 .9C6 2 3 2.8 -1.5 2.7C-5 2.6 -7 1.8 -9 2C-10.6 2.2 -12 1.6 -12 0Z",
  beak: "M-11.8 -.55L-16.6 0L-11.8 .55Z",
  legs: "M7.4 -.6L17 -1.3M7.4 .6L17 1.3",
};
const FORM = [
  [0, 0, 1, -3],
  [19, -12, 0.93, 4],
  [17, 13, 0.96, -5],
  [37, -23, 0.9, 6],
  [40, 3, 0.87, -2],
  [35, 27, 0.92, 3],
  [57, -8, 0.84, -6],
];
const birdOne = (sp, shadow) => {
  const wf = shadow ? "var(--bird-sh)" : "var(--bird-w)",
    bf = shadow ? "var(--bird-sh)" : "var(--bird)";
  return (
    '<g class="bw"><path d="' +
    sp.wing +
    '" style="fill:' +
    wf +
    '"/><path d="' +
    sp.wing +
    '" transform="scale(1 -1)" style="fill:' +
    wf +
    '"/></g>' +
    (sp.legs && !shadow ? '<path class="legs" d="' + sp.legs + '"/>' : "") +
    '<path d="' +
    sp.body +
    '" style="fill:' +
    bf +
    '"/>' +
    (shadow ? "" : '<path d="' + sp.beak + '" style="fill:var(--beak)"/>')
  );
};
const birdG = (shadow) =>
  FORM.map(
    ([x, y, k, r], i) =>
      '<g transform="translate(' +
      x +
      " " +
      y +
      ") scale(" +
      k +
      ") rotate(" +
      r +
      ')"><g class="bob" style="--bx:' +
      (i % 2 ? 1.6 : -1.4) +
      "px;--by:" +
      ((i % 3) - 1) * 1.8 +
      "px;animation-duration:" +
      (2.2 + i * 0.23).toFixed(2) +
      "s;animation-delay:" +
      (-i * 0.6).toFixed(1) +
      's">' +
      '<g class="sw" style="--fd:' +
      (1.02 + i * 0.05).toFixed(2) +
      "s;--dl:" +
      (-i * 0.29).toFixed(2) +
      's">' +
      birdOne(SW, shadow) +
      "</g>" +
      '<g class="eg" style="--fd:' +
      (1.5 + i * 0.07).toFixed(2) +
      "s;--dl:" +
      (-i * 0.41).toFixed(2) +
      's">' +
      birdOne(EG, shadow) +
      "</g></g></g>",
  ).join("");
const flock = h("div", { class: "birds" });
flock.innerHTML =
  '<svg viewBox="-18 -44 112 128"><g class="bsh" transform="translate(22 34)">' +
  birdG(true) +
  "</g>" +
  birdG(false) +
  "</svg>";
sky.prepend(flock);
const bird = { x: innerWidth * 0.7, y: innerHeight * 0.25, vy: 0 };
let windV = 0,
  lastT = performance.now(),
  touchY = null;
const push = (d) => {
  if (!reduced.matches) windV = Math.min(windV + Math.abs(d) * 0.6, 1100);
};
addEventListener("wheel", (e) => push(e.deltaY || e.deltaX), { passive: true });
addEventListener(
  "touchstart",
  (e) => {
    touchY = e.touches[0].clientY;
  },
  { passive: true },
);
addEventListener(
  "touchmove",
  (e) => {
    const y = e.touches[0].clientY;
    if (touchY != null) push((y - touchY) * 3);
    touchY = y;
  },
  { passive: true },
);
addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", " "].includes(e.key))
    push(220);
});
/* zooming in pushes every cloud out of frame, away from the point the camera dives towards; zooming out lets them drift back */
const ease = (q) => (q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2);
let partP = 0,
  partGoal = 0,
  partFrom = 0,
  partT0 = 0;
function aimPart() {
  const f = skyFocus || { x: innerWidth / 2, y: innerHeight / 2 },
    vw = innerWidth,
    vh = innerHeight,
    S = 1;
  let far = 1;
  for (const c of clouds) {
    c.cx = c.x + c.w / 2;
    c.cy = c.y + c.h / 2;
    far = Math.max(far, Math.hypot(c.cx - f.x, c.cy - f.y));
  }
  for (const c of clouds) {
    let ux = c.cx - f.x,
      uy = (c.cy - f.y) * 0.55;
    if (Math.abs(ux) < 8 && Math.abs(uy) < 8) {
      ux = Math.random() < 0.5 ? -1 : 1;
      uy = 0;
    }
    const len = Math.hypot(ux, uy);
    ux /= len;
    uy /= len;
    const hw = (c.w * S) / 2 + 40,
      hh = (c.h * S) / 2 + 40,
      t = [];
    if (ux > 0) t.push((vw + hw - c.cx) / ux);
    if (ux < 0) t.push((c.cx + hw) / -ux);
    if (uy > 0) t.push((vh + hh - c.cy) / uy);
    if (uy < 0) t.push((c.cy + hh) / -uy);
    const d = Math.min(...t);
    c.ox = ux * d;
    c.oy = uy * d;
    c.dl = (0.22 * Math.hypot(c.cx - f.x, c.cy - f.y)) / far;
  }
}
const drawClouds = () =>
  clouds.forEach((c) => {
    const e = ease(Math.min(1, Math.max(0, (partP - c.dl) / (1 - 0.22))));
    c.el.style.transform =
      "translate3d(" +
      (c.x + c.ox * e).toFixed(1) +
      "px," +
      (c.y + c.oy * e).toFixed(1) +
      "px,0)";
  });
function skyFrame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  let moved = false;
  const goal = skyParted ? 1 : 0;
  if (goal !== partGoal) {
    if (goal && partP === 0) aimPart();
    partGoal = goal;
    partFrom = partP;
    partT0 = t;
  }
  if (partP !== partGoal) {
    /* driven by the clock, not by frame count, so a slow phone still finishes in step with the camera */
    const k = (t - partT0) / 1000;
    partP = reduced.matches
      ? partGoal
      : partGoal
        ? Math.min(1, partFrom + k / 1.05)
        : Math.max(0, partFrom - k / 1.15);
    moved = true;
  }
  if (windV > 0.5) {
    windV *= Math.exp(-dt * 1.5);
    if (partP === 0) {
      for (const c of clouds) {
        c.x -= windV * c.depth * dt;
        if (c.x < -c.w - 60) placeCloud(c, false);
      }
      moved = true;
    }
    bird.vy += (Math.sin(t / 900) * 18 - bird.vy) * dt * 2;
    bird.x -= windV * 1.15 * dt;
    bird.y += bird.vy * dt * Math.min(1, windV / 300);
    if (bird.x < -110) {
      bird.x = innerWidth + 60;
      bird.y = innerHeight * (0.1 + Math.random() * 0.5);
    }
    const tilt =
      (Math.atan2(bird.vy * Math.min(1, windV / 300), windV * 1.15) * 180) /
      Math.PI;
    flock.style.transform =
      "translate3d(" +
      bird.x.toFixed(1) +
      "px," +
      bird.y.toFixed(1) +
      "px,0) rotate(" +
      (-tilt).toFixed(2) +
      "deg)";
    flock.style.opacity = Math.min(1, Math.max(0, (windV - 25) / 140)).toFixed(
      2,
    );
    flock.classList.toggle("flying", windV > 25);
  } else if (windV) {
    windV = 0;
    flock.style.opacity = 0;
    flock.classList.remove("flying");
  }
  if (moved) drawClouds();
  requestAnimationFrame(skyFrame);
}
if (skyParted) {
  aimPart();
  partP = partGoal = 1;
}
drawClouds();
requestAnimationFrame(skyFrame);
