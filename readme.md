# ✏️ sketchy.js

> 零依赖轻量手绘风格 Canvas 渲染库

**体积 < 10KB** · **零外部依赖** · **支持 UMD / CommonJS / ES Module**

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
| `polygon(points, opts)` | `[[x,y], ...]` | 手绘多边形 |
| `curve(points, opts)` | `[[x,y], ...]` | Catmull-Rom 平滑曲线 |
| `path(d, opts)` | SVG path 字符串 | 支持 M/L/H/V/Q/C/Z |

### 配置项 (Options)

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `stroke` | string | `'#333'` | 描边颜色，`'none'` 关闭 |
| `strokeWidth` | number | `2` | 描边粗细 |
| `fill` | string/null | `null` | 填充颜色 |
| `fillStyle` | string | `'hachure'` | 填充样式 |
| `fillWeight` | number | `1.2` | 填充线粗细 |
| `hachureAngle` | number | `-41` | 填充线角度（度） |
| `hachureGap` | number | `8` | 填充线间距 |
| `roughness` | number | `1.2` | 抖动幅度（0~3） |
| `bowing` | number | `1` | 线条弯曲度 |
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