export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function hexToRgb(str) {
  if (Array.isArray(str)) return str;
  if (typeof str !== 'string') return [128, 128, 128];
  if (str.startsWith('rgb')) {
    const m = str.match(/\d+(?:\.\d+)?/g);
    if (m && m.length >= 3) return [Number(m[0]), Number(m[1]), Number(m[2])];
  }
  const h = str.charCodeAt(0) === 35 ? str.slice(1) : str;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbCss(r, g, b, a = 1) {
  const ri = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const gi = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const bi = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return a >= 0.999 ? `rgb(${ri},${gi},${bi})` : `rgba(${ri},${gi},${bi},${a.toFixed(3)})`;
}

export function mixRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

export function mixHex(hexA, hexB, t, a = 1) {
  const c = mixRgb(hexToRgb(hexA), hexToRgb(hexB), t);
  return rgbCss(c[0], c[1], c[2], a);
}

export function shadeRgb(rgb, factor) {
  return [clamp(rgb[0] * factor, 0, 255), clamp(rgb[1] * factor, 0, 255), clamp(rgb[2] * factor, 0, 255)];
}

export function makeFogColor(biome, rule, squall) {
  const base = hexToRgb(biome.hazeColor);
  const night = rule?.nightFactor ?? 0;
  const storm = squall?.intensity ?? 0;
  let c = mixRgb(base, [22, 34, 50], night * 0.78);
  c = mixRgb(c, [58, 76, 94], storm * 0.58);
  return c;
}

export function foggedColor(rgb, fogRgb, dist, maxDist = 2600, alpha = 1) {
  const f = clamp((dist - 220) / maxDist, 0, 0.88);
  const m = mixRgb(rgb, fogRgb, f * f * 0.55 + f * 0.45);
  return rgbCss(m[0], m[1], m[2], alpha);
}

export function createViewport(basis, width, height) {
  return {
    pos: basis.pos,
    right: basis.right,
    up: basis.up,
    forward: basis.forward,
    focal: (height * 0.5) / Math.tan(basis.fovRad * 0.5),
    cx: width * 0.5,
    cy: height * 0.5,
    w: width,
    h: height,
  };
}

export function toCamSpace(vp, wx, wy, wz) {
  const dx = wx - vp.pos[0];
  const dy = wy - vp.pos[1];
  const dz = wz - vp.pos[2];
  return [
    dx * vp.right[0] + dy * vp.right[1] + dz * vp.right[2],
    dx * vp.up[0] + dy * vp.up[1] + dz * vp.up[2],
    dx * vp.forward[0] + dy * vp.forward[1] + dz * vp.forward[2],
  ];
}

export function projectPoint(vp, wx, wy, wz, near = 0.8) {
  const c = toCamSpace(vp, wx, wy, wz);
  if (c[2] < near) return null;
  const inv = vp.focal / c[2];
  return {
    x: vp.cx + c[0] * inv,
    y: vp.cy - c[1] * inv,
    z: c[2],
    s: inv,
  };
}

export function clipCamPoly(pts, near = 0.8) {
  if (pts.length < 3) return null;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const aIn = a[2] >= near;
    const bIn = b[2] >= near;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    } else if (!aIn && bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
      out.push(b);
    }
  }
  return out.length >= 3 ? out : null;
}

export function projectPoly(vp, worldPts, near = 0.8) {
  const camPts = new Array(worldPts.length);
  let anyIn = false;
  for (let i = 0; i < worldPts.length; i++) {
    const p = worldPts[i];
    const c = toCamSpace(vp, p[0], p[1], p[2]);
    camPts[i] = c;
    if (c[2] >= near) anyIn = true;
  }
  if (!anyIn) return null;
  const clipped = clipCamPoly(camPts, near);
  if (!clipped) return null;
  const screen = new Array(clipped.length);
  let minX = 1e9;
  let maxX = -1e9;
  let minY = 1e9;
  let maxY = -1e9;
  let zSum = 0;
  for (let i = 0; i < clipped.length; i++) {
    const c = clipped[i];
    const inv = vp.focal / c[2];
    const sx = vp.cx + c[0] * inv;
    const sy = vp.cy - c[1] * inv;
    screen[i] = [sx, sy];
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
    zSum += c[2];
  }
  if (maxX < -40 || minX > vp.w + 40 || maxY < -40 || minY > vp.h + 40) return null;
  return { pts: screen, depth: zSum / clipped.length };
}

export function sunVector(biome) {
  const az = biome.sunAzimuth ?? 1.1;
  const el = biome.sunElevation ?? 0.34;
  const ce = Math.cos(el);
  return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce];
}

export function faceNormal(a, b, c) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export class DrawQueue {
  constructor() {
    this.items = [];
  }
  addPoly(pts, depth, fill, stroke = null, lineWidth = 1) {
    this.items.push({ k: 0, pts, depth, fill, stroke, lw: lineWidth });
  }
  addCustom(depth, fn) {
    this.items.push({ k: 1, depth, fn });
  }
  flush(ctx) {
    this.items.sort((a, b) => b.depth - a.depth);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.k === 1) {
        it.fn(ctx);
        continue;
      }
      const p = it.pts;
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (let j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
      ctx.closePath();
      if (it.fill) {
        ctx.fillStyle = it.fill;
        ctx.fill();
      }
      if (it.stroke) {
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = it.lw;
        ctx.stroke();
      }
    }
    this.items.length = 0;
  }
}
