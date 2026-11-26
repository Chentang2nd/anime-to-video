---
name: anime-to-video
description: |
  使用 anime.js 创建 Web 动画并录制为竖屏短视频（MP4），适合发布到抖音/TikTok/视频号等平台。
  当用户要求"生成动画视频"、"制作介绍视频"、"动画转视频"、"用 anime.js 做视频"、
  "创建教学动画视频"、"web animation to video"、"把动画转成视频"、"生成竖屏视频"时触发此技能。
  也适用于任何需要将概念、原理、流程可视化为动画视频的场景，如：原理解释、产品介绍、
  教学演示、技术科普、数据可视化动画等。即使用户没有明确提到 anime.js，只要意图是
  "把某个概念做成动画视频"，就应该使用此技能。
---

# Anime to Video — Web 动画转短视频

## 概述

将任何概念/原理转化为 anime.js 驱动的 Web 动画页面，然后自动录制为 1080×1920 竖屏 MP4 视频，可直接上传抖音/TikTok 等平台。

## 工作流程（4 步，另有可选配音工作流）

### 第 1 步：环境准备

首次使用时，运行 setup 脚本安装依赖：

```bash
node <skill-path>/scripts/setup-env.js
```

这会自动：
- 安装 `playwright` npm 包
- 检测系统 Chrome/Edge 浏览器
- 下载完整版 ffmpeg（用于 MP4 转换）

**依赖要求**：Node.js 18+、系统已安装 Chrome 或 Edge 浏览器。

### 第 2 步：创建动画 HTML

基于 `templates/vertical-template.html` 模板，创建动画页面。关键要点：

1. **复制模板**到用户工作目录
2. **修改 SVG 内容**：根据要展示的概念，设计 SVG 图形结构
3. **修改动画逻辑**：在 `<script>` 标签中编写 anime.js 动画代码
4. **设置自动播放**：页面加载后 2 秒自动开始动画（录制脚本依赖此行为）

详细 API 参考见 `references/animejs-v4-api.md`。

### 第 3 步：录制视频

```bash
node <skill-path>/scripts/record-video.js --html <html-path> --output <output-dir> --duration <seconds> [--width 1080] [--height 1920]
```

参数说明：
- `--html`：HTML 文件路径（必填）
- `--output`：输出目录（默认：`./videos`）
- `--duration`：录制时长秒数（默认：30）
- `--width`：视频宽度（默认：1080）
- `--height`：视频高度（默认：1920）

输出：`<output-dir>/cmos-animation.webm`（WebM 格式）

### 第 4 步：转换为 MP4

```bash
node <skill-path>/scripts/convert-video.js --input <webm-path> --output <mp4-path> [--width 1080] [--height 1920] [--fps 30]
```

输出：MP4 格式（H.264 编码，yuv420p，抖音/短视频平台兼容）

## 配音工作流（TTS 驱动节奏，可选）

给动画配 TTS 解说时，正确的顺序是**先出音频、拿到每段真实时长，再把时长喂回动画**，而不是先做好动画再硬凑配音——那样画面和解说很难对上。整体顺序：

```
写解说文案分段(narration.json) → 批量生成配音+拿时长(tts-narrate.js)
  → 时长注入动画(inject-timings.js) → 按第 3/4 步录制+转码 → 合并配音(merge-audio.js)
```

TTS 用 GPT-SoVITS。**部署、启动 `api_v2.py`、SSH 隧道、`/tts` 接口参数这些都在 GPT-SoVITS skill 里，这里不重复**——批量生成前确认 `api_v2.py` 已启动且本地能访问 `http://127.0.0.1:9880`（用 GPT-SoVITS skill 的"启动 HTTP API 服务"一节）。

### 步骤 A：写解说文案，按动画阶段分段

在动画同目录建 `narration.json`，每个 segment 对应动画里一次 `wait()`：

