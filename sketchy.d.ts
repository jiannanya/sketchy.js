/**
 * sketchy.js v1.2.0 - TypeScript Definitions
 */

declare namespace sketchy {

  type FillStyle = 'solid' | 'hachure' | 'cross-hatch' | 'zigzag' | 'dots';

  interface Options {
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
    /** 随机种子，固定后可复现相同效果 */
    seed?: number;
  }

  type Point = [number, number] | { x: number; y: number };

  class Sketchy {
    constructor(canvas: HTMLCanvasElement | CanvasRenderingContext2D, defaults?: Options);

    /** 更新默认配置 */
    setOptions(options: Options): void;

    /** 手绘直线 */
    line(x1: number, y1: number, x2: number, y2: number, options?: Options): void;

    /** 手绘矩形 */
    rect(x: number, y: number, w: number, h: number, options?: Options): void;

    /** 手绘圆（diameter 为直径） */
    circle(cx: number, cy: number, diameter: number, options?: Options): void;

    /** 手绘椭圆 */
    ellipse(cx: number, cy: number, w: number, h: number, options?: Options): void;

    /** 手绘多边形（自动闭合并填充） */
    polygon(points: Point[], options?: Options): void;

    /** 手绘开放折线（逐边直线，不闭合、不填充） */
    polyline(points: Point[], options?: Options): void;

    /** Catmull-Rom 平滑曲线 */
    curve(points: Point[], options?: Options): void;

    /** SVG Path 子集（支持 M/L/H/V/Q/C/S/T/Z，A 命令暂不支持） */
    path(d: string, options?: Options): void;
  }

  /** 创建渲染器实例 */
  function canvas(el: HTMLCanvasElement | CanvasRenderingContext2D, defaults?: Options): Sketchy;
}

export = sketchy;
export as namespace sketchy;
