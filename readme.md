# ✏️ sketchy.js

> 零依赖轻量手绘风格 **Canvas / SVG** 渲染库 — 内核扎实，在描边与填充上更进一步。

**gzip 后 ~9KB** · **零外部依赖** · **UMD / CommonJS / ES Module** · **v2.4.0**

> v2 内核精心重写：`path()` 逐段手绘（保留尖角、直线仍直、曲线仍曲）、
> 原生 SVG `A` 椭圆弧、`arc()` 扇形、多轮廓 + 孔洞（even-odd）填充。
> 在此之上还提供了进阶能力：**压感锥形笔触**、**随形排线**、**放射填充**、
> **SVG 导出**、**风格预设** 与 **autoSeed**。

---

## 亮点速览

| 能力 | 说明 |
|------|------|
| 逐段手绘 path | 直线/曲线/尖角保真，不再被整体抹圆 |
| `arc()` 椭圆弧/扇形 | 开放弧 + 闭合可填充扇形 |
| SVG `A/a` 椭圆弧命令 | path 字符串原生支持 |
| 多轮廓 + 孔洞填充 | even-odd，自交/带洞路径不错乱 |
| 描边虚线 `strokeLineDash` | 手绘感虚线描边 |
| 圆角 `radius` | rect / polygon 手绘弧角 |
| **压感锥形笔触 `taper`** | 变宽描边，毛笔/钢笔提按 |
| **随形排线 `contour` / `hachureCurve`** | 排线顺形状弯曲，鼓出体积明暗 |
| **放射填充 `sunburst`** | 从形心发散的排线 |
| **SVG 导出 `sketchy.svg()`** | 同一套 API 输出矢量字符串 |
| **风格预设 `preset`** | 10 种一键风格 |
| **autoSeed** | 同参数形状各异、整幅仍可复现 |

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
const sketchy = require('sketchy-js');   // CommonJS
import sketchy from 'sketchy-js';        // ES Module
```

---

## API 参考

### 创建实例

```javascript
// 渲染到 Canvas
const rc = sketchy.canvas(canvasElement, defaultOptions?);

// 输出 SVG：绘图 API 与 canvas() 完全一致，最后取字符串
const rs = sketchy.svg(width, height, defaultOptions?);
rs.rect(20, 20, 100, 60, { fill: '#e74c3c', fillStyle: 'hachure' });
const svgString = rs.toSVG({ background: '#fff' });
```

### 绘图方法

| 方法 | 参数 | 说明 |
|------|------|------|
| `line(x1, y1, x2, y2, opts)` | 两点坐标 | 手绘直线（`taper>0` 为变宽笔触） |
| `rect(x, y, w, h, opts)` | 左上角 + 宽高 | 手绘矩形（`radius>0` 为手绘圆角矩形） |
| `circle(cx, cy, d, opts)` | 圆心 + 直径 | 手绘圆 |
| `ellipse(cx, cy, w, h, opts)` | 圆心 + 宽高 | 手绘椭圆 |
| `arc(x, y, w, h, start, end, closed, opts)` | 圆心 + 外接宽高 + 起止角(弧度) | 椭圆弧；`closed=true` 连回圆心成可填充扇形 |
| `polygon(points, opts)` | `[[x,y], ...]` | 手绘多边形（自动闭合 + 填充；`radius>0` 圆角） |
| `polyline(points, opts)` | `[[x,y], ...]` | 开放折线（逐边直线，不闭合、不填充） |
| `curve(points, opts)` | `[[x,y], ...]` | Catmull-Rom 平滑曲线 |
| `path(d, opts)` | SVG path 字符串 | **支持 M/L/H/V/Q/C/S/T/A/Z（含相对命令，A 椭圆弧原生支持）**；填充支持多子路径 + 孔洞 |
| `setOptions(opts)` | Options | 更新默认配置 |
| `toSVG(opts)` | ToSVGOptions | 导出 SVG 字符串（仅 `sketchy.svg()` 实例） |
| `clear()` | — | 清空已录制内容以复用实例（仅 `sketchy.svg()` 实例） |

### 配置项 (Options)

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `preset` | string | — | 一键套用风格预设，其余显式选项覆盖预设 |
| `stroke` | string | `'#333'` | 描边颜色，`'none'` 关闭 |
| `strokeWidth` | number | `2` | 描边粗细 |
| `strokePasses` | number | `2` | 描边冲程数（叠画次数） |
| `disableMultiStroke` | boolean | `false` | 只画单冲程 |
| `fill` | string/null | `null` | 填充颜色 |
| `fillStyle` | string | `'hachure'` | 填充样式（见下表） |
| `fillWeight` | number | `strokeWidth/2` | 填充线粗细 |
| `hachureAngle` | number | `-41` | 填充线角度（度） |
| `hachureGap` | number | `strokeWidth*4` | 填充线间距 |
| `hachureCurve` | number | `0` | **随形弯曲量**：0=直线；~1 自然，2 封顶 ★v2.4 |
| `roughness` | number | `1` | 粗糙度（0=精确，越大越狂草） |
| `bowing` | number | `1` | 线条弯曲度（0=直线） |
| `maxRandomnessOffset` | number | `2` | 端点/控制点最大偏移基准 |
| `curveTightness` | number | `0` | 曲线松紧度 |
| `curveStepCount` | number | `9` | 曲线/椭圆采样步数 |
| `curveFitting` | number | `0.95` | 椭圆拟合度 |
| `preserveVertices` | boolean | `false` | 顶点精确（不抖动，便于拼接） |
| `strokeLineDash` | number[] | — | 描边虚线线型，如 `[8,6]` ★v2.1 |
| `strokeLineDashOffset` | number | `0` | 描边虚线相位偏移 ★v2.1 |
| `taper` | number | `0` | 压感锥形笔触，`(0,0.5]` 两端渐细，0.5≈柳叶笔锋 ★v2.1 |
| `radius` | number | `0` | 圆角半径（rect/polygon） ★v2.1 |
| `fillLineDash` | number[] | — | `dashed` 填充 / 排线的虚线线型 ★v2.2 |
| `fillLineDashOffset` | number | `0` | 填充虚线相位偏移 ★v2.2 |
| `autoSeed` | boolean | `true`* | 同参数形状各异且整幅可复现（*仅实例配置了默认 `seed` 时生效） ★v2.3 |
| `seed` | number | 随机 | 固定种子可复现效果 |

### 填充样式 (fillStyle)

| 值 | 效果 | |
|----|------|:---:|
| `solid` | 纯色填充（支持多轮廓 even-odd 孔洞） | |
| `hachure` | 单向斜排线（默认） | |
| `cross-hatch` | 交叉排线 | |
| `zigzag` | 每条排线自身抖成小锯齿 | |
| `dots` | 点阵 | |
| `dashed` | 虚线排线（配合 `fillLineDash`） | ★v2.2 |
| `zigzag-line` | 相邻排线首尾相连的连续来回锯齿 | ★v2.2 |
| `sunburst` | 从形心向轮廓发散的放射线 | ★v2.2 |
| `contour` | **随形排线**：排线弯成嵌套弧，鼓出体积/明暗 | ★v2.4 |

---

## 随形排线 `contour` / `hachureCurve` ★v2.4

普通排线是一组平行直线；**随形排线**让每条排线按自身在形状内的跨度弯成弧 ——
中间跨度长弯得多、靠边跨度短几乎平，一族同向弧线嵌套起来就读作「鼓起来」的
体积明暗（球体、叶片、心形立刻有了立体感）。

两种用法：

```javascript
// 1) 直接用 contour 填充样式（未显式给 hachureCurve 时默认弯曲量为 1）
rc.circle(120, 90, 130, {
  fill: '#f39c12', fillStyle: 'contour',
  hachureCurve: 1.4, hachureAngle: 20      // 调弯曲量 + 排线角度做出光照方向
});

// 2) 把弯曲叠加到已有的 hachure / cross-hatch / dashed 上
rc.rect(30, 30, 180, 120, {
  fill: '#27ae60', fillStyle: 'hachure', hachureCurve: 1
});
```

`hachureCurve` 默认 `0` —— 任何 `fillStyle` 在不设它时都与旧版直线排线**逐像素一致**，
完全向后兼容。

---

## 风格预设 `preset` ★v2.3

一行套用整套观感，其余显式选项仍可覆盖：

```javascript
const rc = sketchy.canvas(cvs, { preset: 'comic', seed: 20 });
// 或取一份可再改的选项副本：
const opts = sketchy.preset('ink', { strokeWidth: 8 });
```

| 预设 | 风格 |
|------|------|
| `default` | 库默认 |
| `fine` | 精细技术草图：细线、低粗糙、单冲程 |
| `neat` | 干净利落：低粗糙、几乎不弯 |
| `bold` | 粗重：粗线 + 交叉排线 |
| `comic` | 漫画：明显手抖、双冲程、排线填充 |
| `sketch` | 潦草速写：多冲程、大随机 |
| `wild` | 狂野：极大抖动 |
| `ink` | 毛笔/书法：柳叶锥形笔锋（`taper`） |
| `brush` | 钢笔：两端渐细的顺滑笔触 |
| `blueprint` | 蓝图：蓝线 + 排线 |

`sketchy.presets` 暴露完整预设表，`sketchy.preset(name, overrides?)` 返回叠加后的选项副本。

---

## SVG 导出 ★v2.3

`sketchy.svg(w, h)` 返回的实例绘图 API 与 `canvas()` 完全相同，最后 `toSVG()` 取矢量字符串：

```javascript
const rs = sketchy.svg(240, 180, { seed: 9 });
rs.circle(120, 90, 120, { fill: '#f39c12', fillStyle: 'sunburst' });
rs.line(16, 166, 224, 166, { strokeLineDash: [9, 6] });
const svg = rs.toSVG({ background: '#fff' });   // 可选 background / width / height
document.body.insertAdjacentHTML('beforeend', svg);
```

导出保留 even-odd 孔洞、虚线（`stroke-dasharray`）等信息，可直接嵌入页面或存成 `.svg` 文件。

---

## autoSeed ★v2.3

给实例配置默认 `seed` 后，`autoSeed`（默认开）会在每次绘制时自增内部计数，
使**同参数的多个形状不再被“克隆”成一模一样**，同时整幅画面仍可完全复现。
需要严格克隆时传 `autoSeed: false`。

---

## TypeScript

随包提供 `sketchy.d.ts`，含完整的 `Options` / `FillStyle` / `PresetName` 类型与方法签名。

---

## 许可证

MIT License
