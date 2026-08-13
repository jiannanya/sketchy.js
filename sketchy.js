/**
 * sketchy.js v1.2.0
 * 零依赖轻量级手绘风格 Canvas 渲染库
 *
 * 核心算法对照 rough.js 重写：
 *   · 每条边用一条三次贝塞尔曲线（控制点落在 ~1/3、2/3 处并随机偏移）
 *   · 叠加垂直方向的 bowing 位移，产生自然的“手抖”弯曲
 *   · 按线长做 roughnessGain 衰减，长线更平直
 *   · 双冲程（base + overlay）叠画，overlay 用半幅偏移
 *   · 椭圆用“两条重叠曲线 + 起点过冲不闭合”画法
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

  // 确定性伪随机数生成器（同一 seed 复现同一图形）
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

  // 随机偏移量：roughness * gain * (rand ∈ [min, max])
  function _offset(min, max, o, rand, gain) {
    return o.roughness * (gain == null ? 1 : gain) * (rand() * (max - min) + min);
  }
  // 对称随机偏移，范围 [-x, x]
  function _offsetOpt(x, o, rand, gain) {
    return _offset(-x, x, o, rand, gain);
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

      const strokeWidth = pick('strokeWidth', 2);
      // fillWeight 默认取描边的一半（对照 rough.js）
      let fillWeight = pick('fillWeight', -1);
      if (fillWeight < 0) fillWeight = strokeWidth / 2;
      // hachureGap 默认随描边缩放（4 * strokeWidth）
      let hachureGap = pick('hachureGap', -1);
      if (hachureGap < 0) hachureGap = strokeWidth * 4;

      return {
        stroke: pick('stroke', '#333'),
        strokeWidth,
        strokePasses: pick('strokePasses', 2),
        disableMultiStroke: pick('disableMultiStroke', false),
        fill: o.fill !== undefined ? o.fill : d.fill,
        fillStyle: pick('fillStyle', 'hachure'),
        fillWeight,
        hachureAngle: pick('hachureAngle', -41),
        hachureGap,
        roughness: pick('roughness', 1),
        bowing: pick('bowing', 1),
        maxRandomnessOffset: pick('maxRandomnessOffset', 2),
        curveTightness: pick('curveTightness', 0),
        curveStepCount: pick('curveStepCount', 9),
        curveFitting: pick('curveFitting', 0.95),
        preserveVertices: pick('preserveVertices', false),
        seed: o.seed !== undefined ? o.seed : d.seed
      };
    }

    _rand(seed) {
      return mulberry32(seed != null ? seed : Math.floor(Math.random() * 2147483647));
    }

    /**
     * 单条手绘线（一条三次贝塞尔曲线），追加到当前路径。
     * 由调用方负责 beginPath / 设置样式 / stroke。
     *
     * @param {boolean} move    是否先 moveTo 到起点
     * @param {boolean} overlay 是否为叠画冲程（用半幅偏移，更收敛）
     */
    _line(x1, y1, x2, y2, o, rand, move, overlay) {
      const ctx = this.ctx;
      const lengthSq = (x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2);
      const length = Math.sqrt(lengthSq);

      // 线越长越平直：按长度做阶跃衰减
      let gain = 1;
      if (length > 500) gain = 0.4;
      else if (length > 200) gain = -0.0016668 * length + 1.233334;

      // 偏移幅度；对极短线做收敛，避免抖动比线还长
      let offset = o.maxRandomnessOffset || 0;
      if (offset * offset * 100 > lengthSq) offset = length / 10;
      const halfOffset = offset / 2;

      // 控制点沿线落在 divergePoint 与 2*divergePoint 处（约 1/3、2/3）
      const divergePoint = 0.2 + rand() * 0.2;

      // bowing：垂直于线段方向的整体位移，产生弯弓效果
      let midDispX = o.bowing * o.maxRandomnessOffset * (y2 - y1) / 200;
      let midDispY = o.bowing * o.maxRandomnessOffset * (x1 - x2) / 200;
      midDispX = _offsetOpt(midDispX, o, rand, gain);
      midDispY = _offsetOpt(midDispY, o, rand, gain);

      const amt = overlay ? halfOffset : offset;
      const r = () => _offsetOpt(amt, o, rand, gain);
      const preserve = o.preserveVertices;

      if (move) {
        ctx.moveTo(
          x1 + (preserve ? 0 : r()),
          y1 + (preserve ? 0 : r())
        );
      }
      ctx.bezierCurveTo(
        midDispX + x1 + (x2 - x1) * divergePoint + r(),
        midDispY + y1 + (y2 - y1) * divergePoint + r(),
        midDispX + x1 + 2 * (x2 - x1) * divergePoint + r(),
        midDispY + y1 + 2 * (y2 - y1) * divergePoint + r(),
        x2 + (preserve ? 0 : r()),
        y2 + (preserve ? 0 : r())
      );
    }

    /**
     * 双（多）冲程线：base 冲程 + 若干 overlay 冲程，追加到当前路径。
     * @param {boolean} filling 是否为填充线（填充线只画单冲程以保持轻量整洁）
     */
    _doubleLine(x1, y1, x2, y2, o, rand, filling) {
      const single = filling || o.disableMultiStroke || o.strokePasses <= 1;
      this._line(x1, y1, x2, y2, o, rand, true, false);
      if (single) return;
      for (let p = 1; p < o.strokePasses; p++) {
        this._line(x1, y1, x2, y2, o, rand, true, true);
      }
    }

    /**
     * Catmull-Rom 风格样条（追加到当前路径）。
     * points 需已包含首尾各一个“切线锚点”（见 _curveWithParams）。
     */
    _curve(points, o) {
      const ctx = this.ctx;
      const len = points.length;
      if (len < 3) {
        if (len === 2) {
          ctx.moveTo(points[0][0], points[0][1]);
          ctx.lineTo(points[1][0], points[1][1]);
        }
        return;
      }
      const s = 1 - (o.curveTightness || 0);
      ctx.moveTo(points[1][0], points[1][1]);
      for (let i = 1; i + 2 < len; i++) {
        const c0 = points[i], c1 = points[i + 1], cm1 = points[i - 1], c2 = points[i + 2];
        const b1x = c0[0] + (s * c1[0] - s * cm1[0]) / 6;
        const b1y = c0[1] + (s * c1[1] - s * cm1[1]) / 6;
        const b2x = c1[0] + (s * c0[0] - s * c2[0]) / 6;
        const b2y = c1[1] + (s * c0[1] - s * c2[1]) / 6;
        ctx.bezierCurveTo(b1x, b1y, b2x, b2y, c1[0], c1[1]);
      }
    }

    /** 先给每个点加随机偏移并复制首尾锚点，再走 _curve */
    _curveWithParams(points, o, rand) {
      const mo = o.maxRandomnessOffset;
      const off = (p) => [p[0] + _offsetOpt(mo, o, rand), p[1] + _offsetOpt(mo, o, rand)];
      const ps = [off(points[0]), off(points[0])];
      for (let i = 1; i < points.length; i++) {
        ps.push(off(points[i]));
        if (i === points.length - 1) ps.push(off(points[i]));
      }
      this._curve(ps, o);
    }

    /** 统一的“开始路径→构建→描边”封装 */
    _strokePath(build, o) {
      if (isNoPaint(o.stroke)) return;
      const ctx = this.ctx;
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = o.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      build();
      ctx.stroke();
    }

    /** 逐边描边的折线/多边形（每条边独立抖动，转角不严丝合缝，更手绘） */
    _linearPath(pts, closed, o, rand) {
      this._strokePath(() => {
        for (let i = 0; i + 1 < pts.length; i++) {
          this._doubleLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o, rand, false);
        }
        if (closed && pts.length > 2) {
          const a = pts[pts.length - 1], b = pts[0];
          this._doubleLine(a[0], a[1], b[0], b[1], o, rand, false);
        }
      }, o);
    }

    /* ---------- 填充 ---------- */

    _fillShape(pts, o, rand) {
      if (isNoPaint(o.fill)) return;
      switch (o.fillStyle) {
        case 'solid': this._solidFill(pts, o, rand); break;
        case 'cross-hatch':
          this._hachure(pts, o, rand, o.hachureAngle);
          this._hachure(pts, o, rand, o.hachureAngle + 90);
          break;
        case 'zigzag': this._zigzag(pts, o, rand); break;
        case 'dots': this._dots(pts, o, rand); break;
        case 'hachure':
        default: this._hachure(pts, o, rand, o.hachureAngle); break;
      }
    }

    _solidFill(pts, o, rand) {
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      ctx.beginPath();
      // 轮廓做轻微抖动，与描边略有差异，增加手绘感
      const j = o.roughness;
      ctx.moveTo(pts[0][0] + (rand() - 0.5) * j, pts[0][1] + (rand() - 0.5) * j);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] + (rand() - 0.5) * j, pts[i][1] + (rand() - 0.5) * j);
      }
      ctx.closePath();
      ctx.fill();
    }

    /**
     * 计算水平线 y 与多边形（已旋转）各边的交点，返回排序后的 x 坐标。
     * 多边形按闭合处理（取模连接首尾）。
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

    /** 扫描线求排线段：把图形旋转到水平，按 gap 逐行取交点区间，再逆旋转回来 */
    _hachureLines(pts, angleDeg, gap) {
      const angle = angleDeg * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const rot = pts.map(p => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]);

      let minY = Infinity, maxY = -Infinity;
      for (const p of rot) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }

      const lines = [];
      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = this._getIntersections(rot, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          lines.push([
            [xs[i] * cos + y * sin, -xs[i] * sin + y * cos],
            [xs[i + 1] * cos + y * sin, -xs[i + 1] * sin + y * cos]
          ]);
        }
      }
      return lines;
    }

    _hachure(pts, o, rand, angleDeg) {
      const gap = Math.max(o.hachureGap, 0.1);
      const lines = this._hachureLines(pts, angleDeg, gap);
      if (!lines.length) return;

      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 填充线用更收敛的抖动，保持整洁
      const fo = {
        roughness: Math.min(o.roughness * 0.5, 1),
        bowing: o.bowing,
        maxRandomnessOffset: o.maxRandomnessOffset,
        preserveVertices: false
      };
      ctx.beginPath();
      for (const ln of lines) {
        this._line(ln[0][0], ln[0][1], ln[1][0], ln[1][1], fo, rand, true, false);
      }
      ctx.stroke();
    }

    _zigzag(pts, o, rand) {
      const gap = Math.max(o.hachureGap, 0.1);
      const lines = this._hachureLines(pts, o.hachureAngle, gap);
      if (!lines.length) return;

      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();

      const amp = gap * 0.5;
      for (const ln of lines) {
        const [x1, y1] = ln[0], [x2, y2] = ln[1];
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len === 0) continue;
        // 沿线方向 ux,uy；垂直方向 nx,ny
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;
        const n = Math.max(2, Math.ceil(len / 6));
        ctx.moveTo(x1, y1);
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const bx = x1 + dx * t, by = y1 + dy * t;
          const sign = k % 2 === 0 ? 1 : -1;
          const off = (k === n) ? 0 : sign * amp * (0.6 + rand() * 0.5);
          ctx.lineTo(bx + nx * off, by + ny * off);
        }
      }
      ctx.stroke();
    }

    _dots(pts, o, rand) {
      const gap = Math.max(o.hachureGap, 0.1);
      const b = getBounds(pts);
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      ctx.beginPath();

      // 扫描线：按行取交点区间，只在多边形内部撒点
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

    /* ---------- 椭圆 ---------- */

    _ellipseParams(w, h, o, rand) {
      const psq = Math.sqrt(Math.PI * 2 * Math.sqrt(((w / 2) * (w / 2) + (h / 2) * (h / 2)) / 2));
      const stepCount = Math.max(o.curveStepCount, (o.curveStepCount / Math.sqrt(200)) * psq);
      const increment = (Math.PI * 2) / stepCount;
      let rx = Math.abs(w / 2), ry = Math.abs(h / 2);
      const curveFitRandomness = 1 - o.curveFitting;
      rx += _offsetOpt(rx * curveFitRandomness, o, rand);
      ry += _offsetOpt(ry * curveFitRandomness, o, rand);
      return { increment, rx, ry };
    }

    /**
     * 生成椭圆采样点。
     * 返回 { core, all }：core 为落在椭圆上的“核心点”（用于填充边界），
     * all 为带首尾锚点、起点过冲的点串（用于 _curve 描边）。
     */
    _computeEllipsePoints(increment, cx, cy, rx, ry, offset, overlap, o, rand) {
      const core = [], all = [];
      if (o.roughness === 0) {
        increment /= 4;
        all.push([cx + rx * Math.cos(-increment), cy + ry * Math.sin(-increment)]);
        for (let a = 0; a <= Math.PI * 2; a += increment) {
          const p = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
          core.push(p); all.push(p);
        }
        all.push([cx + rx, cy]);
        all.push([cx + rx * Math.cos(increment), cy + ry * Math.sin(increment)]);
      } else {
        const radOffset = _offsetOpt(0.5, o, rand) - Math.PI / 2;
        all.push([
          _offsetOpt(offset, o, rand) + cx + 0.9 * rx * Math.cos(radOffset - increment),
          _offsetOpt(offset, o, rand) + cy + 0.9 * ry * Math.sin(radOffset - increment)
        ]);
        const endAngle = Math.PI * 2 + radOffset - 0.01;
        for (let a = radOffset; a < endAngle; a += increment) {
          const p = [
            _offsetOpt(offset, o, rand) + cx + rx * Math.cos(a),
            _offsetOpt(offset, o, rand) + cy + ry * Math.sin(a)
          ];
          core.push(p); all.push(p);
        }
        all.push([
          _offsetOpt(offset, o, rand) + cx + rx * Math.cos(radOffset + Math.PI * 2 + overlap * 0.5),
          _offsetOpt(offset, o, rand) + cy + ry * Math.sin(radOffset + Math.PI * 2 + overlap * 0.5)
        ]);
        all.push([
          _offsetOpt(offset, o, rand) + cx + 0.98 * rx * Math.cos(radOffset + overlap),
          _offsetOpt(offset, o, rand) + cy + 0.98 * ry * Math.sin(radOffset + overlap)
        ]);
        all.push([
          _offsetOpt(offset, o, rand) + cx + 0.9 * rx * Math.cos(radOffset + overlap * 0.5),
          _offsetOpt(offset, o, rand) + cy + 0.9 * ry * Math.sin(radOffset + overlap * 0.5)
        ]);
      }
      return { core, all };
    }

    /* ---------- 公开 API ---------- */

    line(x1, y1, x2, y2, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      this._strokePath(() => this._doubleLine(x1, y1, x2, y2, o, rand, false), o);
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
      const p = this._ellipseParams(w, h, o, rand);
      const ov = p.increment * _offset(0.1, _offset(0.4, 1, o, rand), o, rand);
      const first = this._computeEllipsePoints(p.increment, cx, cy, p.rx, p.ry, 1, ov, o, rand);

      // 先填充（在描边之下），用核心点闭合多边形作为边界
      if (!isNoPaint(o.fill) && first.core.length >= 3) {
        this._fillShape(first.core.concat([first.core[0]]), o, rand);
      }

      // 描边：一条曲线；未禁用多冲程且有粗糙度时再叠一条
      this._strokePath(() => {
        this._curve(first.all, o);
        if (!o.disableMultiStroke && o.roughness !== 0) {
          const second = this._computeEllipsePoints(p.increment, cx, cy, p.rx, p.ry, 1.5, 0, o, rand);
          this._curve(second.all, o);
        }
      }, o);
    }

    polygon(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      const closed = pts.concat([pts[0]]);
      if (!isNoPaint(o.fill) && pts.length >= 3) this._fillShape(closed, o, rand);
      this._linearPath(closed, false, o, rand);
    }

    /** 开放折线（逐边直线抖动，不闭合） */
    polyline(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      this._linearPath(pts, false, o, rand);
    }

    /** Catmull-Rom 平滑曲线 */
    curve(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      this._strokePath(() => {
        this._curveWithParams(pts, o, rand);
        if (!o.disableMultiStroke && o.strokePasses > 1) {
          this._curveWithParams(pts, o, rand);
        }
      }, o);
    }

    /** SVG Path 子集（支持 M/L/H/V/Q/C/S/T/Z，A 命令暂不支持） */
    path(d, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const polys = this._parsePath(d);
      for (const raw of polys) {
        if (raw.length < 2) continue;
        const isClosed = raw.length >= 3 &&
          Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) < 1;
        if (isClosed) this._fillShape(raw, o, rand);
        // 用平滑样条描边（对有机形状效果最佳；直角会被略微圆化）
        this._strokePath(() => {
          this._curveWithParams(raw, o, rand);
          if (!o.disableMultiStroke && o.strokePasses > 1) {
            this._curveWithParams(raw, o, rand);
          }
        }, o);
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
