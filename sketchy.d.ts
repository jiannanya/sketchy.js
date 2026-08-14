/**
 * sketchy.js v2.4.0 - TypeScript Definitions
 * 零依赖手绘风格 Canvas / SVG 渲染库
 */

declare namespace sketchy {

  /**
   * 填充样式：
   * - solid        实心（支持多轮廓 even-odd 孔洞）
   * - hachure      单向排线（默认）
   * - cross-hatch  交叉排线
   * - zigzag       每条排线自身抖成小锯齿
   * - dots         点阵
   * - dashed       虚线排线（可用 fillLineDash 自定义线型）★v2.2
   * - zigzag-line  相邻排线首尾相连的连续来回锯齿 ★v2.2
   * - sunburst     从形心向轮廓发散的放射线 ★v2.2
   * - contour      随形排线：排线按自身跨度弯成嵌套弧，营造体积/明暗 ★v2.4
   */
  type FillStyle =
    | 'solid' | 'hachure' | 'cross-hatch' | 'zigzag' | 'dots'
    | 'dashed' | 'zigzag-line' | 'sunburst' | 'contour';

  /** 内置风格预设名（见 sketchy.presets） */
  type PresetName =
    | 'default' | 'fine' | 'neat' | 'bold' | 'comic'
    | 'sketch' | 'wild' | 'ink' | 'brush' | 'blueprint';

  interface Options {
    /** 一次性套用某个风格预设，其余显式选项覆盖预设 */
    preset?: PresetName;

    /** 描边颜色，默认 '#333'。设为 'none' / 'transparent' 可关闭描边 */
    stroke?: string;
    /** 描边粗细，默认 2 */
    strokeWidth?: number;
    /** 描边冲程数（多次叠画的手绘感），默认 2。1 或配合 disableMultiStroke 即单冲程 */
    strokePasses?: number;
    /** 禁用多冲程叠画（只画一遍），默认 false */
    disableMultiStroke?: boolean;

    /** 填充颜色，默认 null（不填充）。可为任意 CSS 颜色或 'none'/'transparent' */
    fill?: string | null;
    /** 填充样式，默认 'hachure' */
    fillStyle?: FillStyle;
    /** 填充线粗细，默认取 strokeWidth / 2 */
    fillWeight?: number;
    /** 填充线角度（度），默认 -41 */
    hachureAngle?: number;
    /** 填充线间距，默认取 strokeWidth * 4 */
    hachureGap?: number;
    /**
     * 排线随形弯曲量：0=直线（默认，任意 fillStyle 均等同旧版）；
     * >0 时 hachure / cross-hatch / dashed 的每条排线按自身跨度弯成弧，
     * 同族同向嵌套 → 读作体积/明暗。约 1 自然，2 封顶。
     * fillStyle:'contour' 会在未显式设置时默认取 1。 ★v2.4
     */
    hachureCurve?: number;

    /** 粗糙度（0=精确，1=默认，越大越狂草），默认 1 */
    roughness?: number;
    /** 线条弯曲度（0=直线），默认 1 */
    bowing?: number;
    /** 端点/控制点最大随机偏移基准，默认 2 */
    maxRandomnessOffset?: number;
    /** 曲线松紧度（0=Catmull-Rom），默认 0 */
    curveTightness?: number;
    /** 曲线/椭圆采样步数，默认 9。越大越平滑 */
    curveStepCount?: number;
    /** 椭圆拟合度（越接近 1 越贴合理想椭圆），默认 0.95 */
    curveFitting?: number;
    /** 保持顶点精确（端点不抖动，便于图形拼接），默认 false */
    preserveVertices?: boolean;

    /* ---- v2.1 描边表现力 ---- */
    /** 描边虚线线型（同 CanvasRenderingContext2D.setLineDash），如 [8,6] */
    strokeLineDash?: number[];
    /** 描边虚线相位偏移，默认 0 */
    strokeLineDashOffset?: number;
    /**
     * 压感锥形笔触：0=等宽（默认，关闭）；(0,0.5] 两端渐细；0.5≈柳叶/书法笔锋。
     * 对 line/polyline/curve/path/开放 arc 生效，渲染为变宽填充带。
     * taper>0 时优先于 strokeLineDash。
     */
    taper?: number;
    /** 圆角半径：>0 时 rect/polygon 走手绘圆角路径，默认 0 */
    radius?: number;

