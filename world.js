/* world.js: real-time 3D campus for the Mahallah Café Status site (three.js r160) */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const ease5 = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const rad = (d) => (d * Math.PI) / 180;
function rng(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- quality tiers ---------- */
const QS = new URLSearchParams(location.search).get("q");
const TIERS = {
  ultra: {
    dpr: 2,
    shadow: 4096,
    msaa: 4,
    trees: 1,
    ground: 2048,
    clouds: 16,
    refl: 0.5,
  },
  high: {
    dpr: 1.5,
    shadow: 2048,
    msaa: 2,
    trees: 0.6,
    ground: 1536,
    clouds: 11,
    refl: 0,
  },
  low: {
    dpr: 1,
    shadow: 1024,
    msaa: 0,
    trees: 0.4,
    ground: 1024,
    clouds: 8,
    refl: 0,
  },
};
const coarse = matchMedia("(pointer:coarse)").matches,
  smallScr = Math.min(screen.width, screen.height) < 700;
const TIER = TIERS[QS] ? QS : coarse || smallScr ? "high" : "ultra";
const Q = { ...TIERS[TIER] };
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- procedural texture helpers ---------- */
let maxAniso = 8;
function cv(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}
function tex(c, o = {}) {
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.wrap !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (o.rep) t.repeat.set(o.rep[0], o.rep[1]);
  if (o.flip === false) t.flipY = false;
  t.anisotropy = maxAniso;
  return t;
}
function vnoise(seed, px, py) {
  const r = rng(seed),
    g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi,
      u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px,
      x1 = (x0 + 1) % px,
      y0 = ((yi % py) + py) % py,
      y1 = (y0 + 1) % py;
    return lerp(
      lerp(g[y0 * px + x0], g[y0 * px + x1], u),
      lerp(g[y1 * px + x0], g[y1 * px + x1], u),
      v,
    );
  };
}
/* tileable fBm on a w×h pixel grid; base = lattice cells across the width */
function field(w, h, base, oct, seed, gain = 0.5) {
  const out = new Float32Array(w * h),
    by = Math.max(1, Math.round((base * h) / w)),
    ns = [],
    amps = [];
  let a = 1,
    tot = 0;
  for (let o = 0; o < oct; o++) {
    ns.push([vnoise(seed + o * 131, base << o, by << o), base << o, by << o]);
    amps.push(a);
    tot += a;
    a *= gain;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let o = 0; o < oct; o++) {
        const n = ns[o];
        s += n[0]((x / w) * n[1], (y / h) * n[2]) * amps[o];
      }
      out[y * w + x] = s / tot;
    }
  return out;
}
function paint(ctx, w, h, fn) {
  const im = ctx.createImageData(w, h),
    d = im.data;
  for (let i = 0, p = 0; i < w * h; i++, p += 4) fn(i, d, p);
  ctx.putImageData(im, 0, 0);
}
function normalMap(hf, w, h, k) {
  const [c, x] = cv(w, h);
  paint(x, w, h, (i, d, p) => {
    const X = i % w,
      Y = (i / w) | 0;
    const l = hf[Y * w + ((X - 1 + w) % w)],
      r = hf[Y * w + ((X + 1) % w)],
      u = hf[((Y - 1 + h) % h) * w + X],
      dn = hf[((Y + 1) % h) * w + X];
    const nx = (l - r) * k,
      ny = (dn - u) * k,
      il = 1 / Math.hypot(nx, ny, 1);
    d[p] = (nx * il * 0.5 + 0.5) * 255;
    d[p + 1] = (ny * il * 0.5 + 0.5) * 255;
    d[p + 2] = (il * 0.5 + 0.5) * 255;
    d[p + 3] = 255;
  });
  return c;
}
/* height field read back from a greyscale canvas */
function heightOf(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data,
    f = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) f[i] = d[i * 4] / 255;
  return f;
}
const hex3 = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/* ---------- shared texture set (built once) ---------- */
const T = {};
function buildTextures() {
  /* grass detail: neutral multiplier (x2 in shader) + normal */
  {
    const w = 512,
      f1 = field(w, w, 6, 5, 11),
      f2 = field(w, w, 48, 2, 12),
      [c, x] = cv(w, w);
    const r = rng(5);
    paint(x, w, w, (i, d, p) => {
      const v =
        0.5 + (f1[i] - 0.5) * 0.55 + (f2[i] - 0.5) * 0.45 + (r() - 0.5) * 0.07;
      d[p] = clamp(v * 255 + (f1[i] - 0.5) * 30, 0, 255);
      d[p + 1] = clamp(v * 255, 0, 255);
      d[p + 2] = clamp(v * 240, 0, 255);
      d[p + 3] = 255;
    });
    T.grassD = tex(c, { srgb: false });
    const hf = new Float32Array(w * w);
    for (let i = 0; i < hf.length; i++)
      hf[i] = f2[i] * 0.7 + f1[i] * 0.3 + (r() - 0.5) * 0.05;
    T.grassN = tex(normalMap(hf, w, w, 7), { srgb: false });
  }
  /* asphalt, with and without lane markings */
  const asphalt = (marks) => {
    const w = 256,
      h = 512,
      f = field(w, h, 16, 4, marks ? 21 : 22),
      g = field(w, h, 96, 1, 23),
      r = rng(marks ? 3 : 4);
    const [c, x] = cv(w, h),
      [rc, rx] = cv(w, h);
    paint(x, w, h, (i, d, p) => {
      const X = i % w,
        u = X / w;
      const track = marks
        ? Math.max(0, 1 - Math.abs(((u * 4) % 1) - 0.3) * 8) * 0.06 +
          Math.max(0, 1 - Math.abs(((u * 4) % 1) - 0.7) * 8) * 0.06
        : 0;
      const v =
        0.25 +
        (f[i] - 0.5) * 0.1 +
        (g[i] - 0.5) * 0.12 +
        (r() < 0.02 ? 0.12 : 0) -
        track;
      d[p] = v * 255;
      d[p + 1] = v * 255 * 1.01;
      d[p + 2] = v * 255 * 1.05;
      d[p + 3] = 255;
    });
    /* cracks and patches */
    x.strokeStyle = "rgba(15,15,17,.55)";
    x.lineWidth = 1;
    for (let k = 0; k < 7; k++) {
      let px = r() * w,
        py = r() * h;
      x.beginPath();
      x.moveTo(px, py);
      for (let s = 0; s < 18; s++) {
        px += (r() - 0.5) * 10;
        py += (r() - 0.3) * 12;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    for (let k = 0; k < 3; k++) {
      x.fillStyle = `rgba(${r() < 0.5 ? "30,31,34" : "78,78,80"},.35)`;
      x.fillRect(r() * w * 0.8, r() * h, 20 + r() * 50, 30 + r() * 60);
    }
    rx.fillStyle = "#d6d6d6";
    rx.fillRect(0, 0, w, h);
    if (marks) {
      const line = (u, wd, dash) => {
        for (let y = 0; y < h; y += dash ? 128 : h) {
          const len = dash ? 46 : h;
          x.fillStyle = "rgba(232,230,220,.92)";
          x.fillRect(u * w - wd / 2, y, wd, len);
          rx.fillStyle = "#909090";
          rx.fillRect(u * w - wd / 2, y, wd, len);
        }
      };
      line(7 / 76, 3, false);
      line(69 / 76, 3, false);
      line(0.488, 2.5, false);
      line(0.512, 2.5, false);
      line(22 / 76, 2.5, true);
      line(54 / 76, 2.5, true);
      /* wear on paint */
      x.globalCompositeOperation = "source-atop";
      for (let k = 0; k < 900; k++) {
        x.fillStyle = `rgba(60,60,62,${0.25 + r() * 0.4})`;
        x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 3);
      }
      x.globalCompositeOperation = "source-over";
    }
    const hf = new Float32Array(w * h);
    for (let i = 0; i < hf.length; i++) hf[i] = g[i] * 0.8 + f[i] * 0.2;
    return {
      map: tex(c),
      rough: tex(rc, { srgb: false }),
      norm: tex(normalMap(hf, w, h, 4), { srgb: false }),
    };
  };
  T.road = asphalt(true);
  T.lane = asphalt(false);
  /* concrete slabs (sidewalks, aprons) */
  {
    const w = 256,
      f = field(w, w, 8, 4, 31),
      r = rng(9),
      [c, x] = cv(w, w);
    paint(x, w, w, (i, d, p) => {
      const v = 0.7 + (f[i] - 0.5) * 0.18 + (r() - 0.5) * 0.05;
      d[p] = v * 236;
      d[p + 1] = v * 230;
      d[p + 2] = v * 218;
      d[p + 3] = 255;
    });
    x.fillStyle = "rgba(70,66,60,.55)";
    for (let k = 0; k <= 4; k++) {
      x.fillRect(0, k * 64 - 1, w, 2);
      x.fillRect(k * 64 - 1, 0, 2, w);
    }
    for (let k = 0; k < 10; k++) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      x.save();
      x.translate(r() * w, r() * w);
      x.scale(10 + r() * 30, 8 + r() * 20);
      g.addColorStop(0, "rgba(80,72,60,.18)");
      g.addColorStop(1, "rgba(80,72,60,0)");
      x.fillStyle = g;
      x.fillRect(-1, -1, 2, 2);
      x.restore();
    }
    T.conc = tex(c);
    const hf = heightOf(x, w, w);
    T.concN = tex(normalMap(hf, w, w, 2.5), { srgb: false });
  }
}
function buildTextures2() {
  /* clay roof tiles (greyscale, tinted by material colour) */
  {
    const w = 256,
      f = field(w, w, 8, 3, 41),
      r = rng(17),
      [c, x] = cv(w, w),
      rows = 8,
      rh = w / rows,
      hf = new Float32Array(w * w);
    const jit = [];
    for (let i = 0; i < rows * 16; i++) jit.push((r() - 0.5) * 0.16);
    for (let y = 0; y < w; y++)
      for (let X = 0; X < w; X++) {
        const row = (y / rh) | 0,
          fy = (y % rh) / rh,
          off = (row % 2) * 0.5,
          fx = ((X / w) * 12 + off) % 1;
        const ridge = Math.sin(fx * Math.PI),
          lap = Math.pow(fy, 1.6);
        hf[y * w + X] = ridge * 0.55 + lap * 0.45 + (f[y * w + X] - 0.5) * 0.2;
      }
    paint(x, w, w, (i, d, p) => {
      const X = i % w,
        y = (i / w) | 0,
        row = (y / rh) | 0,
        fx = (X / w) * 12 + (row % 2) * 0.5,
        tile = (row * 16 + (fx | 0)) % jit.length;
      const fy = (y % rh) / rh,
        shade =
          0.55 +
          hf[i] * 0.45 -
          (fy < 0.12 ? 0.32 * (1 - fy / 0.12) : 0) +
          jit[tile];
      const v = clamp(shade, 0, 1) * 255;
      d[p] = v;
      d[p + 1] = v;
      d[p + 2] = v;
      d[p + 3] = 255;
    });
    T.tile = tex(c);
    T.tileN = tex(normalMap(hf, w, w, 9), { srgb: false });
  }
  /* bark */
  {
    const w = 128,
      h = 256,
      f = field(w, h, 16, 3, 51),
      [c, x] = cv(w, h);
    paint(x, w, h, (i, d, p) => {
      const X = i % w,
        s = 0.5 + 0.5 * Math.sin((X / w) * Math.PI * 22 + f[i] * 9),
        v = 0.35 + s * 0.25 + (f[i] - 0.5) * 0.3;
      d[p] = v * 150;
      d[p + 1] = v * 128;
      d[p + 2] = v * 104;
      d[p + 3] = 255;
    });
    T.bark = tex(c);
    T.barkN = tex(normalMap(heightOf(x, w, h), w, h, 5), { srgb: false });
  }
  /* dense foliage surface */
  {
    const w = 256,
      r = rng(61),
      [c, x] = cv(w, w);
    x.fillStyle = "#2c4a1e";
    x.fillRect(0, 0, w, w);
    for (let k = 0; k < 2600; k++) {
      const px = r() * w,
        py = r() * w,
        s = 3 + r() * 6,
        a = r() * Math.PI,
        v = r();
      const col =
        v < 0.35
          ? "#3d6328"
          : v < 0.7
            ? "#4d7a30"
            : v < 0.9
              ? "#62923b"
              : "#7fa84a";
      for (const ox of [-w, 0, w])
        for (const oy of [-w, 0, w]) {
          x.save();
          x.translate(px + ox, py + oy);
          x.rotate(a);
          x.fillStyle = col;
          x.beginPath();
          x.ellipse(0, 0, s, s * 0.45, 0, 0, 7);
          x.fill();
          x.restore();
        }
    }
    T.leaf = tex(c);
    T.leafN = tex(
      normalMap(
        heightOf(x, w, w).map((v) => v),
        w,
        w,
        3,
      ),
      { srgb: false },
    );
  }
  /* leaf cluster card (alpha) */
  {
    const w = 256,
      r = rng(71),
      [c, x] = cv(w, w);
    for (let k = 0; k < 280; k++) {
      const a = r() * Math.PI * 2,
        rr = Math.sqrt(r()) * w * 0.42,
        px = w / 2 + Math.cos(a) * rr,
        py = w / 2 + Math.sin(a) * rr * 0.85;
      const s = 5 + r() * 7.5,
        lt = 1 - py / w,
        v = r();
      const g = Math.round(lerp(70, 150, lt * 0.6 + v * 0.4)),
        rC = Math.round(g * 0.55),
        b = Math.round(g * 0.3);
      x.save();
      x.translate(px, py);
      x.rotate(r() * Math.PI);
      x.fillStyle = `rgb(${rC},${g},${b})`;
      x.beginPath();
      x.moveTo(-s, 0);
      x.quadraticCurveTo(0, -s * 0.55, s, 0);
      x.quadraticCurveTo(0, s * 0.55, -s, 0);
      x.fill();
      x.restore();
    }
    T.cluster = tex(c);
  }
  /* palm frond (alpha): rachis along x, leaflets angled */
  {
    const w = 512,
      h = 128,
      r = rng(81),
      [c, x] = cv(w, h);
    x.strokeStyle = "#6b7a3a";
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(0, h / 2);
    x.lineTo(w, h / 2);
    x.stroke();
    for (let i = 8; i < w - 4; i += 7) {
      const t = i / w,
        L =
          h *
          0.48 *
          Math.sin(Math.min(1, t * 1.25) * Math.PI) *
          (0.8 + r() * 0.25);
      for (const s of [-1, 1]) {
        const g = Math.round(90 + r() * 50);
        x.strokeStyle = `rgb(${Math.round(g * 0.5)},${g},${Math.round(g * 0.32)})`;
        x.lineWidth = 3.2 - t * 1.6;
        x.beginPath();
        x.moveTo(i, h / 2);
        x.quadraticCurveTo(
          i + L * 0.35,
          h / 2 + s * L * 0.5,
          i + L * 0.55,
          h / 2 + s * L,
        );
        x.stroke();
      }
    }
    T.frond = tex(c, { wrap: false });
  }
  /* cloud puffs: four variants, lit from above */
  T.cloud = [];
  for (let v = 0; v < 4; v++) {
    const w = 256,
      r = rng(91 + v * 7),
      [c, x] = cv(w, w),
      n = 16 + v * 4;
    for (let k = 0; k < n; k++) {
      const t = k / n,
        px = w * (0.16 + 0.68 * r()),
        py =
          w * (0.42 + 0.22 * r()) -
          Math.sin((px / w) * Math.PI) * w * 0.16 * (0.6 + v * 0.15);
      const s = w * (0.09 + 0.12 * r()) * (1 - Math.abs(px / w - 0.5) * 0.9);
      const g = x.createRadialGradient(px, py - s * 0.25, 0, px, py, s);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.55, "rgba(250,251,253,.9)");
      g.addColorStop(1, "rgba(245,247,250,0)");
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, s, 0, 7);
      x.fill();
    }
    /* flatten underside and shade it */
    x.globalCompositeOperation = "destination-out";
    const cut = x.createLinearGradient(0, w * 0.62, 0, w * 0.74);
    cut.addColorStop(0, "rgba(0,0,0,0)");
    cut.addColorStop(1, "rgba(0,0,0,1)");
    x.fillStyle = cut;
    x.fillRect(0, 0, w, w);
    x.globalCompositeOperation = "source-atop";
    const sh = x.createLinearGradient(0, w * 0.2, 0, w * 0.7);
    sh.addColorStop(0, "rgba(255,255,255,0)");
    sh.addColorStop(0.5, "rgba(168,178,196,.35)");
    sh.addColorStop(1, "rgba(118,128,150,.85)");
    x.fillStyle = sh;
    x.fillRect(0, 0, w, w);
    /* wispy erosion */
    x.globalCompositeOperation = "destination-out";
    const f = field(64, 64, 4, 3, 99 + v),
      [nc, nx] = cv(64, 64);
    paint(nx, 64, 64, (i, d, p) => {
      d[p] = d[p + 1] = d[p + 2] = 0;
      d[p + 3] = clamp((f[i] - 0.45) * 2.2, 0, 1) * 200;
    });
    x.drawImage(nc, 0, 0, w, w);
    x.globalCompositeOperation = "source-over";
    T.cloud.push(tex(c, { wrap: false }));
  }
  /* radial glow (light pools, window spill) */
  {
    const w = 128,
      [c, x] = cv(w, w),
      g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(255,255,255,.62)");
    g.addColorStop(0.45, "rgba(255,255,255,.2)");
    g.addColorStop(0.75, "rgba(255,255,255,.05)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, w);
    T.glow = tex(c, { wrap: false });
  }
  /* soft contact shadow */
  {
    const w = 128,
      [c, x] = cv(w, w);
    x.filter = "blur(10px)";
    x.fillStyle = "#000";
    x.fillRect(22, 22, w - 44, w - 44);
    x.filter = "none";
    T.ao = tex(c, { wrap: false });
  }
  /* awning stripes */
  {
    const [c, x] = cv(128, 64);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? "#f1ece0" : "#1f6f63";
      x.fillRect(i * 16, 0, 16, 64);
    }
    const g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(0,0,0,.18)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 64);
    T.awning = tex(c);
  }
  /* rolling shutter */
  {
    const w = 128,
      f = field(w, w, 8, 3, 111),
      [c, x] = cv(w, w);
    paint(x, w, w, (i, d, p) => {
      const y = (i / w) | 0,
        g = 0.5 + 0.5 * Math.sin((y / w) * Math.PI * 2 * 22),
        v = 0.55 + g * 0.2 + (f[i] - 0.5) * 0.12;
      d[p] = v * 205;
      d[p + 1] = v * 208;
      d[p + 2] = v * 210;
      d[p + 3] = 255;
    });
    x.fillStyle = "rgba(40,40,40,.6)";
    x.fillRect(54, w - 10, 20, 4);
    T.shutter = tex(c);
  }
  /* zebra crossing */
  {
    const [c, x] = cv(128, 128);
    x.clearRect(0, 0, 128, 128);
    x.fillStyle = "rgba(236,234,226,.9)";
    for (let i = 0; i < 8; i++) x.fillRect(4 + i * 16, 0, 9, 128);
    T.zebra = tex(c, { wrap: false });
  }
  /* water ripples */
  {
    const w = 256,
      f = field(w, w, 8, 4, 121),
      hf = new Float32Array(w * w);
    for (let i = 0; i < hf.length; i++) {
      const X = i % w,
        Y = (i / w) | 0;
      hf[i] =
        f[i] * 0.7 +
        0.15 * Math.sin(((X + Y * 0.4) / w) * Math.PI * 2 * 9 + f[i] * 6) +
        0.15 * Math.sin(((Y - X * 0.3) / w) * Math.PI * 2 * 7);
    }
    T.waterN = tex(normalMap(hf, w, w, 3.2), { srgb: false });
  }
}

