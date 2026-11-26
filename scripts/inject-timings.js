/**
 * inject-timings.js — 把 timings.json 中每段的 waitMs 写入动画 HTML 的
 * <script id="narration-timings" type="application/json"> 占位块，
 * 让画面节奏（wait() 时长）跟 TTS 配音对齐。
 *
 * 用法:
 *   node inject-timings.js --timings ./narration/timings.json --html ./demo.html
 *
 * 动画 HTML 需要预先包含（模板 templates/vertical-template.html 已内置）:
 *   <script id="narration-timings" type="application/json">{}</script>
 * 并在动画代码里用 T('segId', fallbackMs) 代替硬编码的 wait(ms)。
 */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--') && args[i + 1]) {
    opts[args[i].slice(2)] = args[i + 1];
    i++;
  }
}

const timingsPath = opts.timings ? path.resolve(opts.timings) : null;
const htmlPath = opts.html ? path.resolve(opts.html) : null;

if (!timingsPath || !htmlPath) {
  console.error('Error: --timings <timings.json> 和 --html <path> 都是必填参数');
  process.exit(1);
}
if (!fs.existsSync(timingsPath)) {
  console.error(`Error: 找不到 timings 文件: ${timingsPath}`);
  process.exit(1);
}
if (!fs.existsSync(htmlPath)) {
  console.error(`Error: 找不到 HTML 文件: ${htmlPath}`);
  process.exit(1);
}

const timings = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
if (!Array.isArray(timings) || timings.length === 0) {
  console.error('Error: timings.json 为空或格式不对');
  process.exit(1);
}

const map = {};
for (const seg of timings) map[seg.id] = seg.waitMs;

let html = fs.readFileSync(htmlPath, 'utf8');
const placeholderRe = /(<script id="narration-timings" type="application\/json">)([\s\S]*?)(<\/script>)/;

if (!placeholderRe.test(html)) {
  console.error('Error: HTML 中找不到 <script id="narration-timings" type="application/json"> 占位块。');
  console.error('请参考 templates/vertical-template.html，在页面里加上这个占位块和 T() 辅助函数。');
  process.exit(1);
}

html = html.replace(placeholderRe, (_m, open, _old, close) => `${open}${JSON.stringify(map)}${close}`);
fs.writeFileSync(htmlPath, html);

console.log(`[inject] ✓ 已把 ${Object.keys(map).length} 段时长写入 ${htmlPath}`);
console.log(`[inject]   ${JSON.stringify(map)}`);