```json
{
  "apiUrl": "http://127.0.0.1:9880/tts",
  "refAudioPath": "/root/autodl-tmp/GPT-SoVITS/my_voice.wav",
  "promptText": "参考音频里实际说的话",
  "promptLang": "zh",
  "textLang": "zh",
  "segments": [
    { "id": "seg1", "text": "解说文案第一段", "pauseAfterMs": 500 },
    { "id": "seg2", "text": "解说文案第二段", "pauseAfterMs": 0 }
  ]
}
```

`pauseAfterMs`：这段配音说完后，画面要额外停留多久再进入下一阶段（比如留给观众消化的空白），会被加进 `waitMs` 一并算作该阶段的等待时长。

### 步骤 B：批量生成配音 + 拿真实时长

```bash
node <skill-path>/scripts/tts-narrate.js --config narration.json --output-dir ./narration
```

输出：
- `./narration/audio/<id>.wav` — 每段配音
- `./narration/timings.json` — `[{ id, text, file, durationMs, pauseAfterMs, waitMs }]`，`waitMs = durationMs + pauseAfterMs`

### 步骤 C：把时长注入动画 HTML

动画 HTML 里需要有 `<script id="narration-timings" type="application/json">{}</script>` 占位块（模板已内置），并且动画代码用 `T('segId', fallbackMs)` 代替硬编码的 `wait(ms)`（模板里已按此约定写好示例）。

```bash
node <skill-path>/scripts/inject-timings.js --timings ./narration/timings.json --html ./demo.html
```

`T()` 没匹配到时用 `fallbackMs`，所以配音之前也能直接打开页面预览动画节奏。

### 第 3 步录制时：--duration 按总时长算

配了音之后，录制时长要覆盖全部解说 + 收尾停留，取 `timings.json` 里所有 `waitMs` 之和，再加上片尾停留时间，向上取整。

### 步骤 E：合并配音到成片（第 4 步转码之后）

```bash
node <skill-path>/scripts/merge-audio.js --timings ./narration/timings.json --narration-dir ./narration --video <mp4-path> --output <final-mp4-path>
```

这一步会先把各段配音按 `pauseAfterMs` 补静音拼成一条完整解说轨，再与视频合并；画面用 `-c:v copy` 直接复制不重新压制，只有音频会编码成 AAC，速度快。

## anime.js v4 关键规则

### ✅ 正确用法

```javascript
import { animate, stagger } from 'https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm';

// 独立 animate() 调用，用 async/await 串联
async function runAnimation() {
  await animate(element, { opacity: [0, 1], duration: 800 });
  await wait(500);
  await animate(element, { x: 300, duration: 1000 });
}

// stagger 交错动画
animate('.dot', { scale: [0, 1], delay: stagger(80) });
```

### ❌ 常见错误（会导致静默失败）

| 错误 | 原因 | 正确做法 |
|------|------|---------|
| `tl.sync(target, params, pos)` | `.sync()` 只接受 2 参数 | 用 `.add(target, params, pos)` 或独立 `animate()` |
| `update: function(anim)` | v4 回调名是 `onUpdate` | 用 `onUpdate` 或 `requestAnimationFrame` |
| `keyframes: [{ cx: 170 }]` | SVG `cx` 在 keyframes 中不可靠 | 用 `requestAnimationFrame` 手动驱动 `setAttribute` |
| `.sync({}, 1500)` 做延迟 | 空对象不是合法 target | 用 `await wait(1500)` |
| 无 `transform-box: fill-box` | SVG transform 错位 | CSS 中加 `transform-box: fill-box` |

### SVG 动画策略

anime.js v4 对 SVG 元素的支持有限，推荐分层策略：

| 动画类型 | 推荐方式 |
|---------|---------|
| opacity / 颜色变化 | `animate(el, { opacity: [0, 1] })` ✅ 直接可用 |
| transform (scale/translate/rotate) | `animate(el, { scaleX: [0, 1] })` ✅ 需加 `transform-box: fill-box` |
| SVG 属性 (cx/cy/r/d) | `requestAnimationFrame` 手动驱动 ✅ 最可靠 |
| 数值文本更新 (如电压值) | `requestAnimationFrame` + `textContent` ✅ 最可靠 |