/* ---------- per-building facades ---------- */
const FS = () => (TIER === "low" ? 1 : 2);
let plasterPat = null;
function plaster(x) {
  if (!plasterPat) {
    const w = 128,
      f = field(w, w, 8, 4, 141),
      r = rng(3),
      [c, px] = cv(w, w);
    paint(px, w, w, (i, d, p) => {
      const v = 128 + (f[i] - 0.5) * 60 + (r() - 0.5) * 26;
      d[p] = d[p + 1] = d[p + 2] = v;
      d[p + 3] = 255;
    });
    plasterPat = c;
  }
  x.save();
  x.globalCompositeOperation = "overlay";
  x.fillStyle = x.createPattern(plasterPat, "repeat");
  x.fillRect(0, 0, x.canvas.width, x.canvas.height);
  x.restore();
}
const ROUGH = {};
/* cols bays wide, floors high; returns colour, emissive and roughness maps */
function facade(cols, floors, seed, wall, name, side) {
  const s = FS(),
    BW = 40 * s,
    FH = 46 * s,
    PP = 17 * s,
    w = cols * BW,
    h = floors * FH + PP,
    r = rng(seed);
  const [c, x] = cv(w, h),
    [ec, ex] = cv(w, h),
    rk = cols + "_" + floors + "_" + (side ? 1 : 0);
  let rx = null;
  if (!ROUGH[rk]) {
    const [rc, rcx] = cv(w, h);
    rx = rcx;
    rx.fillStyle = "#ebebeb";
    rx.fillRect(0, 0, w, h);
    ROUGH[rk] = rc;
  }
  x.fillStyle = wall;
  x.fillRect(0, 0, w, h);
  plaster(x);
  ex.fillStyle = "#000";
  ex.fillRect(0, 0, w, h);
  const core = side ? -1 : Math.floor(cols / 2);
  const CURT = [
    "#3d5a80",
    "#8c2f39",
    "#d8c7a0",
    "#c97b84",
    "#4f6d3a",
    "#e2d4b7",
    "#5b4b8a",
  ];
  /* parapet */
  x.fillStyle = "rgba(0,0,0,.08)";
  x.fillRect(0, 0, w, PP);
  x.fillStyle = "rgba(255,255,255,.35)";
  x.fillRect(0, 0, w, 2 * s);
  x.fillStyle = "rgba(0,0,0,.28)";
  x.fillRect(0, PP - 2 * s, w, 2 * s);
  if (name) {
    x.font = `800 ${9.5 * s}px Overpass, "Arial Narrow", sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    const tx = core >= 0 ? (core + 0.5) * BW : w / 2;
    x.fillStyle = "rgba(0,0,0,.25)";
    x.fillText(name, tx + s, PP / 2 + 1.5 * s);
    x.fillStyle = "#2d4a3e";
    x.fillText(name, tx, PP / 2 + 0.5 * s);
  }
  for (let f = 0; f < floors; f++) {
    const y0 = PP + (floors - 1 - f) * FH;
    /* slab ledge */
    x.fillStyle = "rgba(255,255,255,.4)";
    x.fillRect(0, y0 + FH - 4 * s, w, s);
    x.fillStyle = "rgba(40,36,30,.32)";
    x.fillRect(0, y0 + FH - 3 * s, w, 3 * s);
    for (let b = 0; b < cols; b++) {
      const bx = b * BW;
      if (b === core) {
        /* stair core: breeze-block (kerawang) screen */
        x.fillStyle = "rgba(0,0,0,.12)";
        x.fillRect(bx + 3 * s, y0, BW - 6 * s, FH - 4 * s);
        const lit = r() < 0.85;
        for (let gy = y0 + 3 * s; gy < y0 + FH - 8 * s; gy += 7 * s)
          for (let gx = bx + 6 * s; gx < bx + BW - 9 * s; gx += 7 * s) {
            x.fillStyle = "#3a3c3a";
            x.beginPath();
            x.arc(gx + 3 * s, gy + 3 * s, 2.2 * s, 0, 7);
            x.fill();
            if (lit) {
              ex.fillStyle = "#d9ecff";
              ex.beginPath();
              ex.arc(gx + 3 * s, gy + 3 * s, 2.2 * s, 0, 7);
              ex.fill();
            }
            if (rx) {
              rx.fillStyle = "#ffffff";
            }
          }
        continue;
      }
      const ww = 24 * s,
        wh = 25 * s,
        wx = bx + (BW - ww) / 2,
        wy = y0 + 9 * s;
      /* hood shadow + hood */
      const g = x.createLinearGradient(0, wy - 2 * s, 0, wy + 9 * s);
      g.addColorStop(0, "rgba(0,0,0,.35)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(wx - 3 * s, wy - 2 * s, ww + 6 * s, 11 * s);
      x.fillStyle = "rgba(255,255,255,.55)";
      x.fillRect(wx - 4 * s, wy - 4 * s, ww + 8 * s, 2 * s);
      /* rain streaks under the sill */
      const st = x.createLinearGradient(0, wy + wh, 0, wy + wh + 16 * s);
      st.addColorStop(0, "rgba(60,58,50,.22)");
      st.addColorStop(1, "rgba(60,58,50,0)");
      x.fillStyle = st;
      for (let k = 0; k < 3; k++)
        x.fillRect(
          wx + r() * ww,
          wy + wh,
          (1 + r() * 2.5) * s,
          (6 + r() * 10) * s,
        );
      /* glass */
      const gl = x.createLinearGradient(0, wy, 0, wy + wh);
      gl.addColorStop(0, "#5f7f8f");
      gl.addColorStop(0.5, "#2e4652");
      gl.addColorStop(1, "#22343d");
      x.fillStyle = gl;
      x.fillRect(wx, wy, ww, wh);
      const lit = r() < 0.5,
        warm = r() < 0.4,
        curt = r() < 0.6 ? CURT[(r() * CURT.length) | 0] : null,
        cw = (0.3 + r() * 0.6) * ww,
        cl = r() < 0.5;
      if (curt) {
        x.globalAlpha = 0.55;
        x.fillStyle = curt;
        x.fillRect(cl ? wx : wx + ww - cw, wy, cw, wh);
        x.globalAlpha = 1;
      }
      if (lit) {
        const lc = warm ? [255, 196, 120] : [226, 238, 255],
          k = 0.7 + r() * 0.3;
        ex.fillStyle = `rgb(${(lc[0] * k) | 0},${(lc[1] * k) | 0},${(lc[2] * k) | 0})`;
        ex.fillRect(wx, wy, ww, wh);
        if (curt) {
          const cc = hex3(curt);
          ex.fillStyle = `rgb(${(cc[0] * 0.8) | 0},${(cc[1] * 0.8) | 0},${(cc[2] * 0.8) | 0})`;
          ex.fillRect(cl ? wx : wx + ww - cw, wy, cw, wh);
        }
      }
      /* louvre slats over the lower half (naco windows) */
      x.fillStyle = "rgba(200,215,220,.35)";
      for (let ly = wy + wh * 0.45; ly < wy + wh; ly += 3 * s)
        x.fillRect(wx, ly, ww, s);
      ex.fillStyle = "rgba(0,0,0,.35)";
      if (lit)
        for (let ly = wy + wh * 0.45; ly < wy + wh; ly += 3 * s)
          ex.fillRect(wx, ly, ww, s);
      /* frame + mullion + sill */
      x.strokeStyle = "#f4f1ea";
      x.lineWidth = 2 * s;
      x.strokeRect(wx, wy, ww, wh);
      x.fillStyle = "#f4f1ea";
      x.fillRect(wx + ww / 2 - s * 0.75, wy, 1.5 * s, wh);
      x.fillStyle = "rgba(255,255,255,.7)";
      x.fillRect(wx - 2 * s, wy + wh + s, ww + 4 * s, 2 * s);
      x.fillStyle = "rgba(0,0,0,.25)";
      x.fillRect(wx - 2 * s, wy + wh + 3 * s, ww + 4 * s, s);
      ex.fillStyle = "#000";
      ex.fillRect(wx + ww / 2 - s * 0.75, wy, 1.5 * s, wh);
      if (rx) {
        rx.fillStyle = "#262626";
        rx.fillRect(wx + s, wy + s, ww - 2 * s, wh - 2 * s);
      }
      /* occasional air-con unit or laundry rail */
      if (!side && f > 0 && r() < 0.16) {
        x.fillStyle = "#d9dad6";
        x.fillRect(wx + ww - 10 * s, wy + wh + 4 * s, 12 * s, 7 * s);
        x.fillStyle = "rgba(0,0,0,.35)";
        x.beginPath();
        x.arc(wx + ww - 3 * s, wy + wh + 7.5 * s, 2.5 * s, 0, 7);
        x.fill();
      }
      if (f > 0 && r() < 0.14) {
        const cols2 = ["#e8e0cc", "#8db1d6", "#c45a5a", "#f2f2f2", "#4a6a8a"];
        for (let k = 0; k < 4; k++) {
          x.fillStyle = cols2[(r() * 5) | 0];
          x.fillRect(wx + k * 6 * s, wy + wh + 3 * s, 5 * s, (6 + r() * 5) * s);
        }
      }
    }
  }
  /* plinth, damp and moss at the base */
  const pg = x.createLinearGradient(0, h - 14 * s, 0, h);
  pg.addColorStop(0, "rgba(70,72,58,0)");
  pg.addColorStop(1, "rgba(62,70,48,.5)");
  x.fillStyle = pg;
  x.fillRect(0, h - 14 * s, w, 14 * s);
  for (let k = 0; k < cols * 2; k++) {
    x.fillStyle = `rgba(52,66,40,${0.12 + r() * 0.18})`;
    x.fillRect(r() * w, h - (4 + r() * 10) * s, (4 + r() * 16) * s, 14 * s);
  }
  /* overall weathering: top-down dirt gradient */
  const dg = x.createLinearGradient(0, 0, 0, h);
  dg.addColorStop(0, "rgba(90,84,70,.12)");
  dg.addColorStop(0.3, "rgba(90,84,70,0)");
  x.fillStyle = dg;
  x.fillRect(0, 0, w, h);
  return {
    map: tex(c, { wrap: false }),
    emis: tex(ec, { wrap: false }),
    rough:
      ROUGH[rk].tex ||
      (ROUGH[rk].tex = tex(ROUGH[rk], { wrap: false, srgb: false })),
  };
}

/* café storefront (shared) */
function storefront() {
  const s = FS(),
    w = 300 * s,
    h = 160 * s,
    [c, x] = cv(w, h),
    [ec, ex] = cv(w, h),
    [rc, rx] = cv(w, h);
  x.fillStyle = "#e9e2d0";
  x.fillRect(0, 0, w, h);
  plaster(x);
  ex.fillStyle = "#000";
  ex.fillRect(0, 0, w, h);
  rx.fillStyle = "#e0e0e0";
  rx.fillRect(0, 0, w, h);
  /* sign band */
  const sb = x.createLinearGradient(0, 6 * s, 0, 40 * s);
  sb.addColorStop(0, "#14805a");
  sb.addColorStop(1, "#0b5c3d");
  x.fillStyle = sb;
  x.fillRect(10 * s, 6 * s, w - 20 * s, 34 * s);
  x.strokeStyle = "#f6f3ea";
  x.lineWidth = 2 * s;
  x.strokeRect(14 * s, 10 * s, w - 28 * s, 26 * s);
  x.font = `800 ${20 * s}px Overpass, sans-serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fbfaf3";
  x.fillText("CAFÉ", w / 2, 24 * s);
  ex.font = x.font;
  ex.textAlign = "center";
  ex.textBaseline = "middle";
  ex.fillStyle = "#fff6dc";
  ex.fillText("CAFÉ", w / 2, 24 * s);
  /* glazing with interior */
  const gy = 50 * s,
    gh = h - gy - 8 * s;
  const ig = x.createLinearGradient(0, gy, 0, gy + gh);
  ig.addColorStop(0, "#5a4a38");
  ig.addColorStop(1, "#2a221a");
  x.fillStyle = ig;
  x.fillRect(12 * s, gy, w - 24 * s, gh);
  const eg = ex.createLinearGradient(0, gy, 0, gy + gh);
  eg.addColorStop(0, "#ffd59a");
  eg.addColorStop(0.6, "#e09a52");
  eg.addColorStop(1, "#6a3c18");
  ex.fillStyle = eg;
  ex.fillRect(12 * s, gy, w - 24 * s, gh);
  /* pendant lamps, counter, menu board */
  for (let i = 0; i < 5; i++) {
    const px = (40 + i * 55) * s;
    x.fillStyle = "#ffe2a8";
    x.beginPath();
    x.arc(px, gy + 14 * s, 5 * s, 0, 7);
    x.fill();
    ex.fillStyle = "#fff4d0";
    ex.beginPath();
    ex.arc(px, gy + 14 * s, 6 * s, 0, 7);
    ex.fill();
  }
  x.fillStyle = "#2b5e52";
  x.fillRect(30 * s, gy + 22 * s, 80 * s, 26 * s);
  ex.fillStyle = "#3b2a18";
  ex.fillRect(30 * s, gy + 22 * s, 80 * s, 26 * s);
  x.fillStyle = "#f2ecd8";
  for (let k = 0; k < 4; k++)
    x.fillRect(36 * s, gy + (27 + k * 5) * s, (40 + (k % 2) * 25) * s, 2 * s);
  x.fillStyle = "#7a4a2a";
  x.fillRect(12 * s, gy + gh - 34 * s, w - 24 * s, 34 * s);
  ex.fillStyle = "#4a2a12";
  ex.fillRect(12 * s, gy + gh - 34 * s, w - 24 * s, 34 * s);
  x.fillStyle = "#b9b6ad";
  x.fillRect(12 * s, gy + gh - 36 * s, w - 24 * s, 3 * s);
  /* reflections */
  x.save();
  x.globalAlpha = 0.18;
  x.fillStyle = "#fff";
  x.beginPath();
  x.moveTo(20 * s, gy);
  x.lineTo(80 * s, gy);
  x.lineTo(20 * s, gy + gh);
  x.fill();
  x.beginPath();
  x.moveTo(170 * s, gy);
  x.lineTo(200 * s, gy);
  x.lineTo(140 * s, gy + gh);
  x.lineTo(120 * s, gy + gh);
  x.fill();
  x.restore();
  rx.fillStyle = "#1c1c1c";
  rx.fillRect(12 * s, gy, w - 24 * s, gh);
  /* aluminium mullions, door */
  x.fillStyle = "#c8cbcc";
  ex.fillStyle = "#000";
  for (const mx of [12, 82, 150, 218, 286]) {
    x.fillRect(mx * s, gy, 3 * s, gh);
    ex.fillRect(mx * s, gy, 3 * s, gh);
  }
  x.fillRect(12 * s, gy, w - 24 * s, 3 * s);
  x.fillRect(12 * s, gy + gh - 3 * s, w - 24 * s, 3 * s);
  x.fillStyle = "#9aa0a3";
  x.fillRect(146 * s, gy + gh * 0.45, 2 * s, 18 * s);
  x.fillRect(156 * s, gy + gh * 0.45, 2 * s, 18 * s);
  return {
    map: tex(c, { wrap: false }),
    emis: tex(ec, { wrap: false }),
    rough: tex(rc, { wrap: false, srgb: false }),
  };
}

/* JKR-style green sign board face */
function signTex(text, sub) {
  const w = 1024,
    h = 230,
    [c, x] = cv(w, h);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#14805a");
  g.addColorStop(0.55, "#0e6b47");
  g.addColorStop(1, "#0b5c3d");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = "#f6f3ea";
  x.lineWidth = 9;
  x.beginPath();
  x.roundRect(20, 20, w - 40, h - 40, 18);
  x.stroke();
  x.fillStyle = "#fbfaf3";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `800 ${sub ? 84 : 96}px Overpass, "Arial Narrow", sans-serif`;
  x.fillText(text, w / 2, sub ? h * 0.42 : h * 0.53);
  if (sub) {
    x.font = "600 44px Overpass, sans-serif";
    x.globalAlpha = 0.85;
    x.fillText(sub, w / 2, h * 0.74);
  }
  /* faint weathering */
  const f = field(128, 32, 8, 3, text.length * 7),
    [nc, nx] = cv(128, 32);
  paint(nx, 128, 32, (i, d, p) => {
    d[p] = d[p + 1] = d[p + 2] = 255;
    d[p + 3] = clamp((f[i] - 0.55) * 160, 0, 40);
  });
  x.globalAlpha = 1;
  x.drawImage(nc, 0, 0, w, h);
  return tex(c, { wrap: false });
}

/* ---------- aerial perspective: sun-tinted haze and low morning mist, patched into every material ---------- */
const FOGU = {
  fogSunDir: { value: new V3(0, 1, 0) },
  fogSunCol: { value: new THREE.Color(0) },
  fogMist: { value: new V3(0, 60, 1500) },
};
const fogInj = (sh) => {
  Object.assign(sh.uniforms, FOGU);
};
THREE.Material.prototype.onBeforeCompile = function (sh) {
  fogInj(sh);
};
THREE.ShaderChunk.fog_pars_vertex =
  "#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWP;\n#endif";
THREE.ShaderChunk.fog_vertex =
  "#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogWP = cameraPosition + (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;\n#endif";
THREE.ShaderChunk.fog_pars_fragment =
  "#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWP; uniform float fogNear; uniform float fogFar; uniform vec3 fogSunDir; uniform vec3 fogSunCol; uniform vec3 fogMist;\n#endif";
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  vec3 fogD = vFogWP - cameraPosition; float fogL = max(length(fogD), 1e-3);
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  float fogM = fogMist.x * exp(-max(vFogWP.y, 0.) / max(fogMist.y, 1.)) * (1. - exp(-fogL / fogMist.z));
  fogFactor = clamp(fogFactor + fogM * (1. - fogFactor), 0., 1.);
  vec3 fogC = fogColor + fogSunCol * pow(max(dot(fogD / fogL, fogSunDir), 0.), 6.);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor);
#endif`;

/* ---------- sky: gradient, sun, moon, stars, a lit cloud deck and hazy ridges of the Titiwangsa range ---------- */
const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p; gl_Position.z = p.w * .99999; }`;
const SKY_FS = `
uniform vec3 uZen, uHor, uSun, uSunDir, uMoonDir, uCLit, uCShade, uFog, uFogSun, uMtn;
uniform float uSunI, uMoonI, uGlow, uNight, uTime, uDisc, uCOff, uCover;
varying vec3 vDir;
float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
float ridge(float a, float s, float o){ float v = 0., amp = .5, fr = 1.; for (int i = 0; i < 6; i++){ float n = n1(a * fr * s + o + float(i) * 13.7); v += amp * (i < 2 ? n : 1. - abs(n * 2. - 1.)); fr *= 2.1; amp *= .48; } return v; }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < CL_OCT; i++){ v += a * n2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
void main(){
  vec3 d = normalize(vDir); float h = d.y, s = dot(d, uSunDir), sp = max(s, 0.);
  vec2 az2 = normalize(d.xz + 1e-5), s2 = normalize(uSunDir.xz + 1e-5); float face = max(0., dot(az2, s2));
  vec3 col = mix(uHor, uZen, pow(clamp(h, 0., 1.), .5));
  col += uSun * exp(-max(h, 0.) * 6.) * (.15 + .85 * pow(face, 3.)) * uGlow * .55;
  col += uSun * (pow(sp, 8.) * .3 + pow(sp, 64.) * .55 + pow(sp, 700.) * 2.6) * uSunI * (.3 + uGlow * .7);
  vec3 fogc = uFog + uFogSun * pow(sp, 6.);
  col = mix(fogc, col, smoothstep(-.004, .075, h));
  float disc = smoothstep(.99984, .99993, s) * step(.0001, uSunI);
  float moon = smoothstep(.99962, .99972, dot(d, uMoonDir));
  float star = 0.;
  if (uNight > .01 && uDisc > .5) { vec3 p = d * 260.; float r = hash3(floor(p)); star = step(.9978, r) * smoothstep(.16, .0, length(fract(p) - .5)) * smoothstep(.02, .3, h) * (.55 + .45 * sin(uTime * 2.3 + r * 97.)); }
  /* cloud deck */
  if (h > 0.) {
    vec2 uv = d.xz / (h + .09) * 1.1 + vec2(uCOff, uCOff * .3);
    float n = fbm(uv), cov = smoothstep(1. - uCover, 1.22 - uCover, n);
    float ci = fbm(vec2(uv.x * .3 + 7., uv.y * 2.4)), cir = smoothstep(.56, .86, ci) * .6;
    float dens = max(cov, cir) * smoothstep(0., .06, h) * (1. - smoothstep(.9991, .99986, s) * .85);
    float ns = fbm(uv + s2 * .22), lit = clamp(.62 + (n - ns) * 4., 0., 1.);
    vec3 cc = mix(uCShade, uCLit, lit * (1. - cov * .35) + .2 * (1. - cov));
    cc += uSun * pow(sp, 5.) * (1.15 - dens) * 1.8 * uGlow;
    cc = mix(cc, fogc, smoothstep(.09, 0., h) * .6);
    col = mix(col, cc, dens * .94);
    disc *= 1. - dens * .9; moon *= 1. - dens * .9; star *= 1. - dens;
  }
  col += uSun * disc * 32. * uDisc;
  col += vec3(.92, .95, 1.) * moon * 2.2 * uMoonI * uDisc + vec3(.35, .45, .8) * pow(max(dot(d, uMoonDir), 0.), 160.) * .25 * uMoonI;
  col += vec3(.9, .94, 1.) * star * uNight * 2.4;
  /* ridges: far range hazier, near range darker; taller to the north-east */
  float az = atan(d.x, -d.z);
  float rf = .012 + .05 * ridge(az, 2.4, 3.) * (.45 + .55 * smoothstep(-.4, 1.3, az));
  float rn = .004 + .03 * ridge(az, 5.2, 41.) * (.5 + .5 * smoothstep(-.8, 1., az));
  float base = smoothstep(-.014, .014, h);
  vec3 mf = mix(fogc, uMtn, .42 * base), mn = mix(fogc, uMtn * .78, .68 * base);
  float ef = smoothstep(rf + .0009, rf - .0009, h), en = smoothstep(rn + .0009, rn - .0009, h);
  vec3 rim = uSun * pow(sp, 24.) * uGlow * 1.2;
  col = mix(col, mf + rim * smoothstep(rf - .004, rf, h), ef);
  col = mix(col, mn + rim * .6 * smoothstep(rn - .003, rn, h), en);
  gl_FragColor = vec4(col, 1.);
}`;

/* palette keyframes by sun elevation (degrees); m = morning overrides (sunrise is pinker, cooler and misty) */
const PAL_RAW = [
  [
    -90,
    {
      zen: "#03081a",
      hor: "#0f1a33",
      sun: "#ff9a5a",
      sunI: 0,
      moonI: 1,
      hs: "#3a5090",
      hg: "#10141e",
      hi: 0.52,
      fog: "#101a2e",
      ff: 5200,
      cloud: "#26314e",
      cloudS: "#0e1426",
      glow: 0,
      night: 1,
      exp: 1.14,
      mtn: "#080e1c",
      fogSun: "#000000",
      cover: 0.36,
      mist: 0.05,
    },
  ],
  [
    -10,
    {
      zen: "#061030",
      hor: "#17264a",
      sun: "#ff8a4a",
      sunI: 0,
      moonI: 1,
      hs: "#3a5090",
      hg: "#10141e",
      hi: 0.52,
      fog: "#15203a",
      ff: 5200,
      cloud: "#2e3a5c",
      cloudS: "#121a30",
      glow: 0.05,
      night: 1,
      exp: 1.12,
      mtn: "#0a1224",
      fogSun: "#000000",
      cover: 0.38,
      mist: 0.08,
    },
  ],
  [
    -5,
    {
      zen: "#0f1f4e",
      hor: "#5d5276",
      sun: "#ff6e3a",
      sunI: 0,
      moonI: 0.7,
      hs: "#40548e",
      hg: "#141820",
      hi: 0.46,
      fog: "#3e4568",
      ff: 4800,
      cloud: "#7a6a8e",
      cloudS: "#2a2c48",
      glow: 0.7,
      night: 0.85,
      exp: 1.02,
      mtn: "#222846",
      fogSun: "#3a2030",
      cover: 0.44,
      mist: 0.2,
      m: { hor: "#6a6488", fog: "#4a5070", cloud: "#8a7a9e", mist: 0.4 },
    },
  ],
  [
    -1,
    {
      zen: "#22407e",
      hor: "#f2864a",
      sun: "#ff6a2a",
      sunI: 0.35,
      moonI: 0.25,
      hs: "#6672b0",
      hg: "#3a2a20",
      hi: 0.62,
      fog: "#b0706a",
      ff: 4200,
      cloud: "#ff9a68",
      cloudS: "#5a4466",
      glow: 1.5,
      night: 0.45,
      exp: 1.05,
      mtn: "#46324e",
      fogSun: "#a0401a",
      cover: 0.5,
      mist: 0.25,
      m: {
        hor: "#ff9a7a",
        zen: "#3a5a9a",
        fog: "#c08a8a",
        cloud: "#ffb090",
        cloudS: "#6a5a7e",
        sun: "#ff8050",
        fogSun: "#a05040",
        mist: 0.38,
        mtn: "#564862",
      },
    },
  ],
  [
    4,
    {
      zen: "#3561a2",
      hor: "#ff9f55",
      sun: "#ffa050",
      sunI: 2.7,
      moonI: 0,
      hs: "#8ea4d6",
      hg: "#6a5038",
      hi: 0.78,
      fog: "#dc9a70",
      ff: 4400,
      cloud: "#ffc48a",
      cloudS: "#86677a",
      glow: 1.25,
      night: 0.1,
      exp: 1,
      mtn: "#64505e",
      fogSun: "#c06020",
      cover: 0.5,
      mist: 0.2,
      m: {
        hor: "#ffb894",
        zen: "#4672b4",
        fog: "#e2b2a0",
        cloud: "#ffd4b8",
        cloudS: "#9a8aa6",
        sun: "#ffb080",
        fogSun: "#b07058",
        mist: 0.32,
        mtn: "#766a84",
      },
    },
  ],
  [
    11,
    {
      zen: "#3874c2",
      hor: "#f2cfa2",
      sun: "#ffd2a0",
      sunI: 3.1,
      moonI: 0,
      hs: "#9cbce6",
      hg: "#5d5440",
      hi: 0.78,
      fog: "#d6cbb4",
      ff: 6200,
      cloud: "#fff0dc",
      cloudS: "#aca6b6",
      glow: 0.45,
      night: 0,
      exp: 1,
      mtn: "#788690",
      fogSun: "#8a6030",
      cover: 0.46,
      mist: 0.08,
      m: { fog: "#d8d4cc", mist: 0.18, cloudS: "#b8b6c8" },
    },
  ],
  [
    25,
    {
      zen: "#2e6cc2",
      hor: "#bad4ec",
      sun: "#fff0dc",
      sunI: 3.4,
      moonI: 0,
      hs: "#a8c8f0",
      hg: "#5c5844",
      hi: 0.8,
      fog: "#bccfe0",
      ff: 8000,
      cloud: "#ffffff",
      cloudS: "#bcc4d4",
      glow: 0.15,
      night: 0,
      exp: 1,
      mtn: "#7790a6",
      fogSun: "#4a4030",
      cover: 0.42,
      mist: 0.04,
    },
  ],
  [
    90,
    {
      zen: "#2a62bf",
      hor: "#b4d0ee",
      sun: "#fff6ea",
      sunI: 3.6,
      moonI: 0,
      hs: "#a4c6f0",
      hg: "#5e5a46",
      hi: 0.85,
      fog: "#b6cce0",
      ff: 8500,
      cloud: "#ffffff",
      cloudS: "#c2cadc",
      glow: 0.1,
      night: 0,
      exp: 1,
      mtn: "#7892aa",
      fogSun: "#3a3428",
      cover: 0.4,
      mist: 0.03,
    },
  ],
];
const toVal = (v) => (typeof v === "string" ? new THREE.Color(v) : v);
const PAL = PAL_RAW.map(([e, o]) => {
  const p = { e, m: {} };
  for (const k in o) if (k !== "m") p[k] = toVal(o[k]);
  for (const k in o.m || {}) p.m[k] = toVal(o.m[k]);
  return p;
});
const mix = (a, b, t) =>
  a instanceof THREE.Color ? a.clone().lerp(b, t) : lerp(a, b, t);
function palette(e, morn = 0) {
  let i = 0;
  while (i < PAL.length - 2 && e > PAL[i + 1].e) i++;
  const a = PAL[i],
    b = PAL[i + 1],
    t = sstep(0, 1, clamp((e - a.e) / (b.e - a.e), 0, 1)),
    o = {};
  for (const k in a) {
    if (k === "m" || k === "e") continue;
    const va = morn && a.m[k] !== undefined ? mix(a[k], a.m[k], morn) : a[k],
      vb = morn && b.m[k] !== undefined ? mix(b[k], b.m[k], morn) : b[k];
    o[k] = mix(va, vb, t);
  }
  return o;
}

/* screen-space light shafts streaming from the sun */
const RAYS_FS = `uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uAmt; uniform vec3 uCol; varying vec2 vUv;
void main(){
  vec4 base = texture2D(tDiffuse, vUv);
  if (uAmt <= 0.001) { gl_FragColor = base; return; }
  vec2 dl = (vUv - uSun) * (.92 / float(RAY_N)); vec2 uv = vUv; float il = 1., acc = 0.;
  for (int i = 0; i < RAY_N; i++) { uv -= dl; vec3 c = texture2D(tDiffuse, clamp(uv, 0., 1.)).rgb; acc += max(dot(c, vec3(.3, .59, .11)) - 1.15, 0.) * il; il *= .955; }
  gl_FragColor = vec4(base.rgb + uCol * acc * uAmt / float(RAY_N), base.a);
}`;

/* ---------- geometry helpers ---------- */
function parsePath(d, step = 6) {
  const tk = d.match(/[MLCS]|-?\d*\.?\d+/g),
    out = [];
  let i = 0,
    cmd = "",
    p = [0, 0],
    lastC = null,
    subs = [];
  const num = () => +tk[i++];
  const cub = (a, b, c, e) => {
    const n = Math.max(
      4,
      Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]) / step),
    );
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        u = 1 - t;
      out.push([
        u * u * u * a[0] +
          3 * u * u * t * b[0] +
          3 * u * t * t * c[0] +
          t * t * t * e[0],
        u * u * u * a[1] +
          3 * u * u * t * b[1] +
          3 * u * t * t * c[1] +
          t * t * t * e[1],
      ]);
    }
  };
  while (i < tk.length) {
    if (/[MLCS]/.test(tk[i])) cmd = tk[i++];
    if (cmd === "M") {
      if (out.length) subs.push(out.splice(0));
      p = [num(), num()];
      out.push(p);
      lastC = null;
      cmd = "L";
    } else if (cmd === "L") {
      p = [num(), num()];
      out.push(p);
      lastC = null;
    } else if (cmd === "C") {
      const b = [num(), num()],
        c = [num(), num()],
        e = [num(), num()];
      cub(p, b, c, e);
      lastC = c;
      p = e;
    } else if (cmd === "S") {
      const b = lastC ? [2 * p[0] - lastC[0], 2 * p[1] - lastC[1]] : p,
        c = [num(), num()],
        e = [num(), num()];
      cub(p, b, c, e);
      lastC = c;
      p = e;
    } else i++;
  }
  if (out.length) subs.push(out);
  return subs;
}
function bezPts(R, n = 90) {
  const o = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n,
      u = 1 - t,
      c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    o.push([
      c.reduce((s, v, j) => s + v * R[j][0], 0),
      c.reduce((s, v, j) => s + v * R[j][1], 0),
    ]);
  }
  return o;
}
function densify(pts, step) {
  const o = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++)
      o.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return o;
}
/* flat strip along a polyline; u across (0..1), v = distance / period */
function ribbon(pts, w, y, period = 100, off = 0) {
  const n = pts.length,
    pos = new Float32Array(n * 6),
    uv = new Float32Array(n * 4),
    idx = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0],
      dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const nx = -dz,
      nz = dx,
      o1 = off - w / 2,
      o2 = off + w / 2;
    if (i)
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    pos.set(
      [
        pts[i][0] + nx * o1,
        y,
        pts[i][1] + nz * o1,
        pts[i][0] + nx * o2,
        y,
        pts[i][1] + nz * o2,
      ],
      i * 6,
    );
    uv.set([0, acc / period, 1, acc / period], i * 4);
    if (i) {
      const q = i * 2;
      idx.push(q - 2, q, q - 1, q - 1, q, q + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const t = ix[k + 1];
      ix[k + 1] = ix[k + 2];
      ix[k + 2] = t;
    }
    g.computeVertexNormals();
  }
  return g;
}
/* vertical strip along a polyline (curbs) */
function wallStrip(pts, off, y0, y1, period = 8) {
  const n = pts.length,
    pos = new Float32Array(n * 6),
    uv = new Float32Array(n * 4),
    idx = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0],
      dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const x = pts[i][0] - dz * off,
      z = pts[i][1] + dx * off;
    if (i)
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    pos.set([x, y0, z, x, y1, z], i * 6);
    uv.set([acc / period, 0, acc / period, 1], i * 4);
    if (i) {
      const q = i * 2;
      idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/* hip roof over a W×D footprint */
function hipRoof(W, D, rise, over) {
  const a = W / 2 + over,
    b = D / 2 + over,
    r = Math.max(0, a - b),
    P = [],
    U = [];
  const quad = (p, uv) => {
    P.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
    U.push(...uv[0], ...uv[1], ...uv[2], ...uv[0], ...uv[2], ...uv[3]);
  };
  const tri = (p, uv) => {
    P.push(...p[0], ...p[1], ...p[2]);
    U.push(...uv[0], ...uv[1], ...uv[2]);
  };
  const sl = Math.hypot(b, rise) / 10,
    k = 1 / 10;
  quad(
    [
      [-a, 0, b],
      [a, 0, b],
      [r, rise, 0],
      [-r, rise, 0],
    ],
    [
      [-a * k, 0],
      [a * k, 0],
      [r * k, sl],
      [-r * k, sl],
    ],
  );
  quad(
    [
      [a, 0, -b],
      [-a, 0, -b],
      [-r, rise, 0],
      [r, rise, 0],
    ],
    [
      [-a * k, 0],
      [a * k, 0],
      [r * k, sl],
      [-r * k, sl],
    ],
  );
  const sl2 = Math.hypot(a - r, rise) / 10;
  tri(
    [
      [a, 0, b],
      [a, 0, -b],
      [r, rise, 0],
    ],
    [
      [-b * k, 0],
      [b * k, 0],
      [0, sl2],
    ],
  );
  tri(
    [
      [-a, 0, -b],
      [-a, 0, b],
      [-r, rise, 0],
    ],
    [
      [-b * k, 0],
      [b * k, 0],
      [0, sl2],
    ],
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}

/* foliage lets low sun glow through it when backlit */
const FOL = {
  uSunV: { value: new V3(0, 1, 0) },
  uSunC: { value: new THREE.Color(0) },
};
function foliage(m, k = 1) {
  m.onBeforeCompile = (sh) => {
    fogInj(sh);
    sh.uniforms.uSunV = FOL.uSunV;
    sh.uniforms.uSunC = FOL.uSunC;
    sh.fragmentShader =
      "uniform vec3 uSunV; uniform vec3 uSunC;\n" +
      sh.fragmentShader.replace(
        "#include <opaque_fragment>",
        "outgoingLight += diffuseColor.rgb * uSunC * pow(max(dot(normalize(-vViewPosition), uSunV), 0.), 4.) * " +
          k.toFixed(2) +
          ";\n#include <opaque_fragment>",
      );
  };
  m.customProgramCacheKey = () => "fol" + k;
  return m;
}
/* cloud billboards: lit tops, shaded bellies and a silver lining when the sun is behind them */
const CLU = {
  uLit: { value: new THREE.Color(1, 1, 1) },
  uShade: { value: new THREE.Color(0.7, 0.74, 0.82) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSunV: { value: new V3(0, 1, 0) },
  uGlow: { value: 0 },
};
const CLOUD_VS = `#include <fog_pars_vertex>
varying vec2 vUv; varying vec3 vView;
void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(0., 0., 0., 1.);
  mvPosition.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  vView = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const CLOUD_FS = `uniform sampler2D map; uniform vec3 uLit, uShade, uSunCol, uSunV; uniform float uGlow, uOpacity;
varying vec2 vUv; varying vec3 vView;
#include <fog_pars_fragment>
void main(){ vec4 t = texture2D(map, vUv); if (t.a < .01) discard;
  float tw = pow(max(dot(normalize(vView), uSunV), 0.), 5.);
  vec3 c = mix(uShade, uLit, smoothstep(.45, 1., t.r));
  c += uSunCol * tw * pow(1. - t.a, 1.5) * 3. * uGlow + uSunCol * tw * .22 * uGlow;
  gl_FragColor = vec4(c, t.a * uOpacity);
  #include <fog_fragment>
}`;
function cloudMat(map, op) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...CLU,
      map: { value: map },
      uOpacity: { value: op },
    },
    vertexShader: CLOUD_VS,
    fragmentShader: CLOUD_FS,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
}

