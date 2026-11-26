/**
 * record-video.js — 使用 Playwright 录制 Web 动画为 WebM 视频
 *
 * 用法:
 *   node record-video.js --html <path> [options]
 *
 * 参数:
 *   --html <path>       HTML 文件路径（必填）
 *   --output <dir>      输出目录（默认: ./videos）
 *   --duration <sec>    录制时长秒数（默认: 30）
 *   --width <px>        视频宽度（默认: 1080）
 *   --height <px>       视频高度（默认: 1920）
 *   --browser <channel> 浏览器通道: chrome / msedge（默认: 自动检测）
 *   --filename <name>   输出文件名（默认: animation.webm）
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

// ==================== 参数解析 ====================
const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--') && args[i + 1]) {
    opts[args[i].slice(2)] = args[i + 1];
    i++;
  }
}

const htmlPath = opts.html ? path.resolve(opts.html) : null;
const outputDir = opts.output ? path.resolve(opts.output) : path.join(process.cwd(), 'videos');
const duration = parseInt(opts.duration || '30', 10);
const width = parseInt(opts.width || '1080', 10);
const height = parseInt(opts.height || '1920', 10);
const filename = opts.filename || 'animation.webm';
const browserChannel = opts.browser || null;

if (!htmlPath) {
  console.error('Error: --html parameter is required');
  console.error('Usage: node record-video.js --html <path> [--output <dir>] [--duration <sec>] [--width <px>] [--height <px>]');
  process.exit(1);
}

if (!fs.existsSync(htmlPath)) {
  console.error(`Error: HTML file not found: ${htmlPath}`);
  process.exit(1);
}

// ==================== 加载配置 ====================
function loadConfig() {
  const configPaths = [
    path.join(process.cwd(), '.anime-to-video-config.json'),
    path.join(path.dirname(htmlPath), '.anime-to-video-config.json'),
  ];
  for (const p of configPaths) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  }
  return {};
}

function detectBrowser() {
  if (browserChannel) return browserChannel;
  const config = loadConfig();
  if (config.browser) return config.browser;
  // 自动检测
  const candidates = [
    { path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', channel: 'chrome' },
    { path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', channel: 'msedge' },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.path)) return c.channel;
  }
  return 'chrome'; // 默认
}

// ==================== 主流程 ====================
async function main() {
  const fileUrl = `file:///${htmlPath.replace(/\\/g, '/')}`;
  const channel = detectBrowser();

  console.log(`[record] HTML: ${htmlPath}`);
  console.log(`[record] Output: ${outputDir}`);
  console.log(`[record] Viewport: ${width}x${height}`);
  console.log(`[record] Duration: ${duration}s`);
  console.log(`[record] Browser: ${channel}`);

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log('[record] Launching browser...');
  const browser = await chromium.launch({
    channel: channel,
    headless: false,
  });

  const context = await browser.newContext({
    viewport: { width, height },
    recordVideo: {
      dir: outputDir,
      size: { width, height },
    },
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();

  // 捕获控制台日志
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.error(`[browser-console] ${msg.text()}`);
    }
  });

  console.log('[record] Navigating to HTML page...');
  await page.goto(fileUrl, { waitUntil: 'networkidle', timeout: 30000 });

  // 等待 anime.js 加载完成（检测 #debug-info 元素）
  console.log('[record] Waiting for page to be ready...');
  try {
    await page.waitForFunction(() => {
      const el = document.getElementById('debug-info');
      return el && (el.textContent.includes('Ready') || el.textContent.includes('ready') || el.textContent.includes('✓'));
    }, { timeout: 30000 });
    console.log('[record] Page ready. Animation should auto-start...');
  } catch (e) {
    console.log('[record] No debug-info element found, waiting 3s for page to stabilize...');
    await page.waitForTimeout(3000);
  }

  // 录制指定时长
  console.log(`[record] Recording for ${duration} seconds...`);
  await page.waitForTimeout(duration * 1000);

  console.log('[record] Closing browser and saving video...');
  await context.close();
  await browser.close();

  // 查找并重命名生成的视频文件
  const files = fs.readdirSync(outputDir).filter(f => f.endsWith('.webm'));
  if (files.length > 0) {
    const latest = files.sort().pop();
    const oldPath = path.join(outputDir, latest);
    const newPath = path.join(outputDir, filename);
    if (fs.existsSync(newPath) && oldPath !== newPath) fs.unlinkSync(newPath);
    if (oldPath !== newPath) {
      fs.renameSync(oldPath, newPath);
    }
    console.log(`[record] ✓ Video saved: ${newPath}`);
    console.log(`[record] File size: ${(fs.statSync(newPath).size / 1048576).toFixed(2)} MB`);
  } else {
    console.error('[record] WARNING: No video file found!');
    process.exit(1);
  }
}

main().catch(err => {
  console.error('[record] FATAL:', err);
  process.exit(1);
});