    /* ---- v2.2 填充升级 ---- */
    /** dashed 填充 / hachure 的自定义虚线线型，如 [2,4] */
    fillLineDash?: number[];
    /** 填充虚线相位偏移，默认 0 */
    fillLineDashOffset?: number;

    /* ---- v2.3 收尾 ---- */
    /**
     * 自动种子自增：当实例设有默认 seed 且本次未显式传 seed 时，
     * 用「基准 seed + 递增计数」使同参数形状不再被“克隆”而各自不同，且整幅可复现。
     * 默认 true（仅在实例配置了默认 seed 时才起作用）。
     */
    autoSeed?: boolean;
    /** 随机种子，固定后可复现相同效果 */
    seed?: number;
  }

  interface ToSVGOptions {
    /** 背景色（会在最底层加一个填充矩形），默认无背景 */
    background?: string;
    /** 覆盖输出宽度，默认取创建时宽度 */
    width?: number;
    /** 覆盖输出高度，默认取创建时高度 */
    height?: number;
  }

  type Point = [number, number] | { x: number; y: number };

  class Sketchy {
    constructor(canvas: HTMLCanvasElement | CanvasRenderingContext2D | object, defaults?: Options);

    /** 更新默认配置 */
    setOptions(options: Options): void;

    /** 手绘直线（taper>0 时为变宽笔触） */
    line(x1: number, y1: number, x2: number, y2: number, options?: Options): void;

    /** 手绘矩形（radius>0 时为手绘圆角矩形） */
    rect(x: number, y: number, w: number, h: number, options?: Options): void;

    /** 手绘圆（diameter 为直径） */
    circle(cx: number, cy: number, diameter: number, options?: Options): void;

    /** 手绘椭圆 */
    ellipse(cx: number, cy: number, w: number, h: number, options?: Options): void;

    /**
     * 手绘椭圆弧 / 扇形。
     * @param x,y     圆心
     * @param w,h     外接矩形宽高（= 2rx, 2ry）
     * @param start   起始角（弧度）
     * @param end     终止角（弧度）
     * @param closed  是否连回圆心成扇形（可填充）；开放弧支持 taper
     */
    arc(x: number, y: number, w: number, h: number, start: number, end: number,
        closed?: boolean, options?: Options): void;

    /** 手绘多边形（自动闭合并填充；radius>0 时为手绘圆角多边形） */
    polygon(points: Point[], options?: Options): void;

    /** 手绘开放折线（逐边直线，不闭合、不填充；taper>0 时为变宽笔触） */
    polyline(points: Point[], options?: Options): void;

    /** Catmull-Rom 平滑曲线（taper>0 时为变宽笔触） */
    curve(points: Point[], options?: Options): void;

    /**
     * SVG Path 子集：逐段手绘，保留直线/曲线/尖角。
     * 支持 M/L/H/V/Q/C/S/T/A/Z（含相对命令，A 椭圆弧原生支持）。
     * 填充支持多子路径 + 孔洞（even-odd）。
     */
    path(d: string, options?: Options): void;

    /* 仅 sketchy.svg(...) 创建的实例带有以下成员 */

    /** 底层 SVG 录制上下文（一般无需直接使用） */
    svgCtx?: object;
    /** 导出当前累积图形为 SVG 字符串（仅 svg() 实例） */
    toSVG?(options?: ToSVGOptions): string;
    /** 清空已录制内容以复用同一实例（仅 svg() 实例） */
    clear?(): Sketchy;
  }

  /** 创建 Canvas 渲染器实例 */
  function canvas(el: HTMLCanvasElement | CanvasRenderingContext2D, defaults?: Options): Sketchy;

  /**
   * 创建「输出 SVG」的渲染器实例：绘制 API 与 canvas() 完全一致，
   * 最后调用实例的 toSVG() 取得矢量字符串。
   */
  function svg(width: number, height: number, defaults?: Options): Sketchy;

  /** 内置风格预设表 */
  const presets: Record<PresetName, Options>;

  /** 取某个预设的选项副本，可叠加覆盖项 */
  function preset(name: PresetName, overrides?: Options): Options;

  /** 版本号 */
  const version: string;
}

export = sketchy;
export as namespace sketchy;