/* ======================================================================= */
export async function createWorld({
  mount,
  labels,
  CAFES,
  Z,
  L,
  zsize,
  nav,
  insets,
}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "high-performance",
    stencil: false,
  });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL2 unavailable");
  maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.domElement.className = "gl";
  mount.appendChild(renderer.domElement);
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load("800 40px Overpass"),
        document.fonts.load("600 40px Overpass"),
      ]),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
  } catch (e) {}
  buildTextures();
  buildTextures2();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 4, 40000);
  scene.fog = new THREE.Fog(0xbccfe0, 2000, 9000);

  /* sky dome follows the camera */
  const C = () => ({ value: new THREE.Color() });
  const skyU = {
    uZen: C(),
    uHor: C(),
    uSun: C(),
    uCLit: C(),
    uCShade: C(),
    uFog: C(),
    uFogSun: C(),
    uMtn: C(),
    uSunDir: { value: new V3(0, 1, 0) },
    uMoonDir: { value: new V3(0, 1, 0) },
    uSunI: { value: 1 },
    uMoonI: { value: 0 },
    uGlow: { value: 0 },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uDisc: { value: 1 },
    uCOff: { value: 0 },
    uCover: { value: 0.45 },
  };
  const CL_DEF = { CL_OCT: TIER === "low" ? 4 : 5 };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU,
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
    defines: CL_DEF,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);
  /* environment (image-based light) rendered from the sky */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(),
    envU = THREE.UniformsUtils.clone(skyU);
  envScene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(100, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: envU,
        vertexShader: SKY_VS,
        fragmentShader: SKY_FS,
        defines: { CL_OCT: 4 },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    ),
  );
  let envRT = null,
    envE = 999,
    envM = -1,
    envT = -9,
    shadowDirty = true;

  const hemi = new THREE.HemisphereLight(0xa8c8f0, 0x5c5844, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { near: 10, far: 6000 });
  scene.add(sun, sun.target);

  /* post: MSAA HDR target, bloom, tone map, grade */
  const sz = new THREE.Vector2();
  const rt = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    samples: Q.msaa,
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const rays = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uSun: { value: new THREE.Vector2(0.5, 0.8) },
      uAmt: { value: 0 },
      uCol: { value: new THREE.Color() },
    },
    defines: { RAY_N: TIER === "ultra" ? 56 : 32 },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: RAYS_FS,
  });
  rays.enabled = TIER !== "low";
  composer.addPass(rays);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(512, 512),
    0.35,
    0.55,
    1.3,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uVig: { value: 0.28 },
      uSat: { value: 1.08 },
      uWarm: { value: 0 },
    },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uWarm; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(.2126,.7152,.0722));
        c.rgb = mix(vec3(l), c.rgb, uSat);
        c.rgb = mix(c.rgb, c.rgb * vec3(1.06, 1., .9), uWarm * smoothstep(.15, .9, l));
        c.rgb = mix(c.rgb, c.rgb * vec3(.92, 1., 1.08), uWarm * (1. - smoothstep(.0, .35, l)) * .6);
        vec2 q = vUv - .5; c.rgb *= 1. - uVig * dot(q, q) * 2.2;
        c.rgb = (c.rgb - .5) * 1.04 + .5;
        gl_FragColor = c; }`,
  });
  composer.addPass(grade);

  /* planar reflections for the lake and river (ultra tier): one mirrored render shared by all water */
  const WATER = [];
  const RU = {
    tex: { value: null },
    texM: { value: new THREE.Matrix4() },
    on: { value: 0 },
  };
  const REFL = Q.refl
    ? {
        rt: new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }),
        cam: new THREE.PerspectiveCamera(),
      }
    : null;
  if (REFL) {
    RU.tex.value = REFL.rt.texture;
    RU.on.value = 1;
  }
  const rM = new THREE.Matrix4(),
    rPos = new V3(),
    rLook = new V3(),
    rUp = new V3(),
    rPlane = new THREE.Plane(),
    rClip = new THREE.Vector4(),
    rQ = new THREE.Vector4(),
    Y0 = new V3(0, 1, 0),
    WY = 1;
  function renderReflection() {
    if (!REFL || REFL.off || !WATER.length) return;
    const cam = REFL.cam;
    rM.extractRotation(camera.matrixWorld);
    rPos.copy(camera.position);
    rPos.y = 2 * WY - rPos.y;
    rLook.set(0, 0, -1).applyMatrix4(rM).add(camera.position);
    rLook.y = 2 * WY - rLook.y;
    rUp.set(0, 1, 0).applyMatrix4(rM);
    rUp.y = -rUp.y;
    cam.position.copy(rPos);
    cam.up.copy(rUp);
    cam.lookAt(rLook);
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    RU.texM.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse);
    rPlane
      .setFromNormalAndCoplanarPoint(Y0, new V3(0, WY, 0))
      .applyMatrix4(cam.matrixWorldInverse);
    rClip.set(
      rPlane.normal.x,
      rPlane.normal.y,
      rPlane.normal.z,
      rPlane.constant,
    );
    const e = cam.projectionMatrix.elements;
    rQ.set(
      (Math.sign(rClip.x) + e[8]) / e[0],
      (Math.sign(rClip.y) + e[9]) / e[5],
      -1,
      (1 + e[10]) / e[14],
    );
    rClip.multiplyScalar(2 / rClip.dot(rQ));
    e[2] = rClip.x;
    e[6] = rClip.y;
    e[10] = rClip.z + 1;
    e[14] = rClip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    for (const m of WATER) m.visible = false;
    sky.position.copy(cam.position);
    const au = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(REFL.rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = au;
    for (const m of WATER) m.visible = true;
    sky.position.copy(camera.position);
  }

  /* shared materials that react to light state */
  const LIT = {
    windows: [],
    fronts: [],
    lamps: [],
    pools: [],
    heads: [],
    tails: [],
    cloud: [],
    stars: null,
  };
  const world = new THREE.Group();
  scene.add(world);
  const anim = []; /* per-frame callbacks for the current build */
  const pick = []; /* raycast targets */
  let LK = null,
    LC = null,
    ZP = {},
    POS = {},
    ANCH = {},
    status = "open";
  const SHARED = new Set();
  const collectShared = () => {
    const add = (v) => {
      if (!v) return;
      if (v.isTexture) SHARED.add(v);
      else if (Array.isArray(v)) v.forEach(add);
      else if (typeof v === "object") Object.values(v).forEach(add);
    };
    add(T);
  };
  collectShared();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const add = (m, o = {}) => {
    if (o.cast) m.castShadow = true;
    if (o.recv !== false) m.receiveShadow = true;
    (o.to || world).add(m);
    return m;
  };
  function disposeWorld() {
    world.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material)
        [].concat(o.material).forEach((m) => {
          for (const k in m)
            if (m[k] && m[k].isTexture && !SHARED.has(m[k])) m[k].dispose();
          m.dispose();
        });
    });
    world.clear();
    anim.length = 0;
    pick.length = 0;
    WATER.length = 0;
    for (const k in LIT) if (Array.isArray(LIT[k])) LIT[k].length = 0;
    labels.innerHTML = "";
  }

  /* extra textures made once */
  {
    const w = 256,
      r = rng(301),
      [c, x] = cv(w, w);
    x.fillStyle = "#6d5a4c";
    x.fillRect(0, 0, w, w);
    const B = 16,
      Bh = 8,
      cols = ["#9c4a36", "#a65640", "#8f4332", "#b0614a", "#94473a"];
    for (let y = 0; y < w; y += B)
      for (let X = 0; X < w; X += B) {
        const herring = ((X + y) / B) % 2 === 0;
        for (let k = 0; k < 2; k++) {
          x.fillStyle =
            (y / B) % 6 === 5
              ? r() < 0.5
                ? "#8c8a84"
                : "#7d7b76"
              : cols[(r() * cols.length) | 0];
          if (herring) x.fillRect(X + 1, y + k * Bh + 1, B - 2, Bh - 2);
          else x.fillRect(X + k * Bh + 1, y + 1, Bh - 2, B - 2);
        }
      }
    const f = field(w, w, 8, 3, 303);
    const im = x.getImageData(0, 0, w, w);
    for (let i = 0; i < w * w; i++) {
      const k = 0.85 + f[i] * 0.3;
      im.data[i * 4] *= k;
      im.data[i * 4 + 1] *= k;
      im.data[i * 4 + 2] *= k;
    }
    x.putImageData(im, 0, 0);
    T.paver = tex(c);
    T.paverN = tex(normalMap(heightOf(x, w, w), w, w, 2), { srgb: false });
    const [cc, cx] = cv(64, 16);
    for (let i = 0; i < 4; i++) {
      cx.fillStyle = i % 2 ? "#1d1d1d" : "#e9e6dc";
      cx.fillRect(i * 16, 0, 16, 16);
    }
    T.curb = tex(cc);
    const [dc, dx] = cv(128, 128),
      df = field(128, 128, 8, 4, 307);
    paint(dx, 128, 128, (i, d, p) => {
      const v = 0.75 + df[i] * 0.5;
      d[p] = 112 * v;
      d[p + 1] = 96 * v;
      d[p + 2] = 72 * v;
      d[p + 3] = 255;
    });
    T.mud = tex(dc);
    collectShared();
  }

  /* ---------- ground ---------- */
  function buildGround() {
    const W = LC.W,
      H = LC.H,
      M = 700,
      x0 = -M,
      z0 = -M,
      MW = W + 2 * M,
      MH = H + 2 * M;
    const px = Q.ground,
      s = px / MW,
      ph = Math.round(MH * s),
      r = rng(77);
    const [c, x] = cv(px, ph);
    /* large and medium tonal variation */
    const nw = 160,
      nh = Math.round((nw * MH) / MW),
      n1 = field(nw, nh, 3, 4, 401),
      n2 = field(nw * 2, nh * 2, 10, 3, 402),
      [nc, nx] = cv(nw, nh),
      [mc, mx] = cv(nw * 2, nh * 2);
    paint(nx, nw, nh, (i, d, p) => {
      const t = n1[i];
      const a = [74, 104, 46],
        b = [98, 122, 58],
        y = [136, 138, 76];
      const k = sstep(0.3, 0.75, t),
        j = sstep(0.62, 0.85, t);
      d[p] = lerp(lerp(a[0], b[0], k), y[0], j);
      d[p + 1] = lerp(lerp(a[1], b[1], k), y[1], j);
      d[p + 2] = lerp(lerp(a[2], b[2], k), y[2], j);
      d[p + 3] = 255;
    });
    x.imageSmoothingQuality = "high";
    x.drawImage(nc, 0, 0, px, ph);
    paint(mx, nw * 2, nh * 2, (i, d, p) => {
      const v = n2[i];
      d[p] = d[p + 1] = d[p + 2] = v * 255;
      d[p + 3] = 255;
    });
    x.save();
    x.globalCompositeOperation = "overlay";
    x.globalAlpha = 0.35;
    x.drawImage(mc, 0, 0, px, ph);
    x.restore();
    x.setTransform(s, 0, 0, s, M * s, M * s);
    /* dusty verges along the road */
    const road = [
      [-M, LC.road[0][1]],
      ...bezPts(LC.road),
      [W + M, LC.road[3][1]],
    ];
    x.lineJoin = "round";
    x.lineCap = "round";
    x.strokeStyle = "rgba(128,112,78,.45)";
    x.lineWidth = 130;
    x.beginPath();
    road.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.stroke();
    x.strokeStyle = "rgba(104,120,62,.6)";
    x.lineWidth = 104;
    x.stroke();
    /* worn grass round the zones */
    for (const k in ZP) {
      const z = ZP[k];
      const g = x.createRadialGradient(
        z.x + z.w / 2,
        z.y + z.h / 2,
        10,
        z.x + z.w / 2,
        z.y + z.h / 2,
        Math.max(z.w, z.h) * 0.7,
      );
      g.addColorStop(0, "rgba(120,128,70,.35)");
      g.addColorStop(1, "rgba(120,128,70,0)");
      x.fillStyle = g;
      x.fillRect(z.x - 200, z.y - 200, z.w + 400, z.h + 400);
    }
    /* lake bank */
    const lake = lakePts();
    x.fillStyle = "rgba(110,96,64,.9)";
    x.strokeStyle = "rgba(122,108,70,.85)";
    x.lineWidth = 18;
    x.beginPath();
    lake.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.closePath();
    x.fill();
    x.stroke();
    x.strokeStyle = "rgba(70,96,40,.5)";
    x.lineWidth = 34;
    x.stroke();
    /* football field with mowing stripes */
    const [fx, fz, fw, fh] = LC.park;
    x.save();
    x.beginPath();
    x.rect(fx, fz, fw, fh);
    x.clip();
    for (let i = -10; i < fw / 14 + 10; i++) {
      x.fillStyle = i % 2 ? "#5d9a3e" : "#4f8a35";
      x.fillRect(fx + i * 14, fz - 10, 14, fh + 20);
    }
    x.restore();
    x.strokeStyle = "rgba(245,245,236,.9)";
    x.lineWidth = 1.4;
    x.strokeRect(fx + 6, fz + 6, fw - 12, fh - 12);
    x.beginPath();
    x.moveTo(fx + fw / 2, fz + 6);
    x.lineTo(fx + fw / 2, fz + fh - 6);
    x.stroke();
    x.beginPath();
    x.arc(fx + fw / 2, fz + fh / 2, fh * 0.17, 0, 7);
    x.stroke();
    x.strokeRect(fx + 6, fz + fh * 0.27, fw * 0.1, fh * 0.46);
    x.strokeRect(fx + fw - 6 - fw * 0.1, fz + fh * 0.27, fw * 0.1, fh * 0.46);
    /* goal-mouth wear */
    for (const gx of [fx + 14, fx + fw - 14]) {
      const g = x.createRadialGradient(gx, fz + fh / 2, 0, gx, fz + fh / 2, 22);
      g.addColorStop(0, "rgba(140,118,80,.7)");
      g.addColorStop(1, "rgba(140,118,80,0)");
      x.fillStyle = g;
      x.fillRect(gx - 25, fz + fh / 2 - 25, 50, 50);
    }
    /* scattered dirt and dark patches */
    for (let i = 0; i < 70; i++) {
      const px2 = -M + r() * MW,
        pz = -M + r() * MH,
        rr = 15 + r() * 60,
        g = x.createRadialGradient(px2, pz, 0, px2, pz, rr);
      const dirt = r() < 0.4;
      g.addColorStop(0, dirt ? "rgba(130,110,72,.35)" : "rgba(40,70,28,.3)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(px2 - rr, pz - rr, rr * 2, rr * 2);
    }
    /* fade the edges into plain grass so the clamp is invisible */
    x.setTransform(1, 0, 0, 1, 0, 0);
    const base = "rgba(96,120,57,",
      E = px * 0.08;
    [
      [0, 0, E, 0, 0, 0, E, ph],
      [px, 0, px - E, 0, px - E, 0, E, ph],
      [0, 0, 0, E, 0, 0, px, E],
      [0, ph, 0, ph - E, 0, ph - E, px, E],
    ].forEach(([a, b, c2, d, rx, ry, rw, rh]) => {
      const g = x.createLinearGradient(a, b, c2, d);
      g.addColorStop(0, base + "1)");
      g.addColorStop(1, base + "0)");
      x.fillStyle = g;
      x.fillRect(rx, ry, rw, rh);
    });
    const macro = tex(c, { wrap: false, flip: false });
    const BIG = 14000,
      P = [-BIG, 0, -BIG, BIG, 0, -BIG, BIG, 0, BIG, -BIG, 0, BIG],
      UV = [];
    for (let i = 0; i < 12; i += 3)
      UV.push((P[i] - x0) / MW, (P[i + 2] - z0) / MH);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.computeVertexNormals();
    const nrm = T.grassN;
    nrm.repeat.set(MW / 24, MH / 24);
    const m = std({
      map: macro,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.55,
    });
    m.onBeforeCompile = (sh) => {
      fogInj(sh);
      sh.uniforms.tDet = { value: T.grassD };
      sh.fragmentShader =
        "uniform sampler2D tDet;\n" +
        sh.fragmentShader.replace(
          "#include <map_fragment>",
          "#include <map_fragment>\n  diffuseColor.rgb *= texture2D(tDet, vNormalMapUv * .27).rgb * 2. * (.75 + .5 * texture2D(tDet, vNormalMapUv * .023).g);",
        );
    };
    add(new THREE.Mesh(g, m));
  }
  function lakePts() {
    const [lx, ly, lk] = LC.lake;
    return parsePath(
      "M650 150 C690 95 810 85 865 125 C905 170 855 250 785 258 C705 270 615 205 650 150Z",
      5,
    )[0].map(([a, b]) => [lx + (a - 755) * lk, ly + (b - 175) * lk]);
  }
  const roadAt = (x) => {
    const R = LC.road;
    if (x <= R[0][0]) return R[0][1];
    if (x >= R[3][0]) return R[3][1];
    const P = bezPts(R, 200);
    let best = P[0];
    for (const p of P) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
    return best[1];
  };

  /* ---------- roads, paths, water ---------- */
  function roadLine() {
    const R = LC.road;
    return densify(
      [
        [-6000, R[0][1]],
        [R[0][0] - 400, R[0][1]],
        ...bezPts(R, 120),
        [R[3][0] + 400, R[3][1]],
        [6000, R[3][1]],
      ],
      40,
    );
  }
  function buildRoads() {
    const line = roadLine();
    const rm = std({
      map: T.road.map,
      roughnessMap: T.road.rough,
      normalMap: T.road.norm,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    add(new THREE.Mesh(ribbon(line, 76, 0.35, 216), rm));
    const swm = std({
      map: T.conc,
      normalMap: T.concN,
      roughness: 0.9,
      color: 0xd9d4c8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const cm = std({ map: T.curb, roughness: 0.8, side: THREE.DoubleSide });
    for (const sgn of [-1, 1]) {
      add(new THREE.Mesh(ribbon(line, 12, 1.3, 12, sgn * 44), swm));
      add(new THREE.Mesh(wallStrip(line, sgn * 38, 0.3, 1.3, 8), cm));
      add(
        new THREE.Mesh(
          wallStrip(line, sgn * 50, 0, 1.3, 8),
          std({ color: 0xbdb7a8, roughness: 0.9, side: THREE.DoubleSide }),
        ),
      );
    }
    /* service spurs */
    const lm = std({
      map: T.lane.map,
      roughnessMap: T.lane.rough,
      normalMap: T.lane.norm,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    parsePath(LC.spurs).forEach((p) => {
      const d = densify(p, 20);
      add(new THREE.Mesh(ribbon(d, 24, 0.3, 60), lm));
      for (const sg of [-1, 1])
        add(new THREE.Mesh(wallStrip(d, sg * 12, 0, 0.9, 8), cm));
    });
    /* zebra crossings */
    const zm = new THREE.MeshStandardMaterial({
      map: T.zebra,
      transparent: true,
      roughness: 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    LC.zebra.forEach((zx) => {
      const z = roadAt(zx),
        z2 = roadAt(zx + 4),
        ang = Math.atan2(z2 - z, 4);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(72, 26), zm);
      m.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - ang);
      m.position.set(zx, 0.5, z);
      add(m);
    });
  }
  const pavM = () =>
    std({
      map: T.paver,
      normalMap: T.paverN,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  function buildPaving() {
    const pm = pavM(),
      cm = std({
        map: T.conc,
        normalMap: T.concN,
        roughness: 0.88,
        color: 0xe2ddd0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
    const roofM = std({
        color: 0x7f9c96,
        roughness: 0.62,
        metalness: 0.12,
        side: THREE.DoubleSide,
      }),
      postM = std({ color: 0xd8d4c8, roughness: 0.6 });
    const posts = [];
    const covered = (pts) => {
      const d = densify(pts, 10);
      add(new THREE.Mesh(ribbon(d, 12, 13, 50), roofM), { cast: true });
      for (let i = 0; i < d.length; i += 1)
        if (i % 1 === 0)
          for (const sg of [-1, 1]) {
            const a = d[Math.max(0, i - 1)],
              b = d[Math.min(d.length - 1, i + 1)],
              dx = b[0] - a[0],
              dz = b[1] - a[1],
              l = Math.hypot(dx, dz) || 1;
            posts.push([
              d[i][0] - (dz / l) * 5 * sg,
              d[i][1] + (dx / l) * 5 * sg,
            ]);
          }
    };
    for (const k in ZP) {
      const z = { ...Z[k], ...LC.Z[k] },
        q = zsize(z),
        list = CAFES.filter((c) => c.g === z.g),
        rows = Math.ceil(list.length / z.c);
      /* row walkways */
      for (let r = 0; r < rows; r++) {
        const wz = z.y + 28 + r * 110 + 100;
        add(
          new THREE.Mesh(
            ribbon(
              [
                [z.x + 8, wz],
                [z.x + q.w - 8, wz],
              ],
              9,
              0.6,
              10,
            ),
            pm,
          ),
        );
      }
      /* spine through the zone to the road (covered walkway) */
      const sx = z.x + 190,
        top = z.y + 10,
        bot = z.y + q.h - 6,
        ry = roadAt(sx),
        north = ry > bot;
      const a = north ? [sx, top] : [sx, bot],
        b = north ? [sx, ry - 52] : [sx, ry + 52];
      const spine = north
        ? [
            [sx, top],
            [sx, ry - 50],
          ]
        : [
            [sx, ry + 50],
            [sx, bot],
          ];
      add(new THREE.Mesh(ribbon(spine, 12, 0.7, 12), pm));
      covered(
        north
          ? [
              [sx, top + 4],
              [sx, ry - 54],
            ]
          : [
              [sx, ry + 54],
              [sx, bot - 4],
            ],
      );
      void a;
      void b;
    }
    /* lake loop path */
    const lp = lakePts(),
      [lx, ly, lk] = LC.lake,
      loop = lp.map(([a, b]) => {
        const dx = a - lx,
          dz = b - ly,
          l = Math.hypot(dx, dz) || 1;
        return [a + (dx / l) * 26 * lk, b + (dz / l) * 26 * lk];
      });
    loop.push(loop[0]);
    add(new THREE.Mesh(ribbon(loop, 8, 0.5, 10), cm));
    /* mosque and field access paths */
    const [mqx, mqy, mqk] = LC.mosque,
      [fx, fz, fw] = LC.park;
    const mdx = mqx + 10 * mqk,
      mdy = mqy + 150 * mqk;
    [
      [mdx, mdy],
      [fx + fw / 2, fz],
    ].forEach(([px, pz]) => {
      const ry = roadAt(px),
        s = ry > pz ? -1 : 1;
      add(
        new THREE.Mesh(
          ribbon(
            [
              [px, pz],
              [px, ry + s * 50],
            ],
            10,
            0.6,
            10,
          ),
          pm,
        ),
      );
    });
    if (posts.length) {
      const g = new THREE.CylinderGeometry(0.7, 0.7, 13, 6);
      g.translate(0, 6.5, 0);
      const im = new THREE.InstancedMesh(g, postM, posts.length),
        mt = new THREE.Matrix4();
      posts.forEach((p, i) =>
        im.setMatrixAt(i, mt.makeTranslation(p[0], 0, p[1])),
      );
      add(im, { cast: true });
    }
  }
  function buildWater() {
    const wm = new THREE.MeshPhysicalMaterial({
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      color: 0x123a44,
      roughness: 0.045,
      metalness: 0,
      normalMap: T.waterN,
      normalScale: new THREE.Vector2(0.3, 0.3),
      envMapIntensity: 1.1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.08,
      ior: 1.33,
      specularIntensity: 1,
    });
    wm.onBeforeCompile = (sh) => {
      fogInj(sh);
      sh.uniforms.tRefl = RU.tex;
      sh.uniforms.uTexM = RU.texM;
      sh.uniforms.uReflOn = RU.on;
      sh.vertexShader =
        "uniform mat4 uTexM; varying vec4 vRefl; varying vec3 vWPw;\n" +
        sh.vertexShader.replace(
          "#include <fog_vertex>",
          "#include <fog_vertex>\n  vec4 wpR = modelMatrix * vec4(transformed, 1.); vWPw = wpR.xyz; vRefl = uTexM * wpR;",
        );
      sh.fragmentShader =
        "uniform sampler2D tRefl; uniform float uReflOn; varying vec4 vRefl; varying vec3 vWPw;\n" +
        sh.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        if (uReflOn > .5) {
          vec3 wn = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.;
          vec4 pr = vRefl; pr.xy += wn.xy * .018 * pr.w;
          vec3 rc = texture2DProj(tRefl, pr).rgb;
          float fr = .04 + .96 * pow(1. - max(normalize(cameraPosition - vWPw).y, 0.), 5.);
          outgoingLight = mix(outgoingLight, rc * vec3(.86, .92, .94), clamp(fr * 1.05 + .3, 0., .9));
        }
        #include <opaque_fragment>`,
        );
    };
    wm.customProgramCacheKey = () => "water";
    const lp = lakePts(),
      sh = new THREE.Shape(lp.map(([a, b]) => new THREE.Vector2(a, -b)));
    const lg = new THREE.ShapeGeometry(sh, 24);
    lg.rotateX(-Math.PI / 2);
    const uv = lg.attributes.uv,
      ps = lg.attributes.position;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, ps.getX(i) / 60, ps.getZ(i) / 60);
    const lake = add(new THREE.Mesh(lg, wm));
    lake.position.y = 0.9;
    WATER.push(lake);
    /* lily pads and shoreline stones */
    const [lx, ly, lk] = LC.lake,
      r = rng(501);
    const padG = new THREE.CircleGeometry(3, 14, 0.3, Math.PI * 2 - 0.6);
    padG.rotateX(-Math.PI / 2);
    const pads = new THREE.InstancedMesh(
        padG,
        std({ color: 0x4d7a2e, roughness: 0.55 }),
        26,
      ),
      mt = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      sc = new V3();
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.28,
        rr = 0.55 + r() * 0.3,
        k = 0.6 + r() * 0.8;
      mt.compose(
        new V3(
          lx + Math.cos(a) * 120 * lk * rr,
          1.05,
          ly + Math.sin(a) * 75 * lk * rr,
        ),
        q.setFromAxisAngle(new V3(0, 1, 0), r() * 6.28),
        sc.set(k, 1, k),
      );
      pads.setMatrixAt(i, mt);
    }
    add(pads);
    const stoneG = new THREE.DodecahedronGeometry(2.2, 0),
      stones = new THREE.InstancedMesh(
        stoneG,
        std({ color: 0x8a8378, roughness: 0.9, flatShading: true }),
        lp.length,
      );
    lp.forEach(([a, b], i) => {
      const k = 0.6 + r() * 1.1;
      mt.compose(
        new V3(a + (r() - 0.5) * 4, 0.2, b + (r() - 0.5) * 4),
        q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)),
        sc.set(k * 1.3, k * 0.6, k),
      );
      stones.setMatrixAt(i, mt);
    });
    add(stones, { cast: true });
    /* river */
    const rv = parsePath(LC.river, 10)[0],
      RY = LC.riverY,
      line = densify([[-6000, RY[0]], ...rv, [6000, RY[1]]], 40);
    add(
      new THREE.Mesh(
        ribbon(line, 50, 0.15, 40),
        std({
          map: T.mud,
          color: 0x8a8070,
          roughness: 0.95,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    const rg = ribbon(line, 36, 1.1, 60),
      ru = rg.attributes.uv,
      rp = rg.attributes.position;
    for (let i = 0; i < ru.count; i++)
      ru.setXY(i, rp.getX(i) / 60, rp.getZ(i) / 60);
    WATER.push(add(new THREE.Mesh(rg, wm)));
    anim.push((dt, t) => {
      T.waterN.offset.set(t * 0.006, t * 0.0035);
    });
  }

  /* ---------- layout ---------- */
  function layout() {
    ZP = {};
    POS = {};
    ANCH = {};
    for (const k in Z) {
      const z = { ...Z[k], ...LC.Z[k] },
        q = zsize(z);
      ZP[k] = { x: z.x, y: z.y, w: q.w, h: q.h, key: k };
      CAFES.filter((c) => c.g === z.g).forEach((c, i) => {
        const r = Math.floor(i / z.c),
          col = i % z.c,
          lx = 30 + col * 165 + (r % 2) * 40,
          ly = 28 + r * 110,
          j = i + r;
        const cx = z.x + lx + 65,
          cz = z.y + ly + 44,
          floors = 3 + (j % 2),
          W = 84 + (j % 3) * 6,
          D = 36,
          Hh = floors * 12.5 + 4;
        const ax = [0.1, 0.9, 1.5, 0.4, 1.1, 0.6, 1.7, 0.3, 1.3][j % 9],
          acx = cx - W / 2 + 15 + (ax / 1.7) * (W - 30),
          acz = cz + D / 2 + 10;
        POS[c.id] = { c, i, j, zone: k, cx, cz, W, D, Hh, floors, acx, acz };
        ANCH[c.id] = new V3(acx, 1, acz + 34);
      });
    }
  }

  /* ---------- mahallah blocks and cafés ---------- */
  let SF = null;
  const WALLS = ["#ece4d2", "#e8dfcc", "#f1ebdc", "#e3d9c6"],
    ROOFS = ["#a24f36", "#2f6f74", "#4b6380"];
  function buildCafes() {
    if (!SF) {
      SF = storefront();
      Object.values(SF).forEach((t) => SHARED.add(t));
    }
    const frontM = std({
      map: SF.map,
      emissiveMap: SF.emis,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      roughnessMap: SF.rough,
      roughness: 1,
      metalness: 0,
    });
    LIT.fronts.push(frontM);
    const shutM = std({
      map: T.shutter,
      roughness: 0.45,
      metalness: 0.7,
      color: 0xc9ccce,
    });
    const awnM = std({
      map: T.awning,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const topM = std({ color: 0x8d8a82, roughness: 0.95 }),
      fasciaM = std({ color: 0xf2eee4, roughness: 0.7 });
    const padM = std({
      map: T.conc,
      normalMap: T.concN,
      roughness: 0.9,
      color: 0xe6e1d4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const aoM = new THREE.MeshBasicMaterial({
      map: T.ao,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    const glowM = new THREE.MeshBasicMaterial({
      map: T.glow,
      color: 0xffb46a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    LIT.pools.push([glowM, "cafe"]);
    const roofM = {},
      sideCache = {},
      tableM = std({ color: 0xe9e4d8, roughness: 0.5 }),
      poleM = std({ color: 0x9aa0a4, metalness: 0.8, roughness: 0.35 });
    const parasolM = [
      std({ color: 0x1f6f63, roughness: 0.8, side: THREE.DoubleSide }),
      std({ color: 0xefe8d6, roughness: 0.8, side: THREE.DoubleSide }),
    ];
    const facM = (f) => {
      const m = std({
        map: f.map,
        emissiveMap: f.emis,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        roughnessMap: f.rough,
        roughness: 1,
        metalness: 0,
      });
      LIT.windows.push(m);
      return m;
    };
    const openGroup = new THREE.Group(),
      shutGroup = new THREE.Group();
    world.add(openGroup, shutGroup);
    LIT.openGroup = openGroup;
    LIT.shutGroup = shutGroup;
    for (const id in POS) {
      const p = POS[id],
        { c, j, cx, cz, W, D, Hh, floors, acx, acz } = p,
        wi = j % 4,
        wall = WALLS[wi],
        cols = Math.round(W / 9);
      const front = facM(
        facade(
          cols,
          floors,
          1000 + j * 17 + c.m.length,
          wall,
          "MAHALLAH " + c.m.toUpperCase().replace("’", "'"),
          false,
        ),
      );
      const sk = floors + "_" + wi,
        bk = cols + "_" + floors + "_" + wi;
      const side =
        sideCache[sk] ||
        (sideCache[sk] = facM(
          facade(3, floors, 50 + floors * 7 + wi, wall, null, true),
        ));
      const back =
        sideCache[bk] ||
        (sideCache[bk] = facM(
          facade(cols, floors, 90 + cols * 5 + wi, wall, null, true),
        ));
      const bg = new THREE.BoxGeometry(W, Hh, D);
      bg.translate(0, Hh / 2, 0);
      const body = add(
        new THREE.Mesh(bg, [side, side, topM, topM, front, back]),
        { cast: true },
      );
      body.position.set(cx, 0, cz);
      body.userData.cafe = id;
      pick.push(body);
      /* roof */
      const rc = ROOFS[[0, 1, 0, 2, 1, 0, 2, 0, 1][j % 9]];
      const rm =
        roofM[rc] ||
        (roofM[rc] = std({
          map: T.tile,
          normalMap: T.tileN,
          normalScale: new THREE.Vector2(0.9, 0.9),
          color: rc,
          roughness: 0.72,
          metalness: 0,
        }));
      const roof = add(new THREE.Mesh(hipRoof(W, D, D * 0.42, 3), rm), {
        cast: true,
      });
      roof.position.set(cx, Hh + 0.9, cz);
      roof.userData.cafe = id;
      pick.push(roof);
      add(
        new THREE.Mesh(new THREE.BoxGeometry(W + 6.4, 1.6, D + 6.4), fasciaM),
        { cast: true },
      ).position.set(cx, Hh + 0.3, cz);
      /* ground pad, contact shadow */
      const pad = add(
        new THREE.Mesh(new THREE.PlaneGeometry(W + 16, D + 56), padM),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(cx, 0.5, cz + 17);
      pad.geometry.attributes.uv.array.forEach((v, k, a) => {
        a[k] = v * (k % 2 ? (D + 56) / 16 : (W + 16) / 16);
      });
      const ao = add(
        new THREE.Mesh(new THREE.PlaneGeometry(W + 18, D + 18), aoM),
        { recv: false },
      );
      ao.rotation.x = -Math.PI / 2;
      ao.position.set(cx, 0.7, cz);
      /* café annex */
      const ag = new THREE.BoxGeometry(30, 16, 20);
      ag.translate(0, 8, 0);
      const annexSide = std({ color: wall, map: T.conc, roughness: 0.9 });
      const annex = add(
        new THREE.Mesh(ag, [
          annexSide,
          annexSide,
          topM,
          topM,
          frontM,
          annexSide,
        ]),
        { cast: true },
      );
      annex.position.set(acx, 0, acz);
      annex.userData.cafe = id;
      pick.push(annex);
      add(new THREE.Mesh(new THREE.BoxGeometry(31, 1.4, 21), fasciaM), {
        cast: true,
      }).position.set(acx, 16.4, acz);
      const aw = add(new THREE.Mesh(new THREE.PlaneGeometry(32, 8), awnM), {
        cast: true,
      });
      aw.rotation.x = -Math.PI / 2 + 0.42;
      aw.position.set(acx, 13.2, acz + 10 + 3.6);
      aw.geometry.attributes.uv.array.forEach((v, k, a) => {
        if (k % 2 === 0) a[k] = v * 3;
      });
      const ao2 = add(new THREE.Mesh(new THREE.PlaneGeometry(36, 26), aoM), {
        recv: false,
      });
      ao2.rotation.x = -Math.PI / 2;
      ao2.position.set(acx, 0.72, acz);
      const sh = add(new THREE.Mesh(new THREE.PlaneGeometry(27, 10.6), shutM), {
        cast: false,
        to: shutGroup,
      });
      sh.position.set(acx, 6.1, acz + 10.15);
      const gl = add(new THREE.Mesh(new THREE.PlaneGeometry(46, 30), glowM), {
        recv: false,
      });
      gl.rotation.x = -Math.PI / 2;
      gl.position.set(acx, 0.9, acz + 22);
      /* parasols and tables out front */
      const rr = rng(700 + j);
      for (let k = 0; k < 2; k++) {
        const tx = acx + (k ? 9 : -9) + (rr() - 0.5) * 3,
          tz = acz + 10 + 13 + rr() * 3,
          grp = new THREE.Group();
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.25, 0.25, 11, 6),
          poleM,
        );
        pole.position.y = 5.5;
        const can = new THREE.Mesh(
          new THREE.ConeGeometry(6.5, 2.2, 8, 1, true),
          parasolM[(j + k) % 2],
        );
        can.position.y = 11;
        const top = new THREE.Mesh(
          new THREE.CylinderGeometry(3.2, 3.2, 0.4, 12),
          tableM,
        );
        top.position.y = 3;
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.3, 0.5, 3, 6),
          poleM,
        );
        leg.position.y = 1.5;
        grp.add(pole, can, top, leg);
        for (let s = 0; s < 3; s++) {
          const a = s * 2.1 + rr(),
            st = new THREE.Mesh(
              new THREE.CylinderGeometry(0.9, 0.9, 1.8, 8),
              tableM,
            );
          st.position.set(Math.cos(a) * 4.6, 0.9, Math.sin(a) * 4.6);
          grp.add(st);
        }
        grp.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        grp.position.set(tx, 0.5, tz);
        grp.rotation.y = rr() * 3;
        openGroup.add(grp);
      }
    }
  }

  /* ---------- zone signs ---------- */
  const SIGNS = {};
  function buildSigns() {
    const postM = std({ color: 0xa7adb0, metalness: 0.85, roughness: 0.35 }),
      backM = std({ color: 0x0b5c3d, roughness: 0.6, metalness: 0.2 });
    for (const k in ZP) {
      const z = ZP[k],
        sx = z.x + z.w / 2,
        sz = z.y - 24,
        g = new THREE.Group();
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 54),
        std({
          map: signTex(Z[k].t),
          roughness: 0.45,
          metalness: 0.1,
          emissive: 0xffffff,
          emissiveIntensity: 0,
        }),
      );
      face.material.emissiveMap = face.material.map;
      LIT.windows.push([face.material, 0.35]);
      face.position.set(0, 98, 2.05);
      const board = new THREE.Mesh(new THREE.BoxGeometry(244, 58, 4), backM);
      board.position.set(0, 98, 0);
      g.add(face, board);
      for (const px of [-96, 96]) {
        const p = new THREE.Mesh(
          new THREE.CylinderGeometry(1.8, 2.1, 128, 10),
          postM,
        );
        p.position.set(px, 64, -2.5);
        g.add(p);
      }
      g.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      g.position.set(sx, 0, sz);
      world.add(g);
      SIGNS[k] = { pos: new V3(sx, 98, sz), w: 244, h: 58 };
      board.userData.zone = k;
      face.userData.zone = k;
      pick.push(board, face);
    }
  }

  /* ---------- mosque ---------- */
  function archTex() {
    const s = FS(),
      w = 512 * s,
      h = 140 * s,
      [c, x] = cv(w, h),
      [ec, ex] = cv(w, h);
    x.fillStyle = "#f3efe6";
    x.fillRect(0, 0, w, h);
    plaster(x);
    ex.fillStyle = "#000";
    ex.fillRect(0, 0, w, h);
    /* tiled frieze */
    x.fillStyle = "#1f4f8a";
    x.fillRect(0, 8 * s, w, 14 * s);
    for (let i = 0; i < w; i += 16 * s) {
      x.fillStyle = "#e8d7a0";
      x.beginPath();
      x.moveTo(i + 8 * s, 10 * s);
      x.lineTo(i + 14 * s, 15 * s);
      x.lineTo(i + 8 * s, 20 * s);
      x.lineTo(i + 2 * s, 15 * s);
      x.closePath();
      x.fill();
    }
    for (let i = 0; i < 6; i++) {
      const ax = ((i + 0.5) * w) / 6,
        aw = 46 * s,
        top = 36 * s,
        bot = h - 10 * s;
      x.fillStyle = "rgba(0,0,0,.12)";
      x.beginPath();
      x.moveTo(ax - aw / 2 - 5 * s, bot);
      x.lineTo(ax - aw / 2 - 5 * s, top + 26 * s);
      x.quadraticCurveTo(ax - aw / 2 - 5 * s, top - 4 * s, ax, top - 10 * s);
      x.quadraticCurveTo(
        ax + aw / 2 + 5 * s,
        top - 4 * s,
        ax + aw / 2 + 5 * s,
        top + 26 * s,
      );
      x.lineTo(ax + aw / 2 + 5 * s, bot);
      x.fill();
      const path = (cx) => {
        cx.beginPath();
        cx.moveTo(ax - aw / 2, bot);
        cx.lineTo(ax - aw / 2, top + 26 * s);
        cx.quadraticCurveTo(ax - aw / 2, top, ax, top - 6 * s);
        cx.quadraticCurveTo(ax + aw / 2, top, ax + aw / 2, top + 26 * s);
        cx.lineTo(ax + aw / 2, bot);
        cx.closePath();
      };
      const g = x.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, "#5d8a96");
      g.addColorStop(1, "#244550");
      x.fillStyle = g;
      path(x);
      x.fill();
      ex.fillStyle = "#ffd9a0";
      path(ex);
      ex.fill();
      x.strokeStyle = "#f6f2ea";
      x.lineWidth = 2 * s;
      path(x);
      x.stroke();
      x.fillStyle = "#f6f2ea";
      x.fillRect(ax - s, top, 2 * s, bot - top);
      x.fillRect(ax - aw / 2, top + 40 * s, aw, 2 * s);
      ex.fillStyle = "#000";
      ex.fillRect(ax - s, top, 2 * s, bot - top);
      ex.fillRect(ax - aw / 2, top + 40 * s, aw, 2 * s);
    }
    x.fillStyle = "rgba(90,96,70,.35)";
    x.fillRect(0, h - 8 * s, w, 8 * s);
    return { map: tex(c, { wrap: false }), emis: tex(ec, { wrap: false }) };
  }
  function buildMosque() {
    const [mqx, mqy, k] = LC.mosque,
      hx = mqx + 7 * k,
      hz = mqy + 75 * k,
      HW = 64 * k,
      HH = 26,
      g = new THREE.Group();
    const at = archTex(),
      wallM = std({
        map: at.map,
        emissiveMap: at.emis,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        roughness: 0.8,
      });
    LIT.windows.push([wallM, 0.8]);
    const whiteM = std({ color: 0xf3efe6, roughness: 0.8 }),
      domeM = new THREE.MeshPhysicalMaterial({
        color: 0x2457a0,
        roughness: 0.28,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      });
    const goldM = std({ color: 0xd8b25a, metalness: 1, roughness: 0.25 });
    const court = add(
      new THREE.Mesh(new THREE.PlaneGeometry(HW + 50, HW + 70), pavM()),
    );
    court.rotation.x = -Math.PI / 2;
    court.position.set(hx, 0.55, hz + 10);
    court.geometry.attributes.uv.array.forEach((v, i, a) => {
      a[i] = (v * (HW + 60)) / 12;
    });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(HW, HH, HW), [
      wallM,
      wallM,
      whiteM,
      whiteM,
      wallM,
      wallM,
    ]);
    hall.position.y = HH / 2;
    g.add(hall);
    const par = new THREE.Mesh(
      new THREE.BoxGeometry(HW + 3, 3, HW + 3),
      whiteM,
    );
    par.position.y = HH + 1.5;
    g.add(par);
    const R = 18.5 * k;
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.94, R * 0.94, 7, 48),
      whiteM,
    );
    drum.position.y = HH + 3 + 3.5;
    g.add(drum);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2),
      domeM,
    );
    dome.position.y = HH + 10;
    dome.scale.y = 1.12;
    g.add(dome);
    const fin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.8, 9, 8),
      goldM,
    );
    fin.position.y = HH + 10 + R * 1.12 + 4;
    g.add(fin);
    const fb = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), goldM);
    fb.position.y = HH + 10 + R * 1.12 + 3;
    g.add(fb);
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const sd = new THREE.Mesh(
        new THREE.SphereGeometry(5 * k, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        domeM,
      );
      sd.position.set(dx * (HW / 2 - 6 * k), HH + 3, dz * (HW / 2 - 6 * k));
      g.add(sd);
    }
    /* minaret */
    const mx = -HW / 2 - 16 * k,
      mz = HW / 2 + 6 * k,
      MH = 82 * k;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2 * k, 4.8 * k, MH, 8),
      whiteM,
    );
    shaft.position.set(mx, MH / 2, mz);
    g.add(shaft);
    for (const yy of [0.35, 0.62]) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(4.9 * k, 4.9 * k, 2, 8),
        domeM,
      );
      band.position.set(mx, MH * yy, mz);
      g.add(band);
    }
    const bal = new THREE.Mesh(
      new THREE.CylinderGeometry(6.6 * k, 5 * k, 2.6, 8),
      whiteM,
    );
    bal.position.set(mx, MH * 0.82, mz);
    g.add(bal);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(4.6 * k, 14 * k, 8),
      domeM,
    );
    cap.position.set(mx, MH + 7 * k, mz);
    g.add(cap);
    const mf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.5, 6, 6),
      goldM,
    );
    mf.position.set(mx, MH + 14 * k + 3, mz);
    g.add(mf);
    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    g.position.set(hx, 0, hz);
    world.add(g);
    /* field goals */
    const [fx, fz, fw, fh] = LC.park,
      gm = std({ color: 0xf4f4ee, roughness: 0.4 });
    for (const gx of [fx + 7, fx + fw - 7]) {
      const goal = new THREE.Group();
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 0.35, 9, 6),
          gm,
        );
        p.position.set(0, 4.5, s * 11);
        goal.add(p);
      }
      const bar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 22, 6),
        gm,
      );
      bar.rotation.x = Math.PI / 2;
      bar.position.y = 9;
      goal.add(bar);
      goal.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
      goal.position.set(gx, 0, fz + fh / 2);
      world.add(goal);
    }
  }

  /* ---------- vegetation ---------- */
  let TG = null;
  function treeGeoms() {
    if (TG) return TG;
    const r = rng(901);
    /* broadleaf crown: lumpy merged blobs, plus leaf cards for a soft silhouette */
    const blobs = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.IcosahedronGeometry(1, 1),
        a = (i / 5) * 6.28 + r(),
        rr = i ? 0.5 : 0,
        k = i ? 0.55 + r() * 0.18 : 0.78;
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v),
          y = p.getY(v),
          z = p.getZ(v),
          n =
            1 +
            0.16 * Math.sin(x * 5.1 + z * 3.3) * Math.cos(y * 4.2 + x * 2.1);
        p.setXYZ(v, x * n, y * n * 0.8, z * n);
      }
      g.scale(k, k, k);
      g.translate(
        Math.cos(a) * rr,
        i ? -0.05 + r() * 0.25 : 0.1,
        Math.sin(a) * rr,
      );
      blobs.push(g);
    }
    const crown = mergeGeometries(
      blobs.map((g) => {
        g.deleteAttribute("uv");
        const uv = [];
        const p = g.attributes.position;
        for (let v = 0; v < p.count; v++)
          uv.push(p.getX(v) * 1.4 + p.getZ(v) * 0.6, p.getY(v) * 1.4);
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        return g;
      }),
    );
    const cards = [],
      cn = new V3();
    for (let i = 0; i < 38; i++) {
      const g = new THREE.PlaneGeometry(0.78 + r() * 0.3, 0.78 + r() * 0.3);
      g.rotateY(r() * Math.PI);
      g.rotateX((r() - 0.5) * 1.4);
      const u = r() * 2 - 1,
        a = r() * 6.28,
        rr = 0.62 + r() * 0.42,
        cx = Math.cos(a) * Math.sqrt(1 - u * u) * rr * 1.08,
        cy = u * rr * 0.72 + 0.08,
        cz = Math.sin(a) * Math.sqrt(1 - u * u) * rr * 1.08;
      g.translate(cx, cy, cz);
      cn.set(cx, cy + 0.35, cz).normalize();
      const nm = g.attributes.normal;
      for (let v = 0; v < nm.count; v++) nm.setXYZ(v, cn.x, cn.y, cn.z);
      cards.push(g);
    }
    const cardG = mergeGeometries(cards);
    const trunk = new THREE.CylinderGeometry(0.08, 0.13, 1, 7, 1, true);
    trunk.translate(0, 0.5, 0);
    const br = [];
    for (let i = 0; i < 3; i++) {
      const b = new THREE.CylinderGeometry(0.03, 0.06, 0.5, 5, 1, true);
      b.translate(0, 0.25, 0);
      b.rotateZ(0.7);
      b.rotateY(i * 2.1);
      b.translate(0, 0.8, 0);
      br.push(b);
    }
    const trunkG = mergeGeometries([trunk, ...br]);
    /* palm: curved ringed trunk and drooping fronds */
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push(new V3(Math.sin(t * 1.6) * 0.08, t, 0));
    }
    const palmTrunk = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts),
      10,
      0.028,
      6,
      false,
    );
    const fr = [];
    for (let i = 0; i < 11; i++) {
      const seg = 7,
        P = [],
        U = [],
        I = [],
        len = 0.42 + r() * 0.1,
        droop = 0.25 + r() * 0.2,
        wd = 0.1;
      for (let s = 0; s <= seg; s++) {
        const t = s / seg,
          x = t * len,
          y = -droop * t * t + 0.04 * t;
        P.push(
          x,
          y,
          -wd * Math.sin(t * Math.PI) * 0.9,
          x,
          y,
          wd * Math.sin(t * Math.PI) * 0.9,
        );
        U.push(t, 0, t, 1);
        if (s) {
          const q = s * 2;
          I.push(q - 2, q - 1, q, q - 1, q + 1, q);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      g.rotateX((r() - 0.5) * 0.5);
      g.rotateZ(0.25 + (i % 3) * 0.15);
      g.rotateY((i / 11) * 6.28 + r() * 0.3);
      g.translate(0.13, 1, 0);
      fr.push(g);
    }
    const fronds = mergeGeometries(fr);
    const shrub = mergeGeometries(
      [0, 1, 2].map((i) => {
        const g = new THREE.IcosahedronGeometry(0.6 - i * 0.1, 1);
        g.translate((i - 1) * 0.45, 0.35, (i % 2) * 0.3);
        return g;
      }),
    );
    TG = { crown, cardG, trunkG, palmTrunk, fronds, shrub };
    return TG;
  }
  function buildTrees() {
    const W = LC.W,
      H = LC.H,
      r = rng(7),
      G = treeGeoms();
    const rect = Object.values(ZP).map((z) => ({
      x: z.x - 50,
      y: z.y - 80,
      w: z.w + 100,
      h: z.h + 100,
    }));
    const [lx, ly, lk] = LC.lake,
      [px, py, pw, ph] = LC.park,
      [mqx, mqy, mqk] = LC.mosque,
      rv = (LC.riverY[0] + LC.riverY[1]) / 2;
    const roadY = (x) => (x < 0 ? LC.road[0][1] : x > W ? LC.road[3][1] : null);
    const spines = Object.values(ZP).map((z) => z.x + 190);
    const bad = (x, y) =>
      rect.some((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h) ||
      (x >= 0 && x <= W
        ? y > LC.band[0] - 10 && y < LC.band[1] + 10
        : Math.abs(y - roadY(x)) < 80) ||
      Math.abs(y - rv) < 50 ||
      (x - lx) ** 2 / (150 * lk) ** 2 + (y - ly) ** 2 / (105 * lk) ** 2 < 1 ||
      (x > px - 24 && x < px + pw + 24 && y > py - 24 && y < py + ph + 24) ||
      (x > mqx - 110 * mqk &&
        x < mqx + 120 * mqk &&
        y > mqy - 20 &&
        y < mqy + 170 * mqk) ||
      spines.some((sx) => Math.abs(x - sx) < 16 && y > 0 && y < H);
    const T1 = [];
    for (let i = 0; i < 520 * Q.trees; i++) {
      const x = r() * W,
        y = 20 + r() * (H - 40);
      if (!bad(x, y)) T1.push([x, y, r(), 0.8 + r() * 0.55]);
    }
    for (let i = 0; i < 3400 * Q.trees; i++) {
      const x = -1800 + r() * (W + 3600),
        y = -1500 + r() * (H + 2800);
      if ((x < -10 || x > W + 10 || y < 10 || y > H - 10) && !bad(x, y))
        T1.push([x, y, r(), 0.85 + r() * 0.7]);
    }
    const broad = [],
      palm = [],
      shrub = [];
    T1.forEach((t) => {
      const inMap = t[0] > 0 && t[0] < W && t[1] > 0 && t[1] < H;
      (t[2] < (inMap ? 0.3 : 0.12) ? palm : t[2] > 0.92 ? shrub : broad).push(
        t,
      );
    });
    const mt = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      sc = new V3(),
      col = new THREE.Color(),
      up = new V3(0, 1, 0);
    const greens = [
        "#4c7330",
        "#58803a",
        "#3e6429",
        "#73903f",
        "#466a2e",
        "#5a7a34",
        "#7f8c42",
        "#62804a",
      ],
      white = new THREE.Color(1, 1, 1);
    const tint = (h, a, b) =>
      col
        .set(h)
        .lerp(white, 1 - a)
        .multiplyScalar(b);
    /* broadleaf */
    const crownM = foliage(
      std({
        map: T.leaf,
        normalMap: T.leafN,
        normalScale: new THREE.Vector2(1.2, 1.2),
        color: 0xb8c4b0,
        roughness: 0.85,
        metalness: 0,
        envMapIntensity: 0.55,
      }),
      0.7,
    );
    const cardM = foliage(
      std({
        map: T.cluster,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.8,
        envMapIntensity: 0.6,
      }),
      1.3,
    );
    const barkM = std({ map: T.bark, normalMap: T.barkN, roughness: 0.95 });
    const n = broad.length;
    const cI = new THREE.InstancedMesh(G.crown, crownM, n),
      kI = new THREE.InstancedMesh(G.cardG, cardM, n),
      tI = new THREE.InstancedMesh(G.trunkG, barkM, n);
    broad.forEach(([x, y, k, s], i) => {
      const hgt = 34 * s,
        cr = 17 * s * (0.9 + ((k * 7) % 1) * 0.3),
        rot = q.setFromAxisAngle(up, k * 40);
      mt.compose(new V3(x, hgt * 0.62, y), rot, sc.set(cr, cr, cr));
      cI.setMatrixAt(i, mt);
      kI.setMatrixAt(i, mt);
      mt.compose(new V3(x, 0, y), rot, sc.set(cr * 1.2, hgt * 0.75, cr * 1.2));
      tI.setMatrixAt(i, mt);
      tint(
        greens[(((k * 97) % 1) * greens.length) | 0],
        0.45,
        0.85 + ((k * 17) % 1) * 0.45,
      );
      cI.setColorAt(i, col);
      kI.setColorAt(i, col);
    });
    [cI, kI, tI].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      world.add(m);
    });
    /* palms */
    const frondM = foliage(
      std({
        map: T.frond,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.8,
        envMapIntensity: 0.6,
      }),
      1.4,
    );
    const pT = new THREE.InstancedMesh(
        G.palmTrunk,
        std({
          map: T.bark,
          normalMap: T.barkN,
          color: 0xb8a890,
          roughness: 0.9,
        }),
        palm.length,
      ),
      pF = new THREE.InstancedMesh(G.fronds, frondM, palm.length);
    palm.forEach(([x, y, k, s], i) => {
      const hgt = 50 * s;
      mt.compose(
        new V3(x, 0, y),
        q.setFromAxisAngle(up, k * 50),
        sc.set(hgt, hgt, hgt),
      );
      pT.setMatrixAt(i, mt);
      pF.setMatrixAt(i, mt);
      col.setHSL(0.24 + ((k * 7) % 1) * 0.05, 0.5, 0.55);
      pF.setColorAt(i, col);
    });
    [pT, pF].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      world.add(m);
    });
    /* shrubs */
    const sI = new THREE.InstancedMesh(
      G.shrub,
      foliage(std({ map: T.leaf, normalMap: T.leafN, roughness: 0.85 }), 0.8),
      shrub.length,
    );
    shrub.forEach(([x, y, k, s], i) => {
      const kk = 9 * s;
      mt.compose(
        new V3(x, 0, y),
        q.setFromAxisAngle(up, k * 9),
        sc.set(kk, kk * 0.8, kk),
      );
      sI.setMatrixAt(i, mt);
      tint(greens[(((k * 53) % 1) * greens.length) | 0], 0.45, 1.1);
      sI.setColorAt(i, col);
    });
    sI.castShadow = true;
    sI.receiveShadow = true;
    world.add(sI);
    /* hedges along zone fronts */
    const hedge = [];
    for (const id in POS) {
      const p = POS[id];
      for (const s of [-1, 1])
        hedge.push([p.cx + s * (p.W / 2 + 6), p.cz + p.D / 2 + 30]);
    }
    const hI = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      std({
        map: T.leaf,
        normalMap: T.leafN,
        color: 0xbad08a,
        roughness: 0.85,
      }),
      hedge.length,
    );
    hedge.forEach(([x, z], i) => {
      mt.compose(new V3(x, 0.5, z), q.identity(), sc.set(5, 5, 34));
      hI.setMatrixAt(i, mt);
    });
    hI.castShadow = true;
    hI.receiveShadow = true;
    world.add(hI);
  }

  /* ---------- distant hills (Titiwangsa range to the north and east) ---------- */
  function buildHills() {
    const cx = LC.W / 2,
      cz = LC.H / 2,
      NA = 360,
      NR = 56,
      R0 = 1900,
      R1 = 12500;
    const n1 = vnoise(951, 28, 6),
      n2 = vnoise(952, 90, 12),
      n3 = vnoise(953, 420, 32);
    const P = [],
      C = [],
      U = [],
      I = [],
      col = new THREE.Color(),
      lo = new THREE.Color("#9eaa92"),
      hi = new THREE.Color("#e6e2c8");
    const rv = (LC.riverY[0] + LC.riverY[1]) / 2;
    for (let j = 0; j <= NR; j++)
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2,
          t = j / NR,
          rr = lerp(R0, R1, Math.pow(t, 1.55)),
          x = cx + Math.sin(a) * rr,
          z = cz - Math.cos(a) * rr,
          u = i / NA;
        const nz =
            n1(u * 28, t * 5.99) * 0.62 +
            n2(u * 90, t * 11.99) * 0.3 +
            n3(u * 420, t * 31.99) * 0.08,
          sm = nz * nz * (3 - 2 * nz);
        const north = 0.6 + 0.4 * Math.cos(a - 0.7),
          env = 120 + Math.min(rr - R0, 9000) * 0.05;
        let y = env * north * (0.25 + 0.95 * sm) * sstep(0, 0.16, t);
        const rz = x < 0 ? LC.road[0][1] : x > LC.W ? LC.road[3][1] : roadAt(x);
        y *=
          sstep(150, 560, Math.abs(z - rz)) * sstep(70, 380, Math.abs(z - rv));
        if (j === 0) y = -25;
        P.push(x, y, z);
        U.push(x / 260, z / 260);
        col
          .copy(lo)
          .lerp(hi, clamp(y / 900, 0, 1))
          .multiplyScalar(0.9 + n3(u * 420 + 3, t * 31.99) * 0.2);
        C.push(col.r, col.g, col.b);
        if (i && j) {
          const q = j * (NA + 1) + i;
          I.push(q - NA - 2, q - 1, q - NA - 1, q - NA - 1, q - 1, q);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(NA + 5) < 0) {
      const ix = g.index.array;
      for (let k = 0; k < ix.length; k += 3) {
        const t2 = ix[k + 1];
        ix[k + 1] = ix[k + 2];
        ix[k + 2] = t2;
      }
      g.computeVertexNormals();
    }
    const m = new THREE.Mesh(
      g,
      std({
        map: T.leaf,
        normalMap: T.leafN,
        normalScale: new THREE.Vector2(1.4, 1.4),
        vertexColors: true,
        roughness: 0.92,
        metalness: 0,
        envMapIntensity: 0.5,
      }),
    );
    m.receiveShadow = true;
    world.add(m);
  }

  /* ---------- street lamps, traffic ---------- */
  function arc(pts) {
    const L = [0];
    for (let i = 1; i < pts.length; i++)
      L.push(
        L[i - 1] +
          Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
      );
    const at = (s) => {
      let lo = 0,
        hi = L.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (L[m] < s) lo = m;
        else hi = m;
      }
      const t = clamp((s - L[lo]) / (L[hi] - L[lo] || 1), 0, 1),
        a = pts[lo],
        b = pts[hi],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1;
      return {
        x: lerp(a[0], b[0], t),
        z: lerp(a[1], b[1], t),
        tx: dx / l,
        tz: dz / l,
      };
    };
    const sOfX = (x) => {
      let best = 0;
      for (let i = 0; i < pts.length; i++)
        if (Math.abs(pts[i][0] - x) < Math.abs(pts[best][0] - x)) best = i;
      return L[best];
    };
    return { L, total: L[L.length - 1], at, sOfX };
  }
  let ROAD = null;
  const gradTex = (() => {
    let t = null;
    return () => {
      if (t) return t;
      const [c, x] = cv(4, 128),
        g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.25, "#bbb");
      g.addColorStop(1, "#000");
      x.fillStyle = g;
      x.fillRect(0, 0, 4, 128);
      t = tex(c, { wrap: false });
      SHARED.add(t);
      return t;
    };
  })();
  function buildLamps() {
    ROAD = arc(roadLine());
    const sA = ROAD.sOfX(-2400),
      sB = ROAD.sOfX(LC.W + 2400),
      list = [];
    for (let s = sA; s < sB; s += 110)
      for (const side of [-1, 1]) {
        const p = ROAD.at(s + (side > 0 ? 55 : 0));
        list.push({ p, side });
      }
    const metal = std({ color: 0x8c9396, metalness: 0.7, roughness: 0.4 });
    const pole = new THREE.CylinderGeometry(0.45, 0.7, 30, 8);
    pole.translate(0, 15, 0);
    const armG = new THREE.BoxGeometry(0.6, 0.6, 9.5);
    armG.translate(0, 29.5, -4.4);
    const poleG = mergeGeometries([pole, armG]);
    const headG = new THREE.BoxGeometry(2.4, 0.9, 4.2);
    headG.translate(0, 29.1, -8.6);
    const headM = std({
      color: 0x333333,
      emissive: 0xffc27a,
      emissiveIntensity: 0,
      roughness: 0.4,
    });
    LIT.lamps.push(headM);
    const poolM = new THREE.MeshBasicMaterial({
      map: T.glow,
      color: 0xffa860,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    LIT.pools.push([poolM, "lamp"]);
    const coneM = new THREE.MeshBasicMaterial({
      map: gradTex(),
      color: 0xffb070,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    LIT.pools.push([coneM, "cone"]);
    const poolG = new THREE.PlaneGeometry(64, 64);
    poolG.rotateX(-Math.PI / 2);
    poolG.translate(0, 1.5, -9);
    const coneG = new THREE.ConeGeometry(13, 28.5, 18, 1, true);
    coneG.translate(0, 14.6, -8.6);
    const n = list.length,
      mk = (g, m) => new THREE.InstancedMesh(g, m, n);
    const pI = mk(poleG, metal),
      hI = mk(headG, headM),
      oI = mk(poolG, poolM),
      cI = mk(coneG, coneM),
      mt = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      one = new V3(1, 1, 1),
      up = new V3(0, 1, 0);
    list.forEach(({ p, side }, i) => {
      const nx = -p.tz,
        nz = p.tx,
        x = p.x + nx * 47 * side,
        z = p.z + nz * 47 * side;
      const yaw = Math.atan2(nx * side, nz * side);
      mt.compose(new V3(x, 0, z), q.setFromAxisAngle(up, yaw), one);
      [pI, hI, oI, cI].forEach((m) => m.setMatrixAt(i, mt));
    });
    pI.castShadow = true;
    pI.receiveShadow = true;
    oI.renderOrder = 2;
    cI.renderOrder = 3;
    world.add(pI, hI, oI, cI);
  }
  const CARS = [];
  function carMesh(color, bus) {
    const g = new THREE.Group(),
      paint = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.32,
        metalness: 0.55,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      });
    const glass = std({
        color: 0x0e161c,
        roughness: 0.05,
        metalness: 0.3,
        envMapIntensity: 1.6,
      }),
      tyre = std({ color: 0x151515, roughness: 0.9 });
    const head = std({
        color: 0xffffff,
        emissive: 0xfff2d8,
        emissiveIntensity: 0,
      }),
      tail = std({
        color: 0x400808,
        emissive: 0xff2010,
        emissiveIntensity: 0.2,
      });
    LIT.heads.push(head);
    LIT.tails.push(tail);
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
      return b;
    };
    if (bus) {
      box(48, 10, 9.6, paint, 0, 6.6, 0);
      box(46, 3.6, 9.7, glass, 0.5, 8.4, 0);
      box(48.2, 1.2, 9.8, std({ color: 0xe9efe9, roughness: 0.5 }), 0, 5.2, 0);
      box(0.4, 6, 8.6, glass, 24.1, 7.6, 0);
      box(44, 0.8, 9, std({ color: 0xdddddd, roughness: 0.6 }), 0, 11.9, 0);
      for (const z of [-4.7, 4.7])
        for (const x of [-16, 15]) {
          const w = new THREE.Mesh(
            new THREE.CylinderGeometry(2.1, 2.1, 1.4, 14),
            tyre,
          );
          w.rotation.x = Math.PI / 2;
          w.position.set(x, 2.1, z);
          g.add(w);
        }
      box(0.3, 0.9, 1.6, head, 24.1, 3.4, -3.4);
      box(0.3, 0.9, 1.6, head, 24.1, 3.4, 3.4);
      box(0.3, 1.4, 1, tail, -24.1, 3.6, -3.8);
      box(0.3, 1.4, 1, tail, -24.1, 3.6, 3.8);
    } else {
      box(18, 3, 7.4, paint, 0, 2.6, 0);
      box(9.6, 2.6, 6.6, glass, -1, 5.3, 0);
      box(8.6, 0.5, 6.4, paint, -1.2, 6.7, 0);
      box(3, 0.5, 7.2, paint, 6.2, 4.2, 0);
      for (const z of [-3.4, 3.4])
        for (const x of [-5.6, 5.6]) {
          const w = new THREE.Mesh(
            new THREE.CylinderGeometry(1.6, 1.6, 1.2, 14),
            tyre,
          );
          w.rotation.x = Math.PI / 2;
          w.position.set(x, 1.6, z);
          g.add(w);
        }
      box(0.3, 0.8, 1.5, head, 9.05, 3, -2.6);
      box(0.3, 0.8, 1.5, head, 9.05, 3, 2.6);
      box(0.3, 0.8, 1.6, tail, -9.05, 3.2, -2.7);
      box(0.3, 0.8, 1.6, tail, -9.05, 3.2, 2.7);
    }
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 22),
      new THREE.MeshBasicMaterial({
        map: T.glow,
        color: 0xfff0d0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      }),
    );
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(bus ? 46 : 32, 0.9 - (bus ? 0 : 0), 0);
    g.add(beam);
    LIT.pools.push([beam.material, "car"]);
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(bus ? 54 : 22, bus ? 14 : 10),
      new THREE.MeshBasicMaterial({
        map: T.ao,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
      }),
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.7;
    g.add(ao);
    return g;
  }
  function buildTraffic() {
    CARS.length = 0;
    const sA = ROAD.sOfX(-1800),
      sB = ROAD.sOfX(LC.W + 1800);
    [
      ["#b8352b", 0, 1, 46],
      ["#e8e2d4", 0.38, -1, 40],
      ["#2f7d6f", 0.2, 1, 30, true],
      ["#2d4f78", 0.66, -1, 44],
      ["#d9a23a", 0.8, 1, 50],
      ["#1d1f22", 0.1, -1, 48],
      ["#9aa3a8", 0.52, 1, 42],
    ].forEach(([c, f, dir, sp, bus]) => {
      const m = carMesh(c, bus);
      world.add(m);
      CARS.push({ m, s: lerp(sA, sB, f), dir, sp, sA, sB, bus });
    });
    anim.push((dt) => {
      for (const car of CARS) {
        if (!REDUCED) car.s += car.dir * car.sp * dt;
        if (car.s > car.sB) car.s = car.sA;
        if (car.s < car.sA) car.s = car.sB;
        const p = ROAD.at(car.s),
          off = car.dir > 0 ? -18 : 18,
          nx = -p.tz,
          nz = p.tx;
        car.m.position.set(p.x + nx * off, 0.35, p.z + nz * off);
        car.m.rotation.y =
          Math.atan2(-p.tz, p.tx) + (car.dir < 0 ? Math.PI : 0);
      }
    });
  }

  /* ---------- clouds and birds (they move only while the page is scrolled) ---------- */
  let windV = 0,
    windT = 0,
    partT = 0,
    partTarget = 0,
    focusXZ = new THREE.Vector2(750, 500);
  const pushWind = (d) => {
    windT = Math.min(1000, windT + Math.min(Math.abs(d), 160) * 0.55);
  };
  addEventListener("wheel", (e) => pushWind(e.deltaY || e.deltaX), {
    passive: true,
  });
  let lastTY = null;
  addEventListener(
    "touchstart",
    (e) => {
      lastTY = e.touches[0].clientY;
    },
    { passive: true },
  );
  addEventListener(
    "touchmove",
    (e) => {
      const y = e.touches[0].clientY;
      if (lastTY != null) pushWind((y - lastTY) * 2.2);
      lastTY = y;
    },
    { passive: true },
  );
  addEventListener("keydown", (e) => {
    if (/Arrow|Page|Space|Home|End/.test(e.code)) pushWind(140);
  });
  const CLOUDS = [];
  function buildClouds() {
    CLOUDS.length = 0;
    const r = rng(1201),
      W = LC.W,
      H = LC.H;
    const mats = T.cloud.map((t) => cloudMat(t, 0.97));
    const casterM = T.cloud.map(
      (t) =>
        new THREE.MeshBasicMaterial({
          map: t,
          alphaTest: 0.35,
          colorWrite: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
    );
    const make = (x, y, z, size) => {
      const g = new THREE.Group(),
        v = (r() * 4) | 0,
        n = 4 + ((r() * 3) | 0);
      for (let k = 0; k < n; k++) {
        const s2 = new THREE.Sprite(mats[(v + k) % 4]),
          sk = size * (0.5 + r() * 0.5);
        s2.scale.set(sk, sk * 0.6, 1);
        s2.position.set(
          (r() - 0.5) * size * 1.2,
          (r() - 0.3) * size * 0.16,
          (r() - 0.5) * size * 0.4,
        );
        s2.renderOrder = 5;
        g.add(s2);
      }
      const c = new THREE.Mesh(
        new THREE.PlaneGeometry(size * 1.5, size * 0.95),
        casterM[v],
      );
      c.rotation.x = -Math.PI / 2;
      c.castShadow = true;
      g.add(c);
      g.position.set(x, y, z);
      world.add(g);
      CLOUDS.push({
        g,
        base: new V3(x, y, z),
        dir: new THREE.Vector2(r() - 0.5, r() - 0.5).normalize(),
      });
    };
    const rows = Math.ceil(Q.clouds / 4);
    for (let i = 0; i < Q.clouds; i++) {
      const gx = i % 4,
        gz = (i / 4) | 0;
      make(
        -500 + ((gx + 0.15 + r() * 0.7) * (W + 1000)) / 4,
        300 + r() * 140,
        -500 + ((gz + 0.15 + r() * 0.7) * (H + 800)) / rows,
        150 + r() * 150,
      );
    }
  }
  const BIRDS = {
    g: new THREE.Group(),
    list: [],
    x: 0,
    y: 0,
    vis: 0,
    kind: null,
  };
  scene.add(BIRDS.g);
  function buildBirds(egret) {
    BIRDS.g.clear();
    BIRDS.list.length = 0;
    BIRDS.kind = egret ? "egret" : "swallow";
    const r = rng(egret ? 1301 : 1302);
    const bodyM = std({
      color: egret ? 0xf4f2ec : 0x1f232a,
      roughness: 0.7,
      transparent: true,
      opacity: 0,
    });
    const wingM = std({
      color: egret ? 0xf8f6f0 : 0x262b33,
      roughness: 0.75,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    const beakM = std({
      color: egret ? 0xe8b830 : 0x111111,
      roughness: 0.5,
      transparent: true,
      opacity: 0,
    });
    BIRDS.mats = [bodyM, wingM, beakM];
    const n = egret ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const b = new THREE.Group(),
        L = egret ? 1.5 : 1;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), bodyM);
      body.scale.set(L * 1.5, 0.42, 0.42);
      b.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bodyM);
      head.position.set(-L * 0.78, egret ? 0.05 : 0.04, 0);
      b.add(head);
      const beak = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, egret ? 0.7 : 0.22, 5),
        beakM,
      );
      beak.rotation.z = Math.PI / 2;
      beak.position.set(
        -L * 0.78 - (egret ? 0.45 : 0.2),
        egret ? 0.03 : 0.04,
        0,
      );
      b.add(beak);
      /* tail: forked for swallows */
      const tg = new THREE.BufferGeometry();
      tg.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          egret
            ? [L * 0.6, 0, -0.15, L * 0.6, 0, 0.15, L * 1.05, 0, 0]
            : [
                L * 0.6,
                0,
                -0.12,
                L * 0.6,
                0,
                0.12,
                L * 1.5,
                0,
                -0.32,
                L * 0.6,
                0,
                0.12,
                L * 1.5,
                0,
                0.32,
                L * 1.1,
                0,
                0,
              ],
          3,
        ),
      );
      tg.computeVertexNormals();
      b.add(new THREE.Mesh(tg, wingM));
      if (egret)
        for (const z of [-0.08, 0.08]) {
          const leg = new THREE.Mesh(
            new THREE.CylinderGeometry(0.03, 0.03, 1.1, 4),
            beakM,
          );
          leg.rotation.z = Math.PI / 2;
          leg.position.set(L * 1.2, -0.05, z);
          b.add(leg);
        }
      const wings = [];
      for (const s of [-1, 1]) {
        const piv = new THREE.Group(),
          wg = new THREE.BufferGeometry(),
          span = egret ? 2.6 : 1.9,
          chord = egret ? 0.9 : 0.55;
        wg.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(
            [
              -chord * 0.5,
              0,
              0,
              chord * 0.5,
              0,
              0,
              chord * (egret ? 0.1 : 0.7),
              0,
              s * span,
              -chord * 0.5,
              0,
              0,
              chord * (egret ? 0.1 : 0.7),
              0,
              s * span,
              -chord * (egret ? 0.3 : 0.1),
              0,
              s * span * 0.55,
            ],
            3,
          ),
        );
        wg.computeVertexNormals();
        piv.add(new THREE.Mesh(wg, wingM));
        piv.position.set(-L * 0.1, 0.05, s * 0.15);
        b.add(piv);
        wings.push([piv, s]);
      }
      const k = egret ? 1.25 : 1;
      b.scale.setScalar(k);
      BIRDS.g.add(b);
      BIRDS.list.push({
        b,
        wings,
        off: new V3(
          (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 5 + r() * 3,
          (r() - 0.5) * 6 - Math.ceil(i / 2) * 1.5,
          (r() - 0.5) * 8,
        ),
        ph: r() * 6.28,
        rate: egret ? 6 : 13 + r() * 4,
      });
    }
  }

  /* ---------- light state from the sun ---------- */
  const SUNS = { e: 30, a: 150, te: 30, ta: 150, applied: null };
  let NF = 0,
    PALC = palette(30),
    lightDir = new V3(0, 1, 0);
  const dirFrom = (az, el) =>
    new V3(
      Math.sin(rad(az)) * Math.cos(rad(el)),
      Math.sin(rad(el)),
      -Math.cos(rad(az)) * Math.cos(rad(el)),
    );
  function applySun(e, a) {
    const morn = sstep(200, 160, a) * sstep(20, 60, a);
    const p = palette(e, morn);
    PALC = p;
    NF = p.night;
    SUNS.morn = morn;
    const hf =
      camera.aspect > 0
        ? (2 * Math.atan(Math.tan(rad(camera.fov / 2)) * camera.aspect) * 180) /
          Math.PI
        : 60;
    const sgn = a > 180 ? a - 360 : a,
      cap = Math.min(24, (hf / 2) * 0.62),
      disp = lerp(sgn, Math.sign(sgn || 1) * cap, sstep(26, 8, e));
    const sd = dirFrom(disp, e),
      md = dirFrom(-28, 38);
    for (const U of [skyU, envU]) {
      U.uZen.value.copy(p.zen);
      U.uHor.value.copy(p.hor);
      U.uSun.value.copy(p.sun);
      U.uCLit.value.copy(p.cloud);
      U.uCShade.value.copy(p.cloudS);
      U.uFog.value.copy(p.fog);
      U.uFogSun.value.copy(p.fogSun);
      U.uMtn.value.copy(p.mtn);
      U.uCover.value = p.cover;
      U.uSunDir.value.copy(sd);
      U.uMoonDir.value.copy(md);
      U.uSunI.value = e > -2.5 ? 1 : 0;
      U.uMoonI.value = p.moonI;
      U.uGlow.value = p.glow;
      U.uNight.value = NF;
    }
    envU.uDisc.value = 0;
    SUNS.sd = sd;
    SUNS.golden = golden(e);
    /* key light: the sun (kept a little higher than its disc so low light still models the campus), or the moon at night */
    const w = sstep(-4.5, -1.5, e),
      sl = dirFrom(disp, Math.max(e, 13)),
      ml = dirFrom(205, 52);
    lightDir.copy(ml).lerp(sl, w).normalize();
    sun.color.copy(new THREE.Color("#9fb6ff")).lerp(p.sun, w);
    sun.intensity = lerp(p.moonI * 0.85, p.sunI, w);
    hemi.color.copy(p.hs);
    hemi.groundColor.copy(p.hg);
    hemi.intensity = p.hi * 0.75;
    scene.fog.color.copy(p.fog);
    FOGU.fogSunDir.value.copy(sd);
    FOGU.fogSunCol.value.copy(p.fogSun).multiplyScalar(e > -2.5 ? 1 : 0);
    FOGU.fogMist.value.set(p.mist, 48, 1600);
    FOL.uSunC.value
      .copy(p.sun)
      .multiplyScalar(p.sunI * w * (0.04 + p.glow * 0.1));
    renderer.toneMappingExposure = p.exp;
    for (const it of LIT.windows) {
      const [m, f] = Array.isArray(it) ? it : [it, 1];
      m.emissiveIntensity = NF * 1.7 * f;
    }
    for (const m of LIT.fronts)
      m.emissiveIntensity = status === "open" ? 0.25 + NF * 2.6 : 0;
    for (const m of LIT.lamps) m.emissiveIntensity = NF * 7;
    for (const m of LIT.heads) m.emissiveIntensity = 0.3 + NF * 5;
    for (const m of LIT.tails) m.emissiveIntensity = 0.4 + NF * 3;
    for (const [m, k] of LIT.pools)
      m.opacity =
        k === "lamp"
          ? NF * 0.42
          : k === "cone"
            ? NF * 0.07
            : k === "cafe"
              ? status === "open"
                ? NF * 0.6
                : 0
              : NF * 0.5;
    CLU.uLit.value.copy(p.cloud).multiplyScalar(lerp(1.05, 0.5, NF));
    CLU.uShade.value.copy(p.cloudS);
    CLU.uSunCol.value.copy(p.sun).multiplyScalar(w);
    CLU.uGlow.value = p.glow;
    if (LIT.openGroup) {
      LIT.openGroup.visible = status === "open";
      LIT.shutGroup.visible = status !== "open";
    }
    bloom.strength = 0.24 + NF * 0.55 + p.glow * 0.22;
    bloom.threshold = lerp(1.2, 0.82, NF);
    bloom.radius = 0.55 + p.glow * 0.12;
    grade.uniforms.uWarm.value = p.glow * 0.4;
    grade.uniforms.uSat.value = 1.02 + p.glow * 0.06 - NF * 0.08;
    rays.uniforms.uCol.value.copy(p.sun).multiplyScalar(w);
    shadowDirty = true;
    if (
      !envRT ||
      ((Math.abs(e - envE) > 1.2 || Math.abs(morn - envM) > 0.1) &&
        clock - envT > (SUNS.tw ? 0.5 : 0))
    ) {
      envT = clock;
      const old = envRT;
      envRT = pmrem.fromScene(envScene, 0, 0.1, 1000);
      scene.environment = envRT.texture;
      envE = e;
      envM = morn;
      if (old) old.dispose();
    }
    const wantBird = NF > 0.5 ? "egret" : "swallow";
    if (BIRDS.kind !== wantBird) buildBirds(wantBird === "egret");
    SUNS.applied = [e, a];
  }

  /* ---------- camera rig: fixed angled view, tap to fly in ---------- */
  const tmpCam = new THREE.PerspectiveCamera(40, 1, 4, 40000);
  const rigPlace = (cam, R) => {
    const cp = Math.cos(rad(R.pitch));
    cam.position.set(
      R.t.x + Math.sin(rad(R.yaw)) * cp * R.dist,
      R.t.y + Math.sin(rad(R.pitch)) * R.dist,
      R.t.z + Math.cos(rad(R.yaw)) * cp * R.dist,
    );
    cam.fov = R.fov;
    cam.up.set(0, 1, 0);
    cam.lookAt(R.t);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  };
  const rigLerp = (a, b, k) => ({
    t: a.t.clone().lerp(b.t, k),
    dist: Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), k)),
    pitch: lerp(a.pitch, b.pitch, k),
    fov: lerp(a.fov, b.fov, k),
    yaw: lerp(a.yaw, b.yaw, k),
  });
  const ray = new THREE.Raycaster(),
    ground = new THREE.Plane(new V3(0, 1, 0), 0),
    v2 = new THREE.Vector2(),
    hit = new V3();
  function groundAt(cam, nx, ny) {
    v2.set(nx, ny);
    ray.setFromCamera(v2, cam);
    return ray.ray.intersectPlane(ground, hit) ? hit.clone() : null;
  }
  function fitRig(pts, pitch, fov, yaw = 0, bias = 0) {
    const w = innerWidth,
      h = innerHeight,
      I = insets(),
      x0 = -1 + (2 * I.l) / w,
      x1 = 1 - (2 * I.r) / w,
      y0 = -1 + (2 * I.b) / h,
      y1 = 1 - (2 * I.t) / h;
    tmpCam.aspect = w / h;
    const c = pts
      .reduce((s, p) => s.add(p), new V3())
      .multiplyScalar(1 / pts.length);
    c.y = 0;
    const R = { t: c, dist: 1000, pitch, fov, yaw },
      pv = new V3();
    const bbox = () => {
      let a = 9,
        b = -9,
        cc = 9,
        d = -9,
        ok = true;
      for (const p of pts) {
        pv.copy(p).project(tmpCam);
        if (pv.z > 1 || pv.z < -1) ok = false;
        a = Math.min(a, pv.x);
        b = Math.max(b, pv.x);
        cc = Math.min(cc, pv.y);
        d = Math.max(d, pv.y);
      }
      return { a, b, c: cc, d, ok };
    };
    for (let pass = 0; pass < 5; pass++) {
      let lo = 30,
        hi = 30000;
      const yt = lerp(y1, (y0 + y1) / 2, bias * 1.1);
      for (let k = 0; k < 28; k++) {
        R.dist = Math.sqrt(lo * hi);
        rigPlace(tmpCam, R);
        const B = bbox();
        if (B.ok && B.a >= x0 && B.b <= x1 && B.c >= y0 && B.d <= yt)
          hi = R.dist;
        else lo = R.dist;
      }
      R.dist = hi;
      rigPlace(tmpCam, R);
      const B = bbox(),
        g1 = groundAt(tmpCam, (B.a + B.b) / 2, (B.c + B.d) / 2),
        g2 = groundAt(tmpCam, (x0 + x1) / 2, lerp((y0 + y1) / 2, y0, bias));
      if (g1 && g2) R.t.add(g1.sub(g2)).setY(0);
    }
    return R;
  }
  const golden = (e) => sstep(16, 7, e) * sstep(-9, -3, e);
  const port = () => innerWidth / innerHeight < 0.85;
  function homeRig(e) {
    const g = golden(e),
      pt = port(),
      pts = [];
    for (const k in ZP) {
      const z = ZP[k];
      pts.push(
        new V3(z.x, 0, z.y + z.h),
        new V3(z.x + z.w, 0, z.y + z.h),
        new V3(z.x + z.w / 2 - 125, 128, z.y - 24),
        new V3(z.x + z.w / 2 + 125, 128, z.y - 24),
      );
    }
    const [mqx, mqy, mk] = LC.mosque,
      [fx, fz, fw, fh] = LC.park,
      lp = lakePts();
    pts.push(
      new V3(mqx - 40 * mk, 0, mqy + 150 * mk),
      new V3(mqx - 40 * mk, 120 * mk, mqy + 40 * mk),
      new V3(fx + fw, 0, fz + fh),
      new V3(fx, 0, fz + fh),
    );
    lp.forEach((q, i) => {
      if (i % 8 === 0) pts.push(new V3(q[0], 0, q[1]));
    });
    return fitRig(
      pts,
      lerp(pt ? 50 : 42, pt ? 11 : 14, g),
      lerp(pt ? 36 : 30, pt ? 58 : 48, g),
      0,
      g * 0.42,
    );
  }
  function zoneRig(k) {
    const z = ZP[k],
      pts = [];
    for (const [x, zz] of [
      [z.x, z.y - 40],
      [z.x + z.w, z.y - 40],
      [z.x, z.y + z.h + 10],
      [z.x + z.w, z.y + z.h + 10],
    ])
      pts.push(new V3(x, 0, zz), new V3(x, zz < z.y ? 130 : 60, zz));
    return fitRig(pts, port() ? 52 : 48, port() ? 42 : 38);
  }
  function cafeRig(id) {
    const p = POS[id];
    return {
      t: new V3(p.acx, 9, p.acz + 10),
      dist: port() ? 150 : 115,
      pitch: 20,
      fov: port() ? 50 : 40,
      yaw: 14,
    };
  }
  let VIEW = { v: "home", arg: null },
    rig = null,
    tween = null,
    homeE = null,
    homeCache = null,
    homeH = 600;
  function targetRig() {
    if (VIEW.v === "zone" && ZP[VIEW.arg]) return zoneRig(VIEW.arg);
    if (VIEW.v === "cafe" && POS[VIEW.arg]) return cafeRig(VIEW.arg);
    if (homeE === null || Math.abs(homeE - SUNS.e) > 0.25 || !homeCache) {
      homeE = SUNS.e;
      homeCache = homeRig(SUNS.e);
      homeH = homeCache.dist * Math.sin(rad(homeCache.pitch));
    }
    return homeCache;
  }

  /* ---------- picking and labels ---------- */
  const canvas = renderer.domElement,
    LBL = {},
    ZB = {};
  function hitTest(cx, cy) {
    v2.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(v2, camera);
    const hs = ray.intersectObjects(pick, false);
    if (hs.length) {
      const u = hs[0].object.userData;
      if (u.cafe) return { cafe: u.cafe };
      if (u.zone) return { zone: u.zone };
    }
    if (ray.ray.intersectPlane(ground, hit))
      for (const k in ZP) {
        const z = ZP[k];
        if (
          hit.x > z.x - 30 &&
          hit.x < z.x + z.w + 30 &&
          hit.z > z.y - 60 &&
          hit.z < z.y + z.h + 30
        )
          return { zone: k };
      }
    return null;
  }
  function act(h) {
    if (!h || VIEW.v === "cafe") return;
    if (h.cafe) {
      const zk = POS[h.cafe].zone;
      if (VIEW.v === "zone" && VIEW.arg === zk) nav(h.cafe);
      else nav(zk);
    } else if (h.zone) nav(h.zone);
  }
  let down = null,
    hoverT = 0;
  canvas.addEventListener("pointerdown", (e) => {
    down = [e.clientX, e.clientY];
  });
  canvas.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8)
      act(hitTest(e.clientX, e.clientY));
    down = null;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const now = performance.now();
    if (now - hoverT < 60) return;
    hoverT = now;
    canvas.style.cursor =
      VIEW.v !== "cafe" && hitTest(e.clientX, e.clientY) ? "pointer" : "";
  });
  function buildLabels() {
    for (const id in POS) {
      const c = POS[id].c,
        b = document.createElement("button");
      b.className = "nm";
      b.type = "button";
      b.textContent = c.m;
      b.setAttribute("aria-label", "Open " + c.m + " café");
      b.addEventListener("click", () => nav(id));
      labels.append(b);
      LBL[id] = b;
    }
    for (const k in ZP) {
      const b = document.createElement("button");
      b.className = "zbtn";
      b.type = "button";
      b.setAttribute("aria-label", Z[k].t);
      b.addEventListener("click", () => nav(k));
      labels.append(b);
      ZB[k] = b;
    }
  }
  const pv = new V3();
  function placeLabels() {
    const w = innerWidth,
      h = innerHeight,
      zoneOn = VIEW.v === "zone" && !tween;
    for (const id in LBL) {
      const b = LBL[id],
        on = zoneOn && POS[id].zone === VIEW.arg;
      if (on) {
        pv.copy(ANCH[id]).project(camera);
        b.style.transform = `translate(${(pv.x * 0.5 + 0.5) * w}px,${(-pv.y * 0.5 + 0.5) * h}px) translate(-50%,-50%)`;
      }
      b.classList.toggle("on", on);
      b.tabIndex = on ? 0 : -1;
    }
    const homeOn = VIEW.v === "home" && !tween;
    for (const k in ZB) {
      const b = ZB[k],
        s = SIGNS[k];
      if (homeOn && s) {
        pv.copy(s.pos).project(camera);
        const x = (pv.x * 0.5 + 0.5) * w,
          y = (-pv.y * 0.5 + 0.5) * h;
        const p2 = s.pos
            .clone()
            .add(new V3(s.w / 2, 0, 0))
            .project(camera),
          half = Math.abs((p2.x - pv.x) * 0.5 * w);
        b.style.cssText = `left:${x - half}px;top:${y - half * 0.26}px;width:${half * 2}px;height:${half * 0.52}px`;
      }
      b.classList.toggle("on", homeOn);
      b.tabIndex = homeOn ? 0 : -1;
    }
  }

  /* ---------- frame loop ---------- */
  let paused = false,
    last = performance.now(),
    clock = 0,
    raf = 0,
    dtS = 1 / 60,
    downgraded = !!QS;
  const fwd = new V3(),
    right = new V3(),
    upv = new V3();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const raw = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (paused || document.hidden || !LC) return;
    /* a smoothed timestep: one slow frame never makes things jump */
    dtS += (Math.min(raw, 0.09) - dtS) * 0.22;
    const dt = dtS;
    clock += dt;
    /* sun: smooth tween between modes, gentle drift for live updates */
    let sunMoved = false;
    if (SUNS.tw) {
      const w = SUNS.tw;
      w.p = Math.min(1, w.p + dt / w.dur);
      const k5 = ease5(w.p);
      SUNS.e = lerp(w.e0, w.e1, k5);
      SUNS.a = (w.a0 + w.da * k5 + 360) % 360;
      sunMoved = true;
      if (w.p >= 1) {
        SUNS.tw = null;
        SUNS.applied = null;
      }
    } else {
      const k = REDUCED ? 1 : 1 - Math.exp(-dt * 1.2),
        da = ((SUNS.ta - SUNS.a + 540) % 360) - 180;
      SUNS.e += (SUNS.te - SUNS.e) * k;
      SUNS.a = (SUNS.a + da * k + 360) % 360;
    }
    if (
      !SUNS.applied ||
      Math.abs(SUNS.applied[0] - SUNS.e) > 0.03 ||
      Math.abs(SUNS.applied[1] - SUNS.a) > 0.1
    )
      applySun(SUNS.e, SUNS.a);
    /* camera */
    const want = targetRig();
    const prevT = rig ? rig.t.clone() : null,
      prevD = rig ? rig.dist : 0;
    if (tween) {
      tween.p = Math.min(1, tween.p + dt / tween.dur);
      rig = rigLerp(tween.from, want, ease5(tween.p));
      if (tween.p >= 1) tween = null;
    } else rig = rig ? rigLerp(rig, want, 1 - Math.exp(-dt * 2.4)) : want;
    const rigMoved =
      !prevT ||
      prevT.distanceToSquared(rig.t) > 0.0004 ||
      Math.abs(prevD - rig.dist) > 0.02;
    rigPlace(camera, rig);
    /* wind from scrolling */
    windT *= Math.exp(-1.35 * dt);
    windV += (windT - windV) * (1 - Math.exp(-dt * 4.5));
    if (windV < 0.5 && windT < 0.5) windV = windT = 0;
    const parting = Math.abs(partTarget - partT) > 0.0015;
    partT += (partTarget - partT) * (1 - Math.exp(-dt * 2.6));
    const pe = ease(clamp(partT, 0, 1));
    const lift = (SUNS.golden || 0) * Math.max(380, homeH + 160 - 300);
    for (const c of CLOUDS) {
      if (!REDUCED) c.base.x -= windV * dt * 0.085;
      if (c.base.x < -700) c.base.x += LC.W + 1400;
      const dx = c.base.x - focusXZ.x,
        dz = c.base.z - focusXZ.y,
        l = Math.hypot(dx, dz) || 1,
        ux = l > 1 ? dx / l : c.dir.x,
        uz = l > 1 ? dz / l : c.dir.y;
      c.g.position.set(
        c.base.x + ux * 1300 * pe,
        c.base.y + lift + 120 * pe,
        c.base.z + uz * 1300 * pe,
      );
    }
    if (!REDUCED) skyU.uCOff.value += windV * dt * 0.00005;
    /* sun in view space (foliage, clouds) and on screen (light shafts) */
    if (SUNS.sd) {
      const sv = SUNS.sd.clone().transformDirection(camera.matrixWorldInverse);
      FOL.uSunV.value.copy(sv);
      CLU.uSunV.value.copy(sv);
      camera.getWorldDirection(fwd);
      const sp = camera.position
          .clone()
          .addScaledVector(SUNS.sd, 10000)
          .project(camera),
        ux2 = sp.x * 0.5 + 0.5,
        uy2 = sp.y * 0.5 + 0.5;
      const facing = sstep(0.15, 0.6, fwd.dot(SUNS.sd)),
        edge = Math.max(Math.abs(ux2 - 0.5), Math.abs(uy2 - 0.5));
      rays.uniforms.uSun.value.set(ux2, uy2);
      rays.uniforms.uAmt.value =
        (0.3 + (SUNS.golden || 0) * 1.1) *
        facing *
        sstep(1.25, 0.6, edge) *
        (1 - NF);
    }
    /* birds cross the view only while scrolling */
    const flying = windV > 25 && !REDUCED;
    BIRDS.vis += ((flying ? 1 : 0) - BIRDS.vis) * (1 - Math.exp(-dt * 4));
    if (BIRDS.mats) {
      for (const m of BIRDS.mats) m.opacity = BIRDS.vis;
      BIRDS.g.visible = BIRDS.vis > 0.01;
    }
    if (BIRDS.g.visible) {
      camera.getWorldDirection(fwd);
      right.crossVectors(fwd, camera.up).normalize();
      upv.crossVectors(right, fwd).normalize();
      const D = 340,
        halfW = Math.tan(rad(camera.fov / 2)) * D * camera.aspect;
      BIRDS.x -= Math.min(windV, 700) * dt * 0.09;
      if (BIRDS.x < -halfW - 40) {
        BIRDS.x = halfW + 30;
        BIRDS.y =
          (Math.random() * 0.5 + 0.1) * Math.tan(rad(camera.fov / 2)) * D;
      }
      if (!BIRDS.init) {
        BIRDS.x = halfW * 0.6;
        BIRDS.y = 0.3 * Math.tan(rad(camera.fov / 2)) * D;
        BIRDS.init = true;
      }
      const base = camera.position
        .clone()
        .addScaledVector(fwd, D)
        .addScaledVector(right, BIRDS.x)
        .addScaledVector(upv, BIRDS.y);
      for (const b of BIRDS.list) {
        b.b.position
          .copy(base)
          .addScaledVector(right, b.off.x)
          .addScaledVector(upv, b.off.y)
          .addScaledVector(fwd, b.off.z);
        b.b.position.y += Math.sin(clock * 1.3 + b.ph) * 0.6;
        b.b.rotation.set(0, Math.atan2(right.z, -right.x) + Math.PI, 0);
        b.ph += dt * b.rate * (0.4 + Math.min(1, windV / 300));
        const f = Math.sin(b.ph) * (BIRDS.kind === "egret" ? 0.55 : 0.8);
        for (const [piv, s] of b.wings) piv.rotation.x = s * f;
      }
    }
    for (const fn of anim) fn(dt, clock);
    /* shadows follow the camera target */
    const S = clamp(rig.dist * 0.8, 170, 1400),
      sc = sun.shadow.camera;
    sun.target.position.copy(rig.t);
    sun.position.copy(rig.t).addScaledVector(lightDir, 3000);
    if (sc.right !== S) {
      sc.left = -S;
      sc.right = S;
      sc.top = S;
      sc.bottom = -S;
      sc.updateProjectionMatrix();
      sun.shadow.normalBias = S / 900;
    }
    scene.fog.near = rig.dist * 0.85;
    scene.fog.far = rig.dist * 0.85 + PALC.ff;
    FOGU.fogMist.value.z = Math.max(1400, rig.dist * 0.95);
    renderer.shadowMap.needsUpdate =
      shadowDirty || rigMoved || sunMoved || parting || windV > 0.5;
    shadowDirty = false;
    renderReflection();
    sky.position.copy(camera.position);
    skyU.uTime.value = clock;
    composer.render();
    placeLabels();
    /* keep the motion fluid: step quality down gently if frames run long (never mid-flight) */
    if (!downgraded && clock > 2.5 && !tween && !SUNS.tw) {
      perfAcc += raw;
      perfN++;
      if (perfN >= 50) {
        const avg = perfAcc / perfN;
        perfAcc = 0;
        perfN = 0;
        if (avg > 0.021 && clock - perfT > 1.5) {
          perfT = clock;
          while (step < LADDER.length && LADDER[step++]() === false);
          if (step >= LADDER.length) downgraded = true;
        }
      }
    }
  }
  let perfAcc = 0,
    perfN = 0,
    perfT = 0,
    step = 0,
    budgetK = 1;
  const BUDGET = { ultra: 2.4e6, high: 1.3e6, low: 0.8e6 }[TIER];
  const pickPR = () =>
    clamp(
      Math.min(
        devicePixelRatio || 1,
        Q.dpr,
        Math.sqrt((BUDGET * budgetK) / (innerWidth * innerHeight)),
      ),
      0.6,
      3,
    );
  const setShadow = (n) => {
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.mapSize.set(n, n);
    Q.shadow = n;
    shadowDirty = true;
  };
  const LADDER = [
    () => {
      budgetK *= 0.72;
      resize();
    },
    () => {
      if (!REFL || REFL.off) return false;
      REFL.off = true;
      RU.on.value = 0;
    },
    () => {
      if (!rays.enabled) return false;
      rays.enabled = false;
    },
    () => {
      if (Q.shadow <= 2048) return false;
      setShadow(2048);
    },
    () => {
      budgetK *= 0.72;
      resize();
    },
    () => {
      if (Q.shadow <= 1024) return false;
      setShadow(1024);
    },
    () => {
      budgetK *= 0.75;
      resize();
    },
  ];
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    const pr = pickPR();
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    renderer.setSize(w, h);
    composer.setSize(w, h);
    shadowDirty = true;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    tmpCam.aspect = w / h;
    bloom.resolution.set(
      w * Math.min(1, Q.dpr) * 0.5,
      h * Math.min(1, Q.dpr) * 0.5,
    );
    if (REFL)
      REFL.rt.setSize(Math.round(w * pr * Q.refl), Math.round(h * pr * Q.refl));
    homeCache = null;
    if (LC) {
      rig = targetRig();
      SUNS.applied = null;
    }
  }

  /* ---------- public API ---------- */
  function build(lk) {
    LK = lk;
    LC = L[lk];
    disposeWorld();
    layout();
    buildGround();
    buildRoads();
    buildPaving();
    buildWater();
    buildCafes();
    buildSigns();
    buildMosque();
    buildTrees();
    buildHills();
    buildLamps();
    buildTraffic();
    buildClouds();
    buildLabels();
    homeCache = null;
    rig = null;
    SUNS.applied = null;
    resize();
    try {
      rigPlace(camera, targetRig());
      renderer.compile(scene, camera);
    } catch (e) {
      /* compile lazily */
    }
  }
  function view(v, arg, instant) {
    const prev = rig,
      pv0 = VIEW.v;
    VIEW = { v, arg };
    canvas.style.cursor = "";
    if (v === "zone" && ZP[arg]) {
      const z = ZP[arg];
      focusXZ.set(z.x + z.w / 2, z.y + z.h / 2);
      partTarget = 1;
    } else if (v === "cafe" && POS[arg]) {
      focusXZ.set(POS[arg].acx, POS[arg].acz);
      partTarget = 1;
    } else partTarget = 0;
    if (instant || !prev || REDUCED) {
      tween = null;
      rig = targetRig();
      partT = partTarget;
    } else
      tween = {
        from: prev,
        p: 0,
        dur: v === "cafe" || pv0 === "cafe" ? 1.35 : 1.55,
      };
  }
  function setSun(e, a, instant) {
    SUNS.te = e;
    SUNS.ta = a;
    const da = ((a - SUNS.a + 540) % 360) - 180;
    if (instant || REDUCED) {
      SUNS.tw = null;
      SUNS.e = e;
      SUNS.a = a;
      SUNS.applied = null;
    } else if (Math.abs(e - SUNS.e) > 2 || Math.abs(da) > 6)
      SUNS.tw = {
        e0: SUNS.e,
        e1: e,
        a0: SUNS.a,
        da,
        p: 0,
        dur: clamp(1.6 + Math.abs(e - SUNS.e) / 40, 1.8, 3.2),
      };
  }
  function setStatus(st) {
    status = st;
    SUNS.applied = null;
    shadowDirty = true;
  }
  function setPaused(b) {
    paused = b;
    last = performance.now();
    shadowDirty = true;
  }
  addEventListener("resize", () => {
    if (LC) resize();
  });
  resize();
  raf = requestAnimationFrame(frame);
  return {
    build,
    view,
    setSun,
    setStatus,
    setPaused,
    resize,
    tier: () => TIER,
    renderOnce: () => {
      if (LC) {
        rigPlace(camera, rig || targetRig());
        composer.render();
      }
    },
  };
}
