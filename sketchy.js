/**
 * sketchy.js v1.0.0
 * 轻量级手绘风格 Canvas 渲染库（零依赖）
 *
 * 用法：
 *   const rc = sketchy.canvas(document.getElementById('cvs'));
 *   rc.circle(100, 100, 80, { fill: '#f39c12', fillStyle: 'hachure' });
 *
 * @license MIT
 */
(function (global, factory) {
  typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports) :
  typeof define === 'function' && define.amd ? define(['exports'], factory) :
  (global = typeof globalThis !== 'undefined' ? globalThis : global || self,
    factory(global.sketchy = {}));
})(this, function (exports) {
  'use strict';

  /* ============ 工具函数 ============ */

  function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getBounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
    return { minX, minY, maxX, maxY };
  }

  /* ============ 核心渲染器 ============ */
  class Sketchy {
    constructor(ctx, defaults) {
      this.ctx = ctx.getContext ? ctx.getContext('2d') : ctx;
      this.defaults = defaults || {};
    }

    _options(o) {
      o = o || {};
      const d = this.defaults;
      const pick = (k, def) => o[k] != null ? o[k] : (d[k] != null ? d[k] : def);
      return {
        stroke: pick('stroke', '#333'),
        strokeWidth: pick('strokeWidth', 2),
        fill: o.fill != null ? o.fill : (d.fill != null ? d.fill : null),
        fillStyle: pick('fillStyle', 'hachure'),
        fillWeight: pick('fillWeight', 1.2),
        hachureAngle: pick('hachureAngle', -41),
        hachureGap: pick('hachureGap', 8),
        roughness: pick('roughness', 1.2),
        bowing: pick('bowing', 1),
        seed: o.seed != null ? o.seed : (d.seed != null ? d.seed : null)
      };
    }

    _rand(seed) {
      return mulberry32(seed != null ? seed : Math.floor(Math.random() * 2147483647));
    }

    _strokePolyline(pts, o) {
      if (!o.stroke || o.stroke === 'none' || o.stroke === 'transparent') return;
      const ctx = this.ctx;
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = o.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      if (pts.length > 1) ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();
    }

    _polyline(pts, o, rand, passes) {
      passes = passes || 2;
      for (let p = 0; p < passes; p++) {
        const jit = pts.map((pt, idx) => {
          const isEnd = idx === 0 || idx === pts.length - 1;
          const mag = o.roughness * (isEnd ? 0.6 : 1);
          return [pt[0] + (rand() - 0.5) * mag * 2, pt[1] + (rand() - 0.5) * mag * 2];
        });
        this._strokePolyline(jit, o);
      }
    }

    _line(x1, y1, x2, y2, o, rand, passes) {
      passes = passes == null ? 2 : passes;
      const len = Math.hypot(x2 - x1, y2 - y1);
      const segs = Math.max(1, Math.ceil(len / 50));
      for (let p = 0; p < passes; p++) {
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const isEnd = i === 0 || i === segs;
          const mag = o.roughness * (isEnd ? 0.5 : 1);
          pts.push([
            x1 + (x2 - x1) * t + (rand() - 0.5) * mag * 2,
            y1 + (y2 - y1) * t + (rand() - 0.5) * mag * 2
          ]);
        }
        this._strokePolyline(pts, o);
      }
    }

    _fillShape(pts, o, rand) {
      if (!o.fill || o.fill === 'none') return;
      switch (o.fillStyle) {
        case 'solid': this._solidFill(pts, o, rand); break;
        case 'cross-hatch':
          this._hachure(pts, o, rand);
          this._hachure(pts, Object.assign({}, o, { hachureAngle: o.hachureAngle + 90 }), rand);
          break;
        case 'zigzag': this._zigzag(pts, o, rand); break;
        case 'dots': this._dots(pts, o, rand); break;
        case 'hachure':
        default: this._hachure(pts, o, rand); break;
      }
    }

    _solidFill(pts, o, rand) {
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      ctx.beginPath();
      const jit = pts.map(p => [p[0] + (rand() - 0.5) * o.roughness, p[1] + (rand() - 0.5) * o.roughness]);
      ctx.moveTo(jit[0][0], jit[0][1]);
      for (let i = 1; i < jit.length; i++) ctx.lineTo(jit[i][0], jit[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    _hachure(pts, o, rand) {
      const gap = o.hachureGap;
      const angle = o.hachureAngle * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const rot = pts.map(p => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]);
      let minY = Infinity, maxY = -Infinity;
      for (const p of rot) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      const lineOpts = { stroke: o.fill, strokeWidth: o.fillWeight, roughness: o.roughness * 0.6 };
      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = [];
        for (let i = 0; i < rot.length; i++) {
          const a = rot[i], b = rot[(i + 1) % rot.length];
          if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
            const t = (y - a[1]) / (b[1] - a[1]);
            xs.push(a[0] + t * (b[0] - a[0]));
          }
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const p1 = [xs[i] * cos + y * sin, -xs[i] * sin + y * cos];
          const p2 = [xs[i + 1] * cos + y * sin, -xs[i + 1] * sin + y * cos];
          this._line(p1[0], p1[1], p2[0], p2[1], lineOpts, rand, 1);
        }
      }
    }

    _zigzag(pts, o, rand) {
      const gap = o.hachureGap;
      const angle = o.hachureAngle * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const rot = pts.map(p => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]);
      let minY = Infinity, maxY = -Infinity;
      for (const p of rot) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = [];
        for (let i = 0; i < rot.length; i++) {
          const a = rot[i], b = rot[(i + 1) % rot.length];
          if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
            const t = (y - a[1]) / (b[1] - a[1]);
            xs.push(a[0] + t * (b[0] - a[0]));
          }
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const amp = gap * 0.5;
          const x1 = xs[i], x2 = xs[i + 1];
          const n = Math.max(2, Math.ceil((x2 - x1) / 6));
          const zz = [];
          for (let k = 0; k <= n; k++) {
            const xx = x1 + (x2 - x1) * (k / n);
            const sign = k % 2 === 0 ? 1 : -1;
            const off = (k === 0 || k === n) ? 0 : sign * amp * (0.6 + rand() * 0.5);
            zz.push([xx, y + off]);
          }
          const back = zz.map(p => [p[0] * cos + p[1] * sin, -p[0] * sin + p[1] * cos]);
          this._strokePolyline(back, { stroke: o.fill, strokeWidth: o.fillWeight });
        }
      }
    }

    _dots(pts, o, rand) {
      const gap = o.hachureGap;
      const b = getBounds(pts);
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      for (let y = b.minY; y <= b.maxY; y += gap) {
        for (let x = b.minX; x <= b.maxX; x += gap) {
          const px = x + (rand() - 0.5) * gap * 0.6;
          const py = y + (rand() - 0.5) * gap * 0.6;
          if (this._inPolygon(px, py, pts)) {
            const r = o.fillWeight * (0.8 + rand() * 0.8);
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    _inPolygon(x, y, pts) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0], yi = pts[i][1];
        const xj = pts[j][0], yj = pts[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
      return inside;
    }

    /* ---------- 公开 API ---------- */
    line(x1, y1, x2, y2, o) {
      o = this._options(o);
      this._line(x1, y1, x2, y2, o, this._rand(o.seed), 2);
    }

    rect(x, y, w, h, o) {
      this.polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], o);
    }

    circle(cx, cy, diameter, o) {
      this.ellipse(cx, cy, diameter, diameter, o);
    }

    ellipse(cx, cy, w, h, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const rx = w / 2, ry = h / 2;
      const n = Math.max(16, Math.ceil((rx + ry) / 3));
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const jr = 1 + (rand() - 0.5) * 0.06 * o.roughness;
        pts.push([cx + Math.cos(a) * rx * jr, cy + Math.sin(a) * ry * jr]);
      }
      pts.push(pts[0]);
      this._fillShape(pts, o, rand);
      this._polyline(pts, o, rand, 2);
    }

    polygon(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 3) return;
      const closed = pts.concat([pts[0]]);
      this._fillShape(closed, o, rand);
      for (let i = 0; i < closed.length - 1; i++) {
        this._line(closed[i][0], closed[i][1], closed[i + 1][0], closed[i + 1][1], o, rand, 2);
      }
    }

    curve(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      const sampled = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let t = 0.1; t <= 1.0001; t += 0.1) {
          const t2 = t * t, t3 = t2 * t;
          sampled.push([
            0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
            0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
          ]);
        }
      }
      this._polyline(sampled, o, rand, 2);
    }

    path(d, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const polys = this._parsePath(d);
      for (const pts of polys) {
        if (pts.length < 2) continue;
        const closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1;
        if (closed) this._fillShape(pts, o, rand);
        this._polyline(pts, o, rand, 2);
      }
    }

    _parsePath(d) {
      const re = /([MLHVQCSAZ])([^MLHVQCSAZ]*)/gi;
      const polys = [];
      let cur = [];
      let cx = 0, cy = 0, sx = 0, sy = 0;
      let m;
      while ((m = re.exec(d)) !== null) {
        const cmd = m[1];
        const isRel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        const nums = (m[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
        let i = 0;
        const next = () => nums[i++];
        switch (C) {
          case 'M': {
            if (cur.length) polys.push(cur);
            let x = next(), y = next();
            if (isRel) { x += cx; y += cy; }
            cx = sx = x; cy = sy = y;
            cur = [[x, y]];
            while (i < nums.length) {
              let lx = next(), ly = next();
              if (isRel) { lx += cx; ly += cy; }
              cx = lx; cy = ly;
              cur.push([cx, cy]);
            }
            break;
          }
          case 'L':
            while (i < nums.length) {
              let x = next(), y = next();
              if (isRel) { x += cx; y += cy; }
              cx = x; cy = y; cur.push([cx, cy]);
            }
            break;
          case 'H':
            while (i < nums.length) {
              let x = next(); if (isRel) x += cx;
              cx = x; cur.push([cx, cy]);
            }
            break;
          case 'V':
            while (i < nums.length) {
              let y = next(); if (isRel) y += cy;
              cy = y; cur.push([cx, cy]);
            }
            break;
          case 'Q':
            while (i < nums.length) {
              let qx = next(), qy = next(), x = next(), y = next();
              if (isRel) { qx += cx; qy += cy; x += cx; y += cy; }
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([it * it * cx + 2 * it * t * qx + t * t * x, it * it * cy + 2 * it * t * qy + t * t * y]);
              }
              cx = x; cy = y;
            }
            break;
          case 'C':
            while (i < nums.length) {
              let c1x = next(), c1y = next(), c2x = next(), c2y = next(), x = next(), y = next();
              if (isRel) { c1x += cx; c1y += cy; c2x += cx; c2y += cy; x += cx; y += cy; }
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([
                  it * it * it * cx + 3 * it * it * t * c1x + 3 * it * t * t * c2x + t * t * t * x,
                  it * it * it * cy + 3 * it * it * t * c1y + 3 * it * t * t * c2y + t * t * t * y
                ]);
              }
              cx = x; cy = y;
            }
            break;
          case 'Z':
            cx = sx; cy = sy;
            if (cur.length) cur.push([sx, sy]);
            polys.push(cur);
            cur = [];
            break;
        }
      }
      if (cur.length) polys.push(cur);
      return polys;
    }
  }

  function canvas(el, defaults) {
    return new Sketchy(el, defaults);
  }

  exports.canvas = canvas;
  exports.Sketchy = Sketchy;
});