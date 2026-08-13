/**
 * sketchy.js v1.1.0
 * 零依赖轻量级手绘风格 Canvas 渲染库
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
    factory(global.sketchy = global.sketchy || {}));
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

  function isNoPaint(color) {
    return color == null || color === 'none' || color === 'transparent';
  }

  /* ============ 核心渲染器 ============ */
  class Sketchy {
    constructor(ctx, defaults) {
      this.ctx = ctx.getContext ? ctx.getContext('2d') : ctx;
      this.defaults = Object.assign({}, defaults || {});
    }

    /** 更新默认配置 */
    setOptions(options) {
      Object.assign(this.defaults, options);
    }

    _options(o) {
      o = o || {};
      const d = this.defaults;
      const pick = (k, def) => o[k] !== undefined ? o[k] : (d[k] !== undefined ? d[k] : def);
      return {
        stroke: pick('stroke', '#333'),
        strokeWidth: pick('strokeWidth', 2),
        strokePasses: pick('strokePasses', 2),
        fill: o.fill !== undefined ? o.fill : d.fill,
        fillStyle: pick('fillStyle', 'hachure'),
        fillWeight: pick('fillWeight', 1.2),
        hachureAngle: pick('hachureAngle', -41),
        hachureGap: pick('hachureGap', 8),
        roughness: pick('roughness', 1.2),
        bowing: pick('bowing', 1),
        seed: o.seed !== undefined ? o.seed : d.seed
      };
    }

    _rand(seed) {
      return mulberry32(seed != null ? seed : Math.floor(Math.random() * 2147483647));
    }

    _strokePolyline(pts, o) {
      if (isNoPaint(o.stroke)) return;
      const ctx = this.ctx;
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = o.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();

      if (pts.length < 2) return;
      ctx.moveTo(pts[0][0], pts[0][1]);

      if (pts.length === 2) {
        ctx.lineTo(pts[1][0], pts[1][1]);
      } else {
        // 首段：移动到第一个中点
        const mx = (pts[0][0] + pts[1][0]) / 2;
        const my = (pts[0][1] + pts[1][1]) / 2;
        ctx.lineTo(mx, my);

        // 中间段：二次贝塞尔曲线
        for (let i = 1; i < pts.length - 2; i++) {
          const mx2 = (pts[i][0] + pts[i + 1][0]) / 2;
          const my2 = (pts[i][1] + pts[i + 1][1]) / 2;
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx2, my2);
        }

        // 末段：连接最后一个点
        ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      }

      ctx.stroke();
    }

    /**
     * 绘制抖动折线
     * @param {Array<[number, number]>} pts - 原始点
     * @param {Object} o - 选项
     * @param {Function} rand - 随机数生成器
     * @param {number} passes - 绘制遍数
     * @param {boolean} closed - 是否闭合（首尾点是否应使用相同抖动）
     */
    _polyline(pts, o, rand, passes, closed) {
      passes = passes == null ? o.strokePasses : passes;
      closed = !!closed;

      for (let p = 0; p < passes; p++) {
        const jit = new Array(pts.length);
        let firstOffsetX, firstOffsetY, lastOffsetX, lastOffsetY;

        for (let i = 0; i < pts.length; i++) {
          const isEnd = i === 0 || i === pts.length - 1;
          const mag = o.roughness * (isEnd ? 0.6 : 1);
          let offsetX, offsetY;

          if (i === 0) {
            if (firstOffsetX === undefined) {
              firstOffsetX = (rand() - 0.5) * mag * 2;
              firstOffsetY = (rand() - 0.5) * mag * 2;
            }
            offsetX = firstOffsetX;
            offsetY = firstOffsetY;
          } else if (i === pts.length - 1) {
            if (lastOffsetX === undefined) {
              if (closed && pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
                // 闭合时首尾点相同，使用相同的抖动偏移
                lastOffsetX = firstOffsetX;
                lastOffsetY = firstOffsetY;
              } else {
                lastOffsetX = (rand() - 0.5) * mag * 2;
                lastOffsetY = (rand() - 0.5) * mag * 2;
              }
            }
            offsetX = lastOffsetX;
            offsetY = lastOffsetY;
          } else {
            offsetX = (rand() - 0.5) * mag * 2;
            offsetY = (rand() - 0.5) * mag * 2;
          }

          jit[i] = [pts[i][0] + offsetX, pts[i][1] + offsetY];
        }

        this._strokePolyline(jit, o);
      }
    }

    /**
     * 绘制带弯曲的线段
     */
    _line(x1, y1, x2, y2, o, rand, passes) {
      passes = passes == null ? o.strokePasses : passes;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len === 0) return;

      const segs = Math.max(1, Math.ceil(len / 50));
      const nx = -dy / len;  // 垂直方向
      const ny = dx / len;

      for (let p = 0; p < passes; p++) {
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const isEnd = i === 0 || i === segs;
          const mag = o.roughness * (isEnd ? 0.5 : 1);
          let px = x1 + dx * t + (rand() - 0.5) * mag * 2;
          let py = y1 + dy * t + (rand() - 0.5) * mag * 2;

          // 内部点应用 bowing 弯曲
          if (!isEnd && o.bowing > 0) {
            const bow = Math.sin(t * Math.PI) * o.bowing * o.roughness * 1.5;
            px += nx * bow;
            py += ny * bow;
          }

          pts.push([px, py]);
        }
        this._strokePolyline(pts, o);
      }
    }

    _fillShape(pts, o, rand) {
      if (isNoPaint(o.fill)) return;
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
      // 使用轻微抖动，与描边略有差异，增加手绘感
      const jit = pts.map(p => [p[0] + (rand() - 0.5) * o.roughness, p[1] + (rand() - 0.5) * o.roughness]);
      ctx.moveTo(jit[0][0], jit[0][1]);
      for (let i = 1; i < jit.length; i++) ctx.lineTo(jit[i][0], jit[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    /**
     * 计算水平线与多边形（已旋转）的交点，返回排序后的 x 坐标
     */
    _getIntersections(rot, y) {
      const xs = [];
      for (let i = 0; i < rot.length; i++) {
        const a = rot[i], b = rot[(i + 1) % rot.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          const t = (y - a[1]) / (b[1] - a[1]);
          xs.push(a[0] + t * (b[0] - a[0]));
        }
      }
      return xs.sort((a, b) => a - b);
    }

    _hachure(pts, o, rand) {
      const gap = o.hachureGap;
      const angle = o.hachureAngle * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const rot = pts.map(p => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]);

      let minY = Infinity, maxY = -Infinity;
      for (const p of rot) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }

      const lineOpts = { stroke: o.fill, strokeWidth: o.fillWeight, roughness: o.roughness * 0.6 };

      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = this._getIntersections(rot, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          // 逆旋转坐标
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
      for (const p of rot) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }

      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = this._getIntersections(rot, y);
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
          // 逆旋转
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
      ctx.beginPath();

      // 扫描线算法：按行计算交点区间，只处理多边形内部
      for (let y = b.minY; y <= b.maxY; y += gap) {
        const xs = this._getIntersections(pts, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const startX = Math.max(b.minX, xs[i]);
          const endX = Math.min(b.maxX, xs[i + 1]);
          for (let x = startX; x <= endX; x += gap) {
            const px = x + (rand() - 0.5) * gap * 0.6;
            const py = y + (rand() - 0.5) * gap * 0.6;
            const r = o.fillWeight * (0.8 + rand() * 0.8);
            ctx.moveTo(px + r, py);
            ctx.arc(px, py, r, 0, Math.PI * 2);
          }
        }
      }
      ctx.fill();
    }

    /* ---------- 公开 API ---------- */
    line(x1, y1, x2, y2, o) {
      o = this._options(o);
      this._line(x1, y1, x2, y2, o, this._rand(o.seed), o.strokePasses);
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
      pts.push(pts[0]); // 闭合

      this._fillShape(pts, o, rand);
      this._polyline(pts, o, rand, o.strokePasses, true);
    }

    polygon(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 3) return;

      const closed = pts.concat([pts[0]]);
      this._fillShape(closed, o, rand);
      this._polyline(closed, o, rand, o.strokePasses, true);
    }

    /** 新增：绘制开放折线 */
    polyline(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      this._polyline(pts, o, rand, o.strokePasses, false);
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
      this._polyline(sampled, o, rand, o.strokePasses, false);
    }

    path(d, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const polys = this._parsePath(d);
      for (const pts of polys) {
        if (pts.length < 2) continue;
        const closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1;
        if (closed && pts.length >= 3) {
          this._fillShape(pts, o, rand);
        }
        this._polyline(pts, o, rand, o.strokePasses, closed);
      }
    }

    _parsePath(d) {
      const re = /([MLHVQCSAZ])([^MLHVQCSAZ]*)/gi;
      const polys = [];
      let cur = [];
      let cx = 0, cy = 0, sx = 0, sy = 0;
      // 用于平滑曲线 S/T 的记录
      let lastCmd = '';
      let lastCx = 0, lastCy = 0; // 上一个三次贝塞尔控制点
      let lastQx = 0, lastQy = 0; // 上一个二次贝塞尔控制点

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
            lastCmd = 'M';
            break;
          }
          case 'L':
            while (i < nums.length) {
              let x = next(), y = next();
              if (isRel) { x += cx; y += cy; }
              cx = x; cy = y;
              cur.push([cx, cy]);
            }
            lastCmd = 'L';
            break;
          case 'H':
            while (i < nums.length) {
              let x = next();
              if (isRel) x += cx;
              cx = x;
              cur.push([cx, cy]);
            }
            lastCmd = 'H';
            break;
          case 'V':
            while (i < nums.length) {
              let y = next();
              if (isRel) y += cy;
              cy = y;
              cur.push([cx, cy]);
            }
            lastCmd = 'V';
            break;
          case 'Q':
            while (i < nums.length) {
              let qx = next(), qy = next(), x = next(), y = next();
              if (isRel) { qx += cx; qy += cy; x += cx; y += cy; }
              lastQx = qx; lastQy = qy;
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([
                  it * it * cx + 2 * it * t * qx + t * t * x,
                  it * it * cy + 2 * it * t * qy + t * t * y
                ]);
              }
              cx = x; cy = y;
            }
            lastCmd = 'Q';
            break;
          case 'T': {
            while (i < nums.length) {
              let x = next(), y = next();
              if (isRel) { x += cx; y += cy; }
              // 若上一条命令不是 Q/T，则控制点为当前点
              let qx, qy;
              if (lastCmd === 'Q' || lastCmd === 'T') {
                qx = cx + (cx - lastQx);
                qy = cy + (cy - lastQy);
              } else {
                qx = cx; qy = cy;
              }
              lastQx = qx; lastQy = qy;
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([
                  it * it * cx + 2 * it * t * qx + t * t * x,
                  it * it * cy + 2 * it * t * qy + t * t * y
                ]);
              }
              cx = x; cy = y;
            }
            lastCmd = 'T';
            break;
          }
          case 'C':
            while (i < nums.length) {
              let c1x = next(), c1y = next(), c2x = next(), c2y = next(), x = next(), y = next();
              if (isRel) { c1x += cx; c1y += cy; c2x += cx; c2y += cy; x += cx; y += cy; }
              lastCx = c2x; lastCy = c2y;
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([
                  it * it * it * cx + 3 * it * it * t * c1x + 3 * it * t * t * c2x + t * t * t * x,
                  it * it * it * cy + 3 * it * it * t * c1y + 3 * it * t * t * c2y + t * t * t * y
                ]);
              }
              cx = x; cy = y;
            }
            lastCmd = 'C';
            break;
          case 'S': {
            while (i < nums.length) {
              let c2x = next(), c2y = next(), x = next(), y = next();
              if (isRel) { c2x += cx; c2y += cy; x += cx; y += cy; }
              // 若上一条命令不是 C/S，则第一个控制点为当前点
              let c1x, c1y;
              if (lastCmd === 'C' || lastCmd === 'S') {
                c1x = cx + (cx - lastCx);
                c1y = cy + (cy - lastCy);
              } else {
                c1x = cx; c1y = cy;
              }
              lastCx = c2x; lastCy = c2y;
              for (let t = 0.1; t <= 1.0001; t += 0.1) {
                const it = 1 - t;
                cur.push([
                  it * it * it * cx + 3 * it * it * t * c1x + 3 * it * t * t * c2x + t * t * t * x,
                  it * it * it * cy + 3 * it * it * t * c1y + 3 * it * t * t * c2y + t * t * t * y
                ]);
              }
              cx = x; cy = y;
            }
            lastCmd = 'S';
            break;
          }
          case 'A':
            // 椭圆弧暂未完全支持，给出警告并跳过
            console.warn('sketchy: SVG path command "A" is not fully supported and will be skipped.');
            // 至少跳过参数以避免解析错乱
            while (i + 6 < nums.length) i += 7; // A 命令通常有 7 个参数
            lastCmd = 'A';
            break;
          case 'Z':
            cx = sx; cy = sy;
            if (cur.length) cur.push([sx, sy]);
            polys.push(cur);
            cur = [];
            lastCmd = 'Z';
            break;
          default:
            lastCmd = C;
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