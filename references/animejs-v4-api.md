# anime.js v4 API 快速参考

## 导入

```javascript
// ES Module (CDN)
import { animate, stagger, createTimeline, createTimer } from 'https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm';

// 备用 CDN 路径
import { animate } from 'https://cdn.jsdelivr.net/npm/animejs@4.5.0/dist/bundles/anime.esm.min.js';
```

## 核心 API

### animate(targets, params)

最基本的动画函数。

```javascript
// 选择器字符串
animate('.box', { x: 300, duration: 1000 });

// DOM 元素
animate(element, { opacity: [0, 1], duration: 800 });

// 多个元素
animate([el1, el2, el3], { y: 100, rotate: 360 });

// NodeList
animate(document.querySelectorAll('.dot'), { scale: [0, 1] });
```

### 可动画的属性

| 类别 | 属性 | 示例 |
|------|------|------|
| CSS Transform | `x`, `y`, `translateX`, `translateY`, `rotate`, `scale`, `scaleX`, `scaleY`, `skew` | `{ x: 300, rotate: '1turn' }` |
| CSS 属性 | `opacity`, `backgroundColor`, `color`, `width`, `height`, `borderRadius` | `{ opacity: [0, 1], backgroundColor: '#ff0000' }` |
| SVG 属性 | `cx`, `cy`, `r`, `width`, `height`, `points`, `d` | `{ cx: 250 }` (可靠性见下文) |

### 参数对象

```javascript
animate(target, {
  // 属性值
  x: 300,                    // 目标值
  opacity: [0, 1],           // [起始, 结束]
  scale: [0.5, 1, 1.2, 1],   // 多关键帧

  // 时间控制
  duration: 1000,            // 毫秒
  delay: 200,                // 延迟
  endDelay: 100,             // 结束后延迟

  // 缓动
  ease: 'outElastic',        // 缓动函数名
  ease: 'inOut(3)',          // 带参数的缓动
  ease: (t) => t * t,        // 自定义函数

  // 循环
  loop: true,                // 无限循环
  loop: 3,                   // 循环 3 次
  alternate: true,           // 往返播放
  direction: 'reverse',      // 反向

  // 回调
  onBegin: (anim) => {},
  onUpdate: (anim) => {},    // 注意：不是 'update'
  onComplete: (anim) => {},

  // 其他
  autoplay: true,            // 自动播放（默认 true）
  transformOrigin: '50% 50%',
  composition: 'blend',      // 'blend' | 'add' | 'replace' | 'none'
});
```

### stagger(value, options)

交错动画工具函数。

```javascript
// 基本用法：每个元素延迟 80ms
animate('.dot', {
  scale: [0, 1],
  delay: stagger(80),
});

// 从中心扩散
animate('.dot', {
  scale: [0, 1],
  delay: stagger(80, { from: 'center' }),
});

// 网格布局
animate('.dot', {
  scale: [0, 1],
  delay: stagger(80, { grid: [5, 5], from: 'center' }),
});

// 起止值范围
animate('.dot', {
  scale: stagger([1.0, 1.5]),  // 每个元素的 scale 从 1.0 到 1.5 递增
});
```

### createTimeline()

时间线编排（复杂序列时使用）。

```javascript
const tl = createTimeline({
  defaults: { ease: 'outQuad', duration: 800 }
});

// .add(targets, params, position)
// position: 绝对时间(ms) 或相对标记
//   0       — 从开始
//   500     — 500ms 处
//   '<'     — 与上一个动画同时开始
//   '+=500' — 上一个动画结束后 500ms
//   '-=200' — 上一个动画结束前 200ms

tl.add('.box1', { x: 300 }, 0)
  .add('.box2', { y: 200 }, 400)
  .add('.box3', { rotate: 360 }, '<');  // 与 box2 同时
```

### createTimer()

无目标的定时器，用于触发回调。

```javascript
createTimer({
  duration: 2000,
  onUpdate: (timer) => {
    console.log(timer.progress);  // 0-100
  },
  onComplete: () => { console.log('done'); },
});
```

## 缓动函数速查

| 类别 | 函数名 |
|------|--------|
| 基本 | `linear` |
| Quad | `inQuad`, `outQuad`, `inOutQuad` |
| Cubic | `inCubic`, `outCubic`, `inOutCubic` |
| Quart | `inQuart`, `outQuart`, `inOutQuart` |
| Quint | `inQuint`, `outQuint`, `inOutQuint` |
| Expo | `inExpo`, `outExpo`, `inOutExpo` |
| Sine | `inSine`, `outSine`, `inOutSine` |
| Circ | `inCirc`, `outCirc`, `inOutCirc` |
| Back | `inBack`, `outBack`, `inOutBack` |
| Elastic | `inElastic`, `outElastic`, `inOutElastic` |
| Bounce | `inBounce`, `outBounce`, `inOutBounce` |
| 带参数 | `inOut(power)`, e.g. `inOut(3)` |
| Cubic Bezier | `cubicBezier(x1, y1, x2, y2)` |

## SVG 动画注意事项

### 可靠的方式

```javascript
// ✅ opacity — 直接可用
animate(svgElement, { opacity: [0, 1], duration: 800 });

// ✅ transform (scale/translate/rotate) — 需要 CSS 配合
// CSS: transform-box: fill-box; (必须!)
animate(svgElement, { scaleX: [0, 1], duration: 1000 });
```

### 不太可靠的方式

```javascript
// ⚠️ SVG 属性 (cx, cy, r) — 直接动画可能不工作
// 推荐用 requestAnimationFrame 替代
function animateCx(el, from, to, duration) {
  const start = performance.now();
  function step(now) {
    const progress = Math.min((now - start) / duration, 1);
    el.setAttribute('cx', String(from + (to - from) * progress));
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ⚠️ keyframes 中的 SVG 属性 — 不可靠
// 不要这样写：
// animate(el, { keyframes: [{ cx: 100 }, { cx: 200 }] })
```

## 常见陷阱

| 陷阱 | 症状 | 解决 |
|------|------|------|
| Timeline `.sync()` 3 参数 | 动画不执行，控制台报错 | 用 `.add(targets, params, position)` |
| `update` 回调 | 回调不触发 | 用 `onUpdate` |
| SVG transform 错位 | 元素飞到错误位置 | CSS 加 `transform-box: fill-box` |
| CDN 加载失败 | 动画不执行 | 双重 CDN 回退 + try-catch |
| Timeline 空对象延迟 | 报错中断 | 用 `await wait(ms)` |
| `headless: true` 录制黑屏 | 视频全黑 | 用 `headless: false` |
