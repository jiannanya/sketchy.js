/**
 * sketchy.js v2.4.0
 * 零依赖轻量级手绘风格 Canvas 渲染库
 *
 * v2 相较 v1 的内核升级（第①段：强化路径/弧线能力）：
 *   · path() 改为「逐段手绘」：直线段仍是直线、贝塞尔仍按贝塞尔抖动，
 *     转角被保留而非被 Catmull-Rom 全局抹圆（这是 v1 最大的观感短板）
 *   · 原生支持 SVG Path 的 A/a 椭圆弧命令（v1 直接跳过）
 *   · 新增 arc() 方法（open / closed 扇形）
 *   · 填充支持多轮廓与孔洞（even-odd），复杂/自交/带洞路径不再错乱
 *
 * v2.1–2.3 的表现力升级：
 *   · 描边虚线 strokeLineDash、圆角 radius（rect/polygon 手绘弧角）
 *   · 压感锥形笔触 taper：变宽描边（毛笔/钢笔提按）
 *   · 新增填充样式 dashed / zigzag-line / sunburst（放射），并支持 fillLineDash
 *   · SVG 导出（sketchy.svg(w,h) → toSVG()）、风格预设 presets、autoSeed 自增种子
 *
 * v2.4 的填充随形（第③段收尾）：
 *   · 「排线随形」fillStyle:'contour' 或 hachureCurve>0 让排线顺形状弯曲，
 *     长跨度弯得多、边缘几乎平，一组弧嵌套成鼓起的明暗调子；可叠加到
 *     hachure/cross-hatch/dashed（默认 hachureCurve=0，等同旧版直线排线）
 *
 * 保留 v1 的核心描边算法：
 *   · 每条边一条三次贝塞尔（控制点落在 ~1/3、2/3 处并随机偏移）
 *   · 叠加垂直方向的 bowing 位移，产生自然的“手抖”弯曲
 *   · 按线长做 roughnessGain 衰减，长线更平直
 *   · 双冲程（base + overlay）叠画，overlay 用半幅偏移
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

  function boundsOfContours(contours) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of contours) for (const p of c) {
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

  // 三次贝塞尔在 t 处求值
  function cubicAt(p0, c1, c2, p1, t) {
    const it = 1 - t;
    const a = it * it * it, b = 3 * it * it * t, c = 3 * it * t * t, d = t * t * t;
    return [
      a * p0[0] + b * c1[0] + c * c2[0] + d * p1[0],
      a * p0[1] + b * c1[1] + c * c2[1] + d * p1[1]
    ];
  }

  // SVG 数值格式化（保留 2 位小数、自动去除多余零）
  function _n(v) { return Math.round(v * 100) / 100; }

  /* ============ 风格预设（一行切换整体气质） ============ */
  const PRESETS = {
    default:   {},
    // 精细技术草图：细线、低粗糙、单冲程
    fine:      { roughness: 0.6, strokeWidth: 1, bowing: 0.7, maxRandomnessOffset: 1, disableMultiStroke: true },
    // 干净利落：低粗糙、单冲程、几乎不弯
    neat:      { roughness: 0.4, strokeWidth: 2, bowing: 0.5, disableMultiStroke: true },
    // 粗重：粗线 + 交叉排线
    bold:      { roughness: 1.1, strokeWidth: 3.5, bowing: 1, fillStyle: 'cross-hatch', fillWeight: 1.4, hachureGap: 6 },
    // 漫画：明显手抖、双冲程、排线填充
    comic:     { roughness: 1.6, strokeWidth: 3, bowing: 1.4, fillStyle: 'hachure', hachureGap: 6, strokePasses: 2 },
    // 潦草速写：多冲程、大随机
    sketch:    { roughness: 1.8, strokeWidth: 1.5, bowing: 1.2, strokePasses: 3, maxRandomnessOffset: 3 },
    // 狂野：极大抖动
    wild:      { roughness: 2.6, strokeWidth: 2, bowing: 2, strokePasses: 3, maxRandomnessOffset: 4 },
    // 毛笔/书法：柳叶锥形笔锋
    ink:       { taper: 0.5, strokeWidth: 6, roughness: 0.8, bowing: 1 },
    // 钢笔：两端渐细的顺滑笔触
    brush:     { taper: 0.35, strokeWidth: 5, roughness: 1, bowing: 1.2 },
    // 蓝图：蓝线 + 排线
    blueprint: { stroke: '#2e6fb7', roughness: 0.7, strokeWidth: 1.2, fillStyle: 'hachure', hachureGap: 7 }
  };

  /* ============ SVG 录制上下文（矢量导出） ============ */
  /**
   * 一个「假 2D 上下文」：实现 Sketchy 实际用到的全部 ctx 方法，把每次
   * fill()/stroke() 落成一条 <path>。因为整套手绘算法都经由 ctx，故录制它
   * 即可零改动地把任意图形导出为矢量 SVG（无需另起一套 SVG 分支）。
   */
  class SvgCtx {
    constructor(width, height) {
      this.width = width; this.height = height;
      this.parts = [];
      this._d = '';
      this._dash = null;
      this.lineDashOffset = 0;
      this.fillStyle = '#000000';
      this.strokeStyle = '#000000';
      this.lineWidth = 1;
      this.lineCap = 'butt';
      this.lineJoin = 'miter';
    }
    clear() { this.parts = []; this._d = ''; }
    beginPath() { this._d = ''; }
    moveTo(x, y) { this._d += 'M' + _n(x) + ' ' + _n(y) + ' '; }
    lineTo(x, y) { this._d += 'L' + _n(x) + ' ' + _n(y) + ' '; }
    bezierCurveTo(a, b, c, d, e, f) {
      this._d += 'C' + _n(a) + ' ' + _n(b) + ' ' + _n(c) + ' ' + _n(d) + ' ' + _n(e) + ' ' + _n(f) + ' ';
    }
    quadraticCurveTo(a, b, c, d) {
      this._d += 'Q' + _n(a) + ' ' + _n(b) + ' ' + _n(c) + ' ' + _n(d) + ' ';
    }
    arc(cx, cy, r, a0, a1, ccw) {
      let start = a0, end = a1;
      if (!ccw && end < start) end += Math.PI * 2;
      if (ccw && start < end) start += Math.PI * 2;
      const span = end - start;
      const steps = Math.max(8, Math.ceil(Math.abs(span) / (Math.PI / 10)));
      const sx = cx + r * Math.cos(start), sy = cy + r * Math.sin(start);
      this._d += (this._d ? 'L' : 'M') + _n(sx) + ' ' + _n(sy) + ' ';
      for (let i = 1; i <= steps; i++) {
        const a = start + span * (i / steps);
        this._d += 'L' + _n(cx + r * Math.cos(a)) + ' ' + _n(cy + r * Math.sin(a)) + ' ';
      }
    }
    closePath() { this._d += 'Z '; }
    setLineDash(a) { this._dash = (a && a.length) ? a.slice() : null; }
    getLineDash() { return this._dash ? this._dash.slice() : []; }
    fill(rule) {
      if (!this._d) return;
      let s = '<path d="' + this._d.trim() + '" fill="' + this.fillStyle + '"';
      if (rule === 'evenodd') s += ' fill-rule="evenodd"';
      s += ' stroke="none"/>';
      this.parts.push(s);
    }
    stroke() {
      if (!this._d) return;
      let s = '<path d="' + this._d.trim() + '" fill="none" stroke="' + this.strokeStyle +
        '" stroke-width="' + _n(this.lineWidth) + '"';
      if (this.lineCap && this.lineCap !== 'butt') s += ' stroke-linecap="' + this.lineCap + '"';
      if (this.lineJoin && this.lineJoin !== 'miter') s += ' stroke-linejoin="' + this.lineJoin + '"';
      if (this._dash) {
        s += ' stroke-dasharray="' + this._dash.map(_n).join(' ') + '"';
        if (this.lineDashOffset) s += ' stroke-dashoffset="' + _n(this.lineDashOffset) + '"';
      }
      s += '/>';
      this.parts.push(s);
    }
    // Sketchy 内部不会调用，但保留以兼容外部/未来
    save() {} restore() {} scale() {} translate() {} rotate() {} clearRect() {}
    toSVG(opts) {
      opts = opts || {};
      const w = opts.width || this.width, h = opts.height || this.height;
      let out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h +
        '" viewBox="0 0 ' + w + ' ' + h + '">';
      if (opts.background) out += '<rect width="' + w + '" height="' + h + '" fill="' + opts.background + '"/>';
      return out + this.parts.join('') + '</svg>';
    }
  }

  /* ============ 核心渲染器 ============ */
  class Sketchy {
    constructor(ctx, defaults) {
      this.ctx = ctx.getContext ? ctx.getContext('2d') : ctx;
      defaults = defaults || {};
      if (defaults.preset && PRESETS[defaults.preset]) {
        defaults = Object.assign({}, PRESETS[defaults.preset], defaults);
      }
      this.defaults = Object.assign({}, defaults);
      this._seedTick = 0; // autoSeed：每次绘制自增，同一基准 seed 下各形状各异且整幅可复现
    }

    /** 更新默认配置 */
    setOptions(options) {
      Object.assign(this.defaults, options);
    }

    _applyPreset(o) {
      o = o || {};
      if (o.preset && PRESETS[o.preset]) return Object.assign({}, PRESETS[o.preset], o);
      return o;
    }

    // 解析随机种子：显式 per-call seed 最优先；否则若默认 seed 存在且 autoSeed 开启，
    // 用「基准 seed + 自增计数」——同一基准下各形状各异、且整幅可复现
    //（避免固定 seed 下同参数形状被“克隆”成一模一样）。
    _resolveSeed(o) {
      const d = this.defaults;
      if (o.seed !== undefined) return o.seed;
      if (d.seed === undefined || d.seed === null) return undefined;
      const auto = o.autoSeed !== undefined ? o.autoSeed
        : (d.autoSeed !== undefined ? d.autoSeed : true);
      return auto ? (d.seed + (this._seedTick++)) : d.seed;
    }

    _options(o) {
      o = this._applyPreset(o);
      const d = this.defaults;
      const pick = (k, def) => o[k] !== undefined ? o[k] : (d[k] !== undefined ? d[k] : def);

      const strokeWidth = pick('strokeWidth', 2);
      // fillWeight 默认取描边的一半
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
        // 排线随形：>0 时排线按自身跨度弯曲（同族同向→嵌套成随形明暗），0=直线（默认，等同旧版）
        hachureCurve: pick('hachureCurve', 0),
        roughness: pick('roughness', 1),
        bowing: pick('bowing', 1),
        maxRandomnessOffset: pick('maxRandomnessOffset', 2),
        curveTightness: pick('curveTightness', 0),
        curveStepCount: pick('curveStepCount', 9),
        curveFitting: pick('curveFitting', 0.95),
        preserveVertices: pick('preserveVertices', false),
        // v2.1（第②段·描边表现力）
        strokeLineDash: o.strokeLineDash !== undefined ? o.strokeLineDash : d.strokeLineDash,
        strokeLineDashOffset: pick('strokeLineDashOffset', 0),
        // 压感锥形笔触：0=等宽（关闭），(0,0.5] 两端渐细，0.5≈柳叶/书法笔锋
        taper: pick('taper', 0),
        // 圆角半径：>0 时 rect/polygon 走圆角路径（手绘弧角）
        radius: pick('radius', 0),
        // v2.2（第③段·填充升级）
        fillLineDash: o.fillLineDash !== undefined ? o.fillLineDash : d.fillLineDash,
        fillLineDashOffset: pick('fillLineDashOffset', 0),
        seed: this._resolveSeed(o)
      };
    }

    _rand(seed) {
      return mulberry32(seed != null ? seed : Math.floor(Math.random() * 2147483647));
    }

    /**
     * 计算「一条手绘线」对应的抖动三次贝塞尔（不触碰 ctx，纯数据）。
     * 供 _line（描边）与 taper（采样成点）共用同一套手绘几何。
     * @returns {{p0,c1,c2,p1:[number,number]}}
     */
    _lineCubic(x1, y1, x2, y2, o, rand, overlay) {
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

      return {
        p0: [x1 + (preserve ? 0 : r()), y1 + (preserve ? 0 : r())],
        c1: [midDispX + x1 + (x2 - x1) * divergePoint + r(),
             midDispY + y1 + (y2 - y1) * divergePoint + r()],
        c2: [midDispX + x1 + 2 * (x2 - x1) * divergePoint + r(),
             midDispY + y1 + 2 * (y2 - y1) * divergePoint + r()],
        p1: [x2 + (preserve ? 0 : r()), y2 + (preserve ? 0 : r())]
      };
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
      const cb = this._lineCubic(x1, y1, x2, y2, o, rand, overlay);
      if (move) ctx.moveTo(cb.p0[0], cb.p0[1]);
      ctx.bezierCurveTo(cb.c1[0], cb.c1[1], cb.c2[0], cb.c2[1], cb.p1[0], cb.p1[1]);
    }

    /**
     * 计算「一条手绘三次贝塞尔」的抖动版本（保留曲线形态，仅偏移 4 个点）。
     * @returns {{p0,c1,c2,p1:[number,number]}}
     */
    _bezierCubic(p0, c1, c2, p1, o, rand, overlay) {
      const preserve = o.preserveVertices;
      let offset = o.maxRandomnessOffset || 0;
      const chordSq = (p0[0] - p1[0]) ** 2 + (p0[1] - p1[1]) ** 2;
      if (offset * offset * 100 > chordSq && chordSq > 0) offset = Math.sqrt(chordSq) / 10;
      const amt = overlay ? offset / 2 : offset;
      const r = () => _offsetOpt(amt, o, rand);
      const rc = () => _offsetOpt(amt * 1.5, o, rand); // 控制点抖动稍大，弯曲更活
      return {
        p0: [p0[0] + (preserve ? 0 : r()), p0[1] + (preserve ? 0 : r())],
        c1: [c1[0] + rc(), c1[1] + rc()],
        c2: [c2[0] + rc(), c2[1] + rc()],
        p1: [p1[0] + (preserve ? 0 : r()), p1[1] + (preserve ? 0 : r())]
      };
    }

    /**
     * 单条手绘三次贝塞尔（保留曲线本身，仅对 4 个点做随机偏移），追加到当前路径。
     * 这是 v2 让 path()/arc() 保真的关键：曲线仍是曲线、直线仍是直线、尖角被保留。
     */
    _bezier(p0, c1, c2, p1, o, rand, move, overlay) {
      const ctx = this.ctx;
      const cb = this._bezierCubic(p0, c1, c2, p1, o, rand, overlay);
      if (move) ctx.moveTo(cb.p0[0], cb.p0[1]);
      ctx.bezierCurveTo(cb.c1[0], cb.c1[1], cb.c2[0], cb.c2[1], cb.p1[0], cb.p1[1]);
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

    /** 统一的“开始路径→构建→描边”封装（支持 strokeLineDash 虚线） */
    _strokePath(build, o) {
      if (isNoPaint(o.stroke)) return;
      const ctx = this.ctx;
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = o.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const dash = o.strokeLineDash;
      const dashed = dash && dash.length;
      if (dashed) {
        ctx.setLineDash(dash);
        ctx.lineDashOffset = o.strokeLineDashOffset || 0;
      }
      ctx.beginPath();
      build();
      ctx.stroke();
      if (dashed) { ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    }

    /* ---------- 压感锥形笔触 taper（变宽描边） ---------- */

    // 沿弧长归一化位置 s∈[0,1] 的宽度系数。ramp=两端渐变占比，smoothstep 收边。
    _taperProfile(s, taper) {
      if (!taper || taper <= 0) return 1;
      const ramp = Math.min(0.5, taper);
      let f;
      if (s < ramp) f = s / ramp;
      else if (s > 1 - ramp) f = (1 - s) / ramp;
      else f = 1;
      return f * f * (3 - 2 * f); // smoothstep，端点更柔顺
    }

    // Catmull-Rom 控制点串 → 三次贝塞尔段数组（纯数据，供 taper 采样）
    _catmullToCubics(ps, o) {
      const segs = [];
      const s = 1 - (o.curveTightness || 0);
      for (let i = 1; i + 2 < ps.length; i++) {
        const cm1 = ps[i - 1], c0 = ps[i], c1 = ps[i + 1], c2 = ps[i + 2];
        segs.push({
          type: 'C', p0: [c0[0], c0[1]],
          c1: [c0[0] + (s * c1[0] - s * cm1[0]) / 6, c0[1] + (s * c1[1] - s * cm1[1]) / 6],
          c2: [c1[0] + (s * c0[0] - s * c2[0]) / 6, c1[1] + (s * c0[1] - s * c2[1]) / 6],
          p1: [c1[0], c1[1]]
        });
      }
      return segs;
    }

    /**
     * 把一串几何段（L/C）转成「连续的抖动折线点」，与 ctx 描边轨迹一致：
     * 首段 moveTo 抖动起点，其后每段从上一落点续画（bezierCurveTo 语义）。
     */
    _segsToPolyline(segs, o, rand, overlay, stepsPerSeg) {
      const pts = [];
      const steps = stepsPerSeg || 10;
      let cur = null, first = true;
      for (const seg of segs) {
        const cb = seg.type === 'C'
          ? this._bezierCubic(seg.p0, seg.c1, seg.c2, seg.p1, o, rand, overlay)
          : this._lineCubic(seg.p0[0], seg.p0[1], seg.p1[0], seg.p1[1], o, rand, overlay);
        if (first) { cur = cb.p0.slice(); pts.push(cur.slice()); first = false; }
        for (let k = 1; k <= steps; k++) pts.push(cubicAt(cur, cb.c1, cb.c2, cb.p1, k / steps));
        cur = cb.p1;
      }
      return pts;
    }

    // Catmull-Rom 曲线 → 抖动折线点（taper 用）
    _curvePolyline(points, o, rand) {
      const mo = o.maxRandomnessOffset;
      const off = (p) => [p[0] + _offsetOpt(mo, o, rand), p[1] + _offsetOpt(mo, o, rand)];
      const ps = [off(points[0]), off(points[0])];
      for (let i = 1; i < points.length; i++) {
        ps.push(off(points[i]));
        if (i === points.length - 1) ps.push(off(points[i]));
      }
      const segs = this._catmullToCubics(ps, o);
      if (!segs.length) return points.map(p => p.slice ? p.slice() : [p[0], p[1]]);
      const pts = [segs[0].p0.slice()];
      for (const seg of segs) for (let k = 1; k <= 10; k++) pts.push(cubicAt(seg.p0, seg.c1, seg.c2, seg.p1, k / 10));
      return pts;
    }

    /**
     * 变宽描边：把折线渲染成一条「两侧按 taper 廓形外扩」的填充带（ribbon）。
     * 中段最粗、两端渐细，模拟钢笔/毛笔的压感提按。
     */
    _ribbon(pts, o) {
      if (!pts || pts.length < 2) return;
      // 去除重合点，避免切向为 0
      const clean = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i], q = clean[clean.length - 1];
        if (Math.abs(p[0] - q[0]) > 1e-4 || Math.abs(p[1] - q[1]) > 1e-4) clean.push(p);
      }
      if (clean.length < 2) return;

      const cum = [0];
      for (let i = 1; i < clean.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(clean[i][0] - clean[i - 1][0], clean[i][1] - clean[i - 1][1]));
      }
      const total = cum[cum.length - 1] || 1;
      const hw = o.strokeWidth / 2;
      const n = clean.length;
      const left = [], right = [];
      for (let i = 0; i < n; i++) {
        const a = clean[Math.max(0, i - 1)], b = clean[Math.min(n - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1];
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = -ty, ny = tx;
        const w = hw * this._taperProfile(cum[i] / total, o.taper);
        left.push([clean[i][0] + nx * w, clean[i][1] + ny * w]);
        right.push([clean[i][0] - nx * w, clean[i][1] - ny * w]);
      }
      const ctx = this.ctx;
      ctx.fillStyle = o.stroke;
      ctx.beginPath();
      ctx.moveTo(left[0][0], left[0][1]);
      for (let i = 1; i < n; i++) ctx.lineTo(left[i][0], left[i][1]);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath();
      ctx.fill();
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

    /* ---------- 填充（v2：支持多轮廓 + 孔洞 even-odd） ---------- */

    // 归一化为「轮廓数组」：既接受单轮廓 [[x,y],...]，也接受多轮廓 [[[x,y],...],...]
    _normContours(c) {
      if (!c || !c.length) return [];
      return (typeof c[0][0] === 'number') ? [c] : c;
    }

    _fillShape(contours, o, rand) {
      if (isNoPaint(o.fill)) return;
      contours = this._normContours(contours);
      if (!contours.length) return;
      const curve = o.hachureCurve || 0; // 排线随形弯曲量（0=直线，等同旧版）
      switch (o.fillStyle) {
        case 'solid': this._solidFill(contours, o, rand); break;
        case 'cross-hatch':
          this._hachure(contours, o, rand, o.hachureAngle, null, curve);
          this._hachure(contours, o, rand, o.hachureAngle + 90, null, curve);
          break;
        case 'zigzag': this._zigzag(contours, o, rand); break;
        case 'dots': this._dots(contours, o, rand); break;
        // ── 第③段新增 ──
        case 'dashed': {
          const gap = Math.max(o.hachureGap, 0.1);
          const dash = (o.fillLineDash && o.fillLineDash.length)
            ? o.fillLineDash : [gap * 0.7, gap * 0.5];
          this._hachure(contours, o, rand, o.hachureAngle, dash, curve);
          break;
        }
        case 'zigzag-line': this._zigzagLine(contours, o, rand); break;
        case 'sunburst': this._sunburst(contours, o, rand); break;
        // 排线随形：排线顺着形状弯曲的明暗调子。
        // 未显式给 hachureCurve 时用默认弯曲量 1；给了则尊重用户值。
        case 'contour': this._hachure(contours, o, rand, o.hachureAngle,
          (o.fillLineDash && o.fillLineDash.length) ? o.fillLineDash : null,
          curve > 0 ? curve : 1); break;
        case 'hachure':
        default: this._hachure(contours, o, rand, o.hachureAngle,
          (o.fillLineDash && o.fillLineDash.length) ? o.fillLineDash : null, curve); break;
      }
    }

    _solidFill(contours, o, rand) {
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      ctx.beginPath();
      const j = o.roughness;
      // 多个子轮廓一起进 path，用 even-odd 让内轮廓成为孔洞
      for (const pts of contours) {
        if (pts.length < 2) continue;
        ctx.moveTo(pts[0][0] + (rand() - 0.5) * j, pts[0][1] + (rand() - 0.5) * j);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i][0] + (rand() - 0.5) * j, pts[i][1] + (rand() - 0.5) * j);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }

    /**
     * 计算水平线 y 与「所有轮廓」各边的交点，返回排序后的 x 坐标。
     * 每个轮廓按闭合处理（取模连接首尾）→ even-odd 配对自动得到孔洞。
     */
    _getIntersections(contours, y) {
      const xs = [];
      for (const rot of contours) {
        const n = rot.length;
        for (let i = 0; i < n; i++) {
          const a = rot[i], b = rot[(i + 1) % n];
          if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
            const t = (y - a[1]) / (b[1] - a[1]);
            xs.push(a[0] + t * (b[0] - a[0]));
          }
        }
      }
      return xs.sort((a, b) => a - b);
    }

    /** 扫描线求排线段：把所有轮廓旋转到水平，按 gap 逐行取交点区间，再逆旋转回来 */
    _hachureLines(contours, angleDeg, gap) {
      const angle = angleDeg * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const rots = contours.map(pts => pts.map(p => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos]));

      let minY = Infinity, maxY = -Infinity;
      for (const rot of rots) for (const p of rot) {
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }

      const lines = [];
      for (let y = minY + gap * 0.5; y < maxY; y += gap) {
        const xs = this._getIntersections(rots, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          lines.push([
            [xs[i] * cos + y * sin, -xs[i] * sin + y * cos],
            [xs[i + 1] * cos + y * sin, -xs[i + 1] * sin + y * cos]
          ]);
        }
      }
      return lines;
    }

    _hachure(contours, o, rand, angleDeg, dash, curve) {
      const gap = Math.max(o.hachureGap, 0.1);
      const lines = this._hachureLines(contours, angleDeg, gap);
      if (!lines.length) return;

      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (dash && dash.length) { ctx.setLineDash(dash); ctx.lineDashOffset = o.fillLineDashOffset || 0; }

      // 填充线用更收敛的抖动，保持整洁
      const fo = {
        roughness: Math.min(o.roughness * 0.5, 1),
        bowing: o.bowing,
        maxRandomnessOffset: o.maxRandomnessOffset,
        preserveVertices: false
      };
      ctx.beginPath();
      if (curve > 0) {
        // 排线随形：每条排线按自身跨度弯成一段弧。同族排线方向一致→法向一致→
        // 全体同向弯曲，长跨度（形心附近）弯得多、短跨度（轮廓边缘）几乎平，
        // 一组弧自然嵌套成鼓起的明暗调子。
        const K = Math.min(curve, 2) * 0.16;
        for (const ln of lines) {
          const a = ln[0], b = ln[1];
          const dx = b[0] - a[0], dy = b[1] - a[1];
          const len = Math.hypot(dx, dy);
          if (len < 1e-3) continue;
          const nx = -dy / len, ny = dx / len; // 排线法向（同族一致）
          const bow = len * K;
          const mx = (a[0] + b[0]) / 2 + nx * bow, my = (a[1] + b[1]) / 2 + ny * bow;
          // 过中点的二次曲线 → 三次控制点，再叠手绘抖动
          const c1 = [a[0] + 2 / 3 * (mx - a[0]), a[1] + 2 / 3 * (my - a[1])];
          const c2 = [b[0] + 2 / 3 * (mx - b[0]), b[1] + 2 / 3 * (my - b[1])];
          this._bezier(a, c1, c2, b, fo, rand, true, false);
        }
      } else {
        for (const ln of lines) {
          this._line(ln[0][0], ln[0][1], ln[1][0], ln[1][1], fo, rand, true, false);
        }
      }
      ctx.stroke();
      if (dash && dash.length) { ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    }

    /**
     * zigzag-line：把相邻扫描线首尾相连，画成一条连续来回的锯齿填充线。
     * 与 'zigzag'（每条线自身抖成小锯齿）不同，这是整片相连的来回连笔。
     */
    _zigzagLine(contours, o, rand) {
      const gap = Math.max(o.hachureGap, 0.1);
      const lines = this._hachureLines(contours, o.hachureAngle, gap);
      if (!lines.length) return;

      const fo = {
        roughness: Math.min(o.roughness * 0.5, 1),
        bowing: o.bowing,
        maxRandomnessOffset: o.maxRandomnessOffset,
        preserveVertices: false
      };
      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // 交替方向串起端点：a→b, b'→a', a''→b'' …，相邻线端相连成连续折线
      let prev = null;
      for (let i = 0; i < lines.length; i++) {
        const ends = (i % 2 === 0) ? [lines[i][0], lines[i][1]] : [lines[i][1], lines[i][0]];
        if (prev) this._line(prev[0], prev[1], ends[0][0], ends[0][1], fo, rand, true, false);
        this._line(ends[0][0], ends[0][1], ends[1][0], ends[1][1], fo, rand, !prev, false);
        prev = ends[1];
      }
      ctx.stroke();
    }

    // 射线 (ox,oy)+t*(dx,dy) 与线段 (a,b) 的最近正向交点参数 t（无交返回 Infinity）
    _rayHit(ox, oy, dx, dy, a, b) {
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) return Infinity;
      const t = ((a[0] - ox) * ey - (a[1] - oy) * ex) / den;
      const u = ((a[0] - ox) * dy - (a[1] - oy) * dx) / den;
      if (t > 1e-6 && u >= 0 && u <= 1) return t;
      return Infinity;
    }

    /**
     * sunburst（放射填充）：从形心向外发散手绘线，
     * 每条线止于射线与轮廓的最近交点。适合太阳、花、爆炸等。
     */
    _sunburst(contours, o, rand) {
      const b = boundsOfContours(contours);
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      const R = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2 || 1;
      const gap = Math.max(o.hachureGap, 0.1);
      const count = Math.max(10, Math.round((2 * Math.PI * (R * 0.6)) / gap));

      const fo = {
        roughness: Math.min(o.roughness * 0.6, 1),
        bowing: o.bowing,
        maxRandomnessOffset: o.maxRandomnessOffset,
        preserveVertices: false
      };
      const ctx = this.ctx;
      ctx.strokeStyle = o.fill;
      ctx.lineWidth = o.fillWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();

      const a0 = rand() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const ang = a0 + (k / count) * Math.PI * 2 + (rand() - 0.5) * (Math.PI / count) * 0.6;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        // 找最近正向边界交点
        let best = Infinity;
        for (const rot of contours) {
          const n = rot.length;
          for (let i = 0; i < n; i++) {
            const t = this._rayHit(cx, cy, dx, dy, rot[i], rot[(i + 1) % n]);
            if (t < best) best = t;
          }
        }
        if (!isFinite(best)) best = R;
        const len = best * (0.72 + rand() * 0.24); // 长短参差，更自然
        this._line(cx, cy, cx + dx * len, cy + dy * len, fo, rand, true, false);
      }
      ctx.stroke();
    }

    _zigzag(contours, o, rand) {
      const gap = Math.max(o.hachureGap, 0.1);
      const lines = this._hachureLines(contours, o.hachureAngle, gap);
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

    _dots(contours, o, rand) {
      const gap = Math.max(o.hachureGap, 0.1);
      const b = boundsOfContours(contours);
      const ctx = this.ctx;
      ctx.fillStyle = o.fill;
      ctx.beginPath();

      for (let y = b.minY; y <= b.maxY; y += gap) {
        const xs = this._getIntersections(contours, y);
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

    /* ---------- 弧线 → 贝塞尔 转换（新增） ---------- */

    /**
     * 中心参数化椭圆弧 → 一组三次贝塞尔。
     * (cx,cy) 圆心；rx,ry 半径；a0→a1 弧度角（可正可负，决定方向）。
     */
    _arcBeziers(cx, cy, rx, ry, a0, a1) {
      const beziers = [];
      const dtheta = a1 - a0;
      if (dtheta === 0) return beziers;
      const segs = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2)));
      const delta = dtheta / segs;
      const t = (8 / 3) * Math.sin(delta / 4) * Math.sin(delta / 4) / Math.sin(delta / 2);
      let ang1 = a0;
      let sx = cx + rx * Math.cos(a0), sy = cy + ry * Math.sin(a0);
      for (let i = 0; i < segs; i++) {
        const ang2 = ang1 + delta;
        const ex = cx + rx * Math.cos(ang2), ey = cy + ry * Math.sin(ang2);
        const d1x = -rx * Math.sin(ang1), d1y = ry * Math.cos(ang1);
        const d2x = -rx * Math.sin(ang2), d2y = ry * Math.cos(ang2);
        beziers.push({
          type: 'C', p0: [sx, sy],
          c1: [sx + t * d1x, sy + t * d1y],
          c2: [ex - t * d2x, ey - t * d2y],
          p1: [ex, ey]
        });
        sx = ex; sy = ey; ang1 = ang2;
      }
      return beziers;
    }

    /**
     * SVG 端点参数化椭圆弧 (A/a 命令) → 一组三次贝塞尔（或退化为直线）。
     * 参数与 SVG 规范一致：rx ry x-axis-rotation large-arc-flag sweep-flag x y
     */
    _svgArcToBeziers(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2) {
      if (rx === 0 || ry === 0) {
        return [{ type: 'L', p0: [x1, y1], p1: [x2, y2] }];
      }
      rx = Math.abs(rx); ry = Math.abs(ry);
      const phi = (phiDeg % 360) * Math.PI / 180;
      const cosp = Math.cos(phi), sinp = Math.sin(phi);
      const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
      const x1p = cosp * dx + sinp * dy;
      const y1p = -sinp * dx + cosp * dy;

      // 半径修正
      let lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
      if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; }

      const sign = (fa !== fs) ? 1 : -1;
      let num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
      const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
      const co = sign * Math.sqrt(Math.max(0, num / den));
      const cxp = co * (rx * y1p / ry);
      const cyp = co * (-ry * x1p / rx);
      const cx = cosp * cxp - sinp * cyp + (x1 + x2) / 2;
      const cy = sinp * cxp + cosp * cyp + (y1 + y2) / 2;

      const angle = (ux, uy, vx, vy) => {
        const dot = ux * vx + uy * vy;
        const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
        let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
        if (ux * vy - uy * vx < 0) a = -a;
        return a;
      };
      const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry;
      const vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
      const theta1 = angle(1, 0, ux, uy);
      let dtheta = angle(ux, uy, vx, vy);
      if (!fs && dtheta > 0) dtheta -= 2 * Math.PI;
      if (fs && dtheta < 0) dtheta += 2 * Math.PI;

      // 生成未旋转/未平移的单位化贝塞尔，再套用 phi 旋转与圆心平移
      const segs = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2)));
      const delta = dtheta / segs;
      const t = (8 / 3) * Math.sin(delta / 4) * Math.sin(delta / 4) / Math.sin(delta / 2);
      const beziers = [];
      let ang1 = theta1;
      const map = (ex, ey) => [cosp * ex - sinp * ey + cx, sinp * ex + cosp * ey + cy];
      let sPt = map(rx * Math.cos(ang1), ry * Math.sin(ang1));
      for (let i = 0; i < segs; i++) {
        const ang2 = ang1 + delta;
        const ePt = map(rx * Math.cos(ang2), ry * Math.sin(ang2));
        // 端点导数（未旋转坐标系）
        const d1x = -rx * Math.sin(ang1), d1y = ry * Math.cos(ang1);
        const d2x = -rx * Math.sin(ang2), d2y = ry * Math.cos(ang2);
        // 控制点：先在未旋转系加切向，再旋转平移
        const c1 = map(rx * Math.cos(ang1) + t * d1x, ry * Math.sin(ang1) + t * d1y);
        const c2 = map(rx * Math.cos(ang2) - t * d2x, ry * Math.sin(ang2) - t * d2y);
        beziers.push({ type: 'C', p0: sPt, c1, c2, p1: ePt });
        sPt = ePt; ang1 = ang2;
      }
      return beziers;
    }

    /* ---------- 路径分段解析（v2 核心：保留段类型与尖角） ---------- */

    /** 把三次贝塞尔细分采样进 flat 点列（用于填充边界） */
    _sampleCubicInto(seg, flat, steps) {
      steps = steps || 8;
      for (let i = 1; i <= steps; i++) {
        flat.push(cubicAt(seg.p0, seg.c1, seg.c2, seg.p1, i / steps));
      }
    }

    /**
     * 解析 SVG path，输出「子路径数组」。每个子路径：
     *   { segs: [{type:'L'|'C', ...}], flat: [[x,y]...], closed: bool }
     * segs 保留几何类型用于描边；flat 为致密点列用于填充。
     * 支持 M/L/H/V/Q/C/S/T/A/Z（含相对命令），A 会转成若干 C。
     */
    _parsePathSegments(d) {
      const re = /([MLHVQCSTAZ])([^MLHVQCSTAZ]*)/gi;
      const subs = [];
      let cur = null;
      let cx = 0, cy = 0, sx = 0, sy = 0;
      let lastCmd = '', lastCx = 0, lastCy = 0, lastQx = 0, lastQy = 0;

      const startSub = (x, y) => {
        if (cur && cur.segs.length) subs.push(cur);
        cur = { segs: [], flat: [[x, y]], closed: false };
      };
      const ensure = () => { if (!cur) startSub(cx, cy); };
      const pushC = (c1, c2, x, y) => {
        const seg = { type: 'C', p0: [cx, cy], c1, c2, p1: [x, y] };
        cur.segs.push(seg);
        this._sampleCubicInto(seg, cur.flat);
      };

      let m;
      while ((m = re.exec(d)) !== null) {
        const cmd = m[1];
        const isRel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        const nums = (m[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
        let i = 0;
        const nx = () => nums[i++];

        switch (C) {
          case 'M': {
            let x = nx(), y = nx();
            if (isRel) { x += cx; y += cy; }
            cx = sx = x; cy = sy = y;
            startSub(x, y);
            while (i < nums.length) {
              let lx = nx(), ly = nx();
              if (isRel) { lx += cx; ly += cy; }
              cur.segs.push({ type: 'L', p0: [cx, cy], p1: [lx, ly] });
              cur.flat.push([lx, ly]);
              cx = lx; cy = ly;
            }
            lastCmd = 'M'; break;
          }
          case 'L':
            ensure();
            while (i < nums.length) {
              let x = nx(), y = nx();
              if (isRel) { x += cx; y += cy; }
              cur.segs.push({ type: 'L', p0: [cx, cy], p1: [x, y] });
              cur.flat.push([x, y]); cx = x; cy = y;
            }
            lastCmd = 'L'; break;
          case 'H':
            ensure();
            while (i < nums.length) {
              let x = nx(); if (isRel) x += cx;
              cur.segs.push({ type: 'L', p0: [cx, cy], p1: [x, cy] });
              cur.flat.push([x, cy]); cx = x;
            }
            lastCmd = 'H'; break;
          case 'V':
            ensure();
            while (i < nums.length) {
              let y = nx(); if (isRel) y += cy;
              cur.segs.push({ type: 'L', p0: [cx, cy], p1: [cx, y] });
              cur.flat.push([cx, y]); cy = y;
            }
            lastCmd = 'V'; break;
          case 'C':
            ensure();
            while (i < nums.length) {
              let c1x = nx(), c1y = nx(), c2x = nx(), c2y = nx(), x = nx(), y = nx();
              if (isRel) { c1x += cx; c1y += cy; c2x += cx; c2y += cy; x += cx; y += cy; }
              pushC([c1x, c1y], [c2x, c2y], x, y);
              lastCx = c2x; lastCy = c2y; cx = x; cy = y;
            }
            lastCmd = 'C'; break;
          case 'S':
            ensure();
            while (i < nums.length) {
              let c2x = nx(), c2y = nx(), x = nx(), y = nx();
              if (isRel) { c2x += cx; c2y += cy; x += cx; y += cy; }
              let c1x, c1y;
              if (lastCmd === 'C' || lastCmd === 'S') { c1x = cx + (cx - lastCx); c1y = cy + (cy - lastCy); }
              else { c1x = cx; c1y = cy; }
              pushC([c1x, c1y], [c2x, c2y], x, y);
              lastCx = c2x; lastCy = c2y; cx = x; cy = y;
            }
            lastCmd = 'S'; break;
          case 'Q':
            ensure();
            while (i < nums.length) {
              let qx = nx(), qy = nx(), x = nx(), y = nx();
              if (isRel) { qx += cx; qy += cy; x += cx; y += cy; }
              // 二次 → 三次 提升
              const c1 = [cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy)];
              const c2 = [x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y)];
              pushC(c1, c2, x, y);
              lastQx = qx; lastQy = qy; cx = x; cy = y;
            }
            lastCmd = 'Q'; break;
          case 'T':
            ensure();
            while (i < nums.length) {
              let x = nx(), y = nx();
              if (isRel) { x += cx; y += cy; }
              let qx, qy;
              if (lastCmd === 'Q' || lastCmd === 'T') { qx = cx + (cx - lastQx); qy = cy + (cy - lastQy); }
              else { qx = cx; qy = cy; }
              const c1 = [cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy)];
              const c2 = [x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y)];
              pushC(c1, c2, x, y);
              lastQx = qx; lastQy = qy; cx = x; cy = y;
            }
            lastCmd = 'T'; break;
          case 'A':
            ensure();
            while (i + 7 <= nums.length) {
              let rx = nx(), ry = nx(), rot = nx(), fa = nx(), fs = nx(), x = nx(), y = nx();
              if (isRel) { x += cx; y += cy; }
              const bez = this._svgArcToBeziers(cx, cy, rx, ry, rot, fa, fs, x, y);
              for (const b of bez) {
                if (b.type === 'L') { cur.segs.push(b); cur.flat.push(b.p1); }
                else { cur.segs.push(b); this._sampleCubicInto(b, cur.flat); }
              }
              cx = x; cy = y;
            }
            lastCmd = 'A'; break;
          case 'Z':
            if (cur) {
              cur.segs.push({ type: 'L', p0: [cx, cy], p1: [sx, sy] });
              cur.flat.push([sx, sy]);
              cur.closed = true;
              subs.push(cur); cur = null;
            }
            cx = sx; cy = sy; lastCmd = 'Z'; break;
          default: lastCmd = C;
        }
      }
      if (cur && cur.segs.length) subs.push(cur);
      return subs;
    }

    /** 逐段描一个子路径（overlay 控制叠画冲程） */
    _strokeSegments(sub, o, rand, overlay) {
      let first = true;
      for (const seg of sub.segs) {
        if (seg.type === 'C') {
          this._bezier(seg.p0, seg.c1, seg.c2, seg.p1, o, rand, first, overlay);
        } else {
          this._line(seg.p0[0], seg.p0[1], seg.p1[0], seg.p1[1], o, rand, first, overlay);
        }
        first = false;
      }
    }

    /* ---------- 公开 API ---------- */

    line(x1, y1, x2, y2, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      if (o.taper > 0) {
        this._ribbon(this._segsToPolyline([{ type: 'L', p0: [x1, y1], p1: [x2, y2] }], o, rand, false, 14), o);
        return;
      }
      this._strokePath(() => this._doubleLine(x1, y1, x2, y2, o, rand, false), o);
    }

    rect(x, y, w, h, o) {
      const oo = this._options(o);
      if (oo.radius > 0) {
        this.path(this._roundRectPath(x, y, w, h, oo.radius), o);
        return;
      }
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

    /**
     * 手绘椭圆弧。
     * @param {number} x,y   圆心
     * @param {number} w,h   外接矩形宽高（= 2rx, 2ry）
     * @param {number} start,end 起止角（弧度）
     * @param {boolean} closed 是否连回圆心成扇形（并可填充）
     */
    arc(x, y, w, h, start, end, closed, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2;
      const bez = this._arcBeziers(x, y, rx, ry, start, end);
      if (!bez.length) return;

      // 采样弧上的点用于填充
      const flat = [bez[0].p0.slice()];
      for (const b of bez) this._sampleCubicInto(b, flat);

      if (!isNoPaint(o.fill)) {
        const poly = closed ? [[x, y]].concat(flat) : flat.slice();
        if (poly.length >= 3) this._fillShape([poly], o, rand);
      }

      // taper：开放弧线渲染成变宽笔触
      if (o.taper > 0 && !closed) {
        this._ribbon(this._segsToPolyline(bez, o, rand, false, 10), o);
        return;
      }

      this._strokePath(() => {
        const strokeArc = (overlay) => {
          let first = true;
          for (const b of bez) { this._bezier(b.p0, b.c1, b.c2, b.p1, o, rand, first, overlay); first = false; }
        };
        strokeArc(false);
        if (closed) {
          const last = flat[flat.length - 1], head = flat[0];
          this._doubleLine(last[0], last[1], x, y, o, rand, false);
          this._doubleLine(x, y, head[0], head[1], o, rand, false);
        }
        if (!o.disableMultiStroke && o.strokePasses > 1 && o.roughness !== 0) strokeArc(true);
      }, o);
    }

    polygon(points, o) {
      const oo = this._options(o);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      if (oo.radius > 0 && pts.length >= 3) {
        this.path(this._roundPolyPath(pts, oo.radius), o);
        return;
      }
      const rand = this._rand(oo.seed);
      const closed = pts.concat([pts[0]]);
      if (!isNoPaint(oo.fill) && pts.length >= 3) this._fillShape(closed, oo, rand);
      this._linearPath(closed, false, oo, rand);
    }

    /** 开放折线（逐边直线抖动，不闭合） */
    polyline(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      if (o.taper > 0) {
        const segs = [];
        for (let i = 0; i + 1 < pts.length; i++) segs.push({ type: 'L', p0: pts[i], p1: pts[i + 1] });
        this._ribbon(this._segsToPolyline(segs, o, rand, false, 8), o);
        return;
      }
      this._linearPath(pts, false, o, rand);
    }

    /** Catmull-Rom 平滑曲线 */
    curve(points, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const pts = points.map(p => Array.isArray(p) ? p : [p.x, p.y]);
      if (pts.length < 2) return;
      if (o.taper > 0) {
        this._ribbon(this._curvePolyline(pts, o, rand), o);
        return;
      }
      this._strokePath(() => {
        this._curveWithParams(pts, o, rand);
        if (!o.disableMultiStroke && o.strokePasses > 1) {
          this._curveWithParams(pts, o, rand);
        }
      }, o);
    }

    /**
     * SVG Path 子集（v2：逐段手绘，保留直线/曲线/尖角；支持 M/L/H/V/Q/C/S/T/A/Z）。
     * 填充支持多子路径 + 孔洞（even-odd）。
     */
    path(d, o) {
      o = this._options(o);
      const rand = this._rand(o.seed);
      const subs = this._parsePathSegments(d);
      if (!subs.length) return;

      // 填充：收集「闭合」子路径（含 Z 闭合，或首尾几乎重合的隐式闭合）作为轮廓
      if (!isNoPaint(o.fill)) {
        const contours = [];
        for (const s of subs) {
          if (s.flat.length < 3) continue;
          const a = s.flat[0], b = s.flat[s.flat.length - 1];
          const closedForFill = s.closed || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;
          if (closedForFill) contours.push(s.flat);
        }
        if (contours.length) this._fillShape(contours, o, rand);
      }

      // 描边：逐段、逐子路径
      if (o.taper > 0) {
        for (const s of subs) this._ribbon(this._segsToPolyline(s.segs, o, rand, false, 10), o);
        return;
      }
      this._strokePath(() => {
        for (const s of subs) this._strokeSegments(s, o, rand, false);
        if (!o.disableMultiStroke && o.strokePasses > 1) {
          for (const s of subs) this._strokeSegments(s, o, rand, true);
        }
      }, o);
    }

    /* ---------- 圆角路径构造（rect/polygon 走圆角时用） ---------- */

    _roundRectPath(x, y, w, h, r) {
      r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
      return `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r}` +
        ` V${y + h - r} A${r},${r} 0 0 1 ${x + w - r},${y + h}` +
        ` H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r}` +
        ` V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`;
    }

    // 圆角多边形：每个顶点内缩 r 后用二次曲线绕过尖角
    _roundPolyPath(pts, r) {
      const n = pts.length;
      let d = '';
      for (let i = 0; i < n; i++) {
        const cur = pts[i], prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
        const v1x = prev[0] - cur[0], v1y = prev[1] - cur[1];
        const v2x = next[0] - cur[0], v2y = next[1] - cur[1];
        const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
        const ri = Math.min(r, l1 / 2, l2 / 2);
        const p1x = cur[0] + v1x / l1 * ri, p1y = cur[1] + v1y / l1 * ri;
        const p2x = cur[0] + v2x / l2 * ri, p2y = cur[1] + v2y / l2 * ri;
        d += (i === 0 ? `M${p1x},${p1y} ` : `L${p1x},${p1y} `);
        d += `Q${cur[0]},${cur[1]} ${p2x},${p2y} `;
      }
      return d + 'Z';
    }
  }

  function canvas(el, defaults) {
    return new Sketchy(el, defaults);
  }

  /** 创建一个「输出 SVG」的绘制器：用法与 canvas 完全相同，最后 rc.toSVG() 取字符串 */
  function svg(width, height, defaults) {
    const rec = new SvgCtx(width, height);
    const inst = new Sketchy(rec, defaults);
    inst.svgCtx = rec;
    inst.toSVG = function (opts) { return rec.toSVG(opts); };
    inst.clear = function () { rec.clear(); return inst; };
    return inst;
  }

  exports.canvas = canvas;
  exports.svg = svg;
  exports.Sketchy = Sketchy;
  exports.presets = PRESETS;
  exports.preset = function (name, overrides) {
    return Object.assign({}, PRESETS[name] || {}, overrides || {});
  };
  exports.version = '2.4.0';
});
