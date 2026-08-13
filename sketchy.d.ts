/**
 * sketchy.js v1.0.0 - TypeScript Definitions
 */

declare namespace sketchy {

  interface Options {
    /** 描边颜色，默认 '#333'。设为 'none' 可关闭描边 */
    stroke?: string;
    /** 描边粗细，默认 2 */
    strokeWidth?: number;
    /** 填充颜色，默认 null（不填充） */
    fill?: string | null;
    /** 填充样式：'solid' | 'hachure' | 'cross-hatch' | 'zigzag' | 'dots' */
    fillStyle?: 'solid' | 'hachure' | 'cross-hatch' | 'zigzag' | 'dots';
    /** 填充线粗细，默认 1.2 */
    fillWeight?: number;
    /** 填充线角度（度），默认 -41 */
    hachureAngle?: number;
    /** 填充线间距，默认 8 */
    hachureGap?: number;
    /** 抖动幅度（0=精确，3=狂草），默认 1.2 */
    roughness?: number;
    /** 线条弯曲度，默认 1 */
    bowing?: number;
    /** 随机种子，固定后可复现相同效果 */
    seed?: number;
  }

  type Point = [number, number] | { x: number; y: number };

  class Sketchy {
    constructor(canvas: HTMLCanvasElement | CanvasRenderingContext2D, defaults?: Options);

    /** 手绘直线 */
    line(x1: number, y1: number, x2: number, y2: number, options?: Options): void;

    /** 手绘矩形 */
    rect(x: number, y: number, w: number, h: number, options?: Options): void;

    /** 手绘圆（diameter 为直径） */
    circle(cx: number, cy: number, diameter: number, options?: Options): void;

    /** 手绘椭圆 */
    ellipse(cx: number, cy: number, w: number, h: number, options?: Options): void;

    /** 手绘多边形 */
    polygon(points: Point[], options?: Options): void;

    /** Catmull-Rom 平滑曲线 */
    curve(points: Point[], options?: Options): void;

    /** SVG Path 子集（支持 M/L/H/V/Q/C/Z） */
    path(d: string, options?: Options): void;
  }

  /** 创建渲染器实例 */
  function canvas(el: HTMLCanvasElement, defaults?: Options): Sketchy;
}

export = sketchy;
export as namespace sketchy;