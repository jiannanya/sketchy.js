# ✏️ sketchy.js

> 零依赖轻量手绘风格 Canvas 渲染库

**gzip 后 < 8KB** · **零外部依赖** · **支持 UMD / CommonJS / ES Module**

> v1.2 核心算法对照 [rough.js](https://github.com/rough-stuff/rough) 重写：三次贝塞尔画线、
> `roughnessGain` 长线衰减、椭圆过冲双描边，手绘质感大幅提升。

---

## 快速开始

### 方式一：`<script>` 引入

```html
<script src="sketchy.js"></script>
<script>
  const rc = sketchy.canvas(document.getElementById('myCanvas'));
  rc.circle(100, 100, 80, { fill: '#f39c12', fillStyle: 'hachure' });
</script>

```

### 方式二：npm 安装

```bash
npm install sketchy-js   # 发布后

```

```javascript
const sketchy = require('sketchy-js');
// 或
import sketchy from 'sketchy-js';

```

---

## API 参考

### 创建实例

```javascript
const rc = sketchy.canvas(canvasElement, defaultOptions?);

```

### 绘图方法

| 方法 | 参数 | 说明 |
|------|------|------|
| `line(x1, y1, x2, y2, opts)` | 两点坐标 | 手绘直线 |
| `rect(x, y, w, h, opts)` | 左上角 + 宽高 | 手绘矩形 |
| `circle(cx, cy, d, opts)` | 圆心 + 直径 | 手绘圆 |
| `ellipse(cx, cy, w, h, opts)` | 圆心 + 宽高 | 手绘椭圆 |
| `polygon(points, opts)` | `[[x,y], ...]` | 手绘多边形（自动闭合+填充） |
| `polyline(points, opts)` | `[[x,y], ...]` | 开放折线（逐边直线，不闭合） |
| `curve(points, opts)` | `[[x,y], ...]` | Catmull-Rom 平滑曲线 |
| `path(d, opts)` | SVG path 字符串 | 支持 M/L/H/V/Q/C/S/T/Z（A 暂不支持） |
| `setOptions(opts)` | Options | 更新默认配置 |

### 配置项 (Options)

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `stroke` | string | `'#333'` | 描边颜色，`'none'` 关闭 |
| `strokeWidth` | number | `2` | 描边粗细 |
| `strokePasses` | number | `2` | 描边冲程数（叠画次数） |
| `disableMultiStroke` | boolean | `false` | 只画单冲程 |
| `fill` | string/null | `null` | 填充颜色 |
| `fillStyle` | string | `'hachure'` | 填充样式 |
| `fillWeight` | number | `strokeWidth/2` | 填充线粗细 |
| `hachureAngle` | number | `-41` | 填充线角度（度） |
| `hachureGap` | number | `strokeWidth*4` | 填充线间距 |
| `roughness` | number | `1` | 粗糙度（0=精确，越大越狂草） |
| `bowing` | number | `1` | 线条弯曲度（0=直线） |
| `maxRandomnessOffset` | number | `2` | 端点/控制点最大偏移基准 |
| `curveTightness` | number | `0` | 曲线松紧度 |
| `curveStepCount` | number | `9` | 曲线/椭圆采样步数 |
| `curveFitting` | number | `0.95` | 椭圆拟合度 |
| `preserveVertices` | boolean | `false` | 顶点精确（不抖动，便于拼接） |
| `seed` | number | 随机 | 固定种子可复现效果 |

### 填充样式

| 值 | 效果 |
|----|------|
| `solid` | 纯色填充 |
| `hachure` | 斜线填充 |
| `cross-hatch` | 交叉线填充 |
| `zigzag` | 锯齿线填充 |
| `dots` | 圆点填充 |

---

## 许可证

MIT License