### 通用动画模板

```javascript
// 等待函数
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

// 数值动画（requestAnimationFrame 驱动）
function animateValue(from, to, duration, callback) {
  return new Promise(resolve => {
    const start = performance.now();
    function step(now) {
      const progress = Math.min((now - start) / duration, 1);
      callback(from + (to - from) * progress);
      if (progress < 1) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
}

// 主流程
async function runDemo() {
  setPhase('阶段 1：标题', '#888');
  updateStatus(0, '初始');
  await wait(2000);

  setPhase('阶段 2：变化开始', '#ffcc00');
  animate(element, { opacity: [0, 1], duration: 800 });
  await animateValue(0, 100, 2000, (v) => { label.textContent = v.toFixed(1); });
  await wait(1000);
}
```

## HTML 页面结构要求

录制的 HTML 页面必须满足以下条件：

1. **anime.js CDN 加载**：使用带回退的双重 CDN
   ```javascript
   try {
     const mod = await import('https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm');
   } catch (e) {
     const mod = await import('https://cdn.jsdelivr.net/npm/animejs@4.5.0/dist/bundles/anime.esm.min.js');
   }
   ```

2. **自动播放**：页面加载后 2 秒自动开始动画（不需要用户点击按钮）
   ```javascript
   setTimeout(() => { runDemo(); }, 2000);
   ```

3. **固定尺寸**：body 设置为 1080×1920，`overflow: hidden`

4. **调试信息**：包含 `#debug-info` 元素显示加载状态，录制脚本会等待它显示 "Ready"

5. **SVG transform 支持**：所有需要 transform 动画的 SVG 元素加 CSS：
   ```css
   transform-box: fill-box;
   ```

## 视频平台规格参考

详见 `references/platform-specs.md`，常用规格：

| 平台 | 分辨率 | 帧率 | 格式 | 时长 |
|------|--------|------|------|------|
| 抖音/TikTok | 1080×1920 | 30fps | MP4 H.264 | 15-60s |
| 视频号 | 1080×1920 | 30fps | MP4 H.264 | 15-60s |
| B站竖屏 | 1080×1920 | 30fps | MP4 H.264 | 15-180s |

## 完整示例

参见用户工作目录下的 `cmos-vertical.html`（CMOS 晶体管动画），包含：
- SVG 晶体管截面图
- 5 阶段动画流程（截止→加压→耗尽→沟道→电流）
- 实时状态面板
- 电子粒子流动效果

## 故障排查

| 问题 | 解决方案 |
|------|---------|
| anime.js 加载失败 | 检查网络，尝试备用 CDN 路径 |
| Playwright 无法启动 | 确认系统有 Chrome/Edge，使用 `channel: 'chrome'` |
| ffmpeg 转换失败 | 不要用 Playwright 自带的精简 ffmpeg，需下载完整版 |
| 录制的视频黑屏 | 确认 `headless: false`，确保动画自动播放 |
| SVG transform 错位 | 添加 `transform-box: fill-box` CSS |
| 动画不执行 | 检查 Console 错误，确认 API 用法正确（见上表） |
| `tts-narrate.js` 连不上接口 | 确认 GPT-SoVITS `api_v2.py` 已启动，且 SSH 隧道已映射 `127.0.0.1:9880`（见 GPT-SoVITS skill） |
| `inject-timings.js` 报找不到占位块 | HTML 里缺 `<script id="narration-timings" type="application/json">{}</script>`，参考模板补上 |
| `merge-audio.js` 报音频格式不一致 | 批量生成中途切换过 GPT-SoVITS 模型/采样率，需保证同一批 `narration.json` 用同一套参数生成 |
