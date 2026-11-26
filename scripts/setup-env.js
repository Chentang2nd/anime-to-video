/**
 * setup-env.js — 环境准备脚本
 * 安装 playwright、检测系统浏览器、下载完整版 ffmpeg
 *
 * 用法: node setup-env.js [--work-dir <path>]
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');

// 解析命令行参数
const args = process.argv.slice(2);
let workDir = process.cwd();
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--work-dir' && args[i + 1]) {
    workDir = path.resolve(args[i + 1]);
    i++;
  }
}

function log(msg) { console.log(`[setup] ${msg}`); }
function warn(msg) { console.warn(`[setup] WARN: ${msg}`); }
function ok(msg) { console.log(`[setup] ✓ ${msg}`); }

async function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    log(`Downloading ${url}...`);
    https.get(url, (res) => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        downloadFile(res.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const total = parseInt(res.headers['content-length'] || 0, 10);
      let downloaded = 0;
      res.on('data', (chunk) => {
        downloaded += chunk.length;
        if (total > 0) {
          const pct = ((downloaded / total) * 100).toFixed(1);
          process.stdout.write(`\r[setup] ${pct}% (${(downloaded/1048576).toFixed(1)}MB / ${(total/1048576).toFixed(1)}MB)`);
        }
      });
      res.pipe(file);
      file.on('finish', () => {
        file.close();
        process.stdout.write('\n');
        ok(`Downloaded: ${dest}`);
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

async function extractZip(zipPath, destDir) {
  log(`Extracting ${zipPath}...`);
  // 使用 PowerShell Expand-Archive
  execSync(`powershell -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${destDir}' -Force"`, { stdio: 'inherit' });
  ok(`Extracted to ${destDir}`);
}

function findFfmpeg(dir) {
  const entries = fs.readdirSync(dir, { recursive: true });
  for (const entry of entries) {
    if (entry.endsWith('ffmpeg.exe') || entry.endsWith('ffmpeg')) {
      return path.join(dir, entry);
    }
  }
  return null;
}

async function main() {
  log(`Work directory: ${workDir}`);

  // 1. 安装 playwright
  log('Step 1: Installing playwright...');
  try {
    execSync('npm list playwright', { cwd: workDir, stdio: 'pipe' });
    ok('playwright already installed');
  } catch {
    execSync('npm install playwright', { cwd: workDir, stdio: 'inherit' });
    ok('playwright installed');
  }

  // 2. 安装 playwright ffmpeg（用于 WebM 录制）
  log('Step 2: Installing playwright ffmpeg...');
  try {
    execSync('npx playwright install ffmpeg', { cwd: workDir, stdio: 'inherit' });
    ok('playwright ffmpeg installed');
  } catch (e) {
    warn('playwright ffmpeg install failed (may still work if already present)');
  }

  // 3. 检测系统浏览器
  log('Step 3: Detecting system browser...');
  const browsers = [
    { name: 'Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', channel: 'chrome' },
    { name: 'Chrome (x86)', path: 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', channel: 'chrome' },
    { name: 'Edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', channel: 'msedge' },
  ];
  let browserFound = null;
  for (const b of browsers) {
    if (fs.existsSync(b.path)) {
      browserFound = b;
      ok(`${b.name} found: ${b.path}`);
      break;
    }
  }
  if (!browserFound) {
    warn('No system Chrome/Edge found. Please install Chrome or Edge browser.');
  }

  // 4. 下载完整版 ffmpeg（用于 WebM→MP4 转换）
  log('Step 4: Checking for full ffmpeg...');
  const ffmpegDir = path.join(workDir, 'ffmpeg-bin');
  const ffmpegExe = path.join(ffmpegDir, 'ffmpeg.exe');

  if (fs.existsSync(ffmpegExe)) {
    ok(`ffmpeg already exists: ${ffmpegExe}`);
  } else {
    log('Downloading full ffmpeg build...');
    fs.mkdirSync(ffmpegDir, { recursive: true });
    const tempZip = path.join(ffmpegDir, 'ffmpeg.zip');
    try {
      await downloadFile(
        'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
        tempZip
      );
      const extractDir = path.join(ffmpegDir, 'temp');
      await extractZip(tempZip, extractDir);
      // 查找 ffmpeg.exe
      const found = findFfmpeg(extractDir);
      if (found) {
        fs.copyFileSync(found, ffmpegExe);
        // 清理
        fs.unlinkSync(tempZip);
        fs.rmSync(extractDir, { recursive: true, force: true });
        ok(`ffmpeg ready: ${ffmpegExe}`);
      } else {
        warn('ffmpeg.exe not found in archive. Manual setup required.');
      }
    } catch (e) {
      warn(`ffmpeg download failed: ${e.message}`);
      warn('You can manually download ffmpeg from https://ffmpeg.org/download.html');
    }
  }

  // 5. 保存配置
  const config = {
    workDir,
    browser: browserFound ? browserFound.channel : null,
    browserPath: browserFound ? browserFound.path : null,
    ffmpegPath: fs.existsSync(ffmpegExe) ? ffmpegExe : null,
    createdAt: new Date().toISOString(),
  };
  const configPath = path.join(workDir, '.anime-to-video-config.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  ok(`Config saved: ${configPath}`);

  log('\n=== Setup Complete ===');
  log(`Browser: ${config.browser || 'NOT FOUND'}`);
  log(`FFmpeg:  ${config.ffmpegPath || 'NOT FOUND'}`);
  if (!config.browser || !config.ffmpegPath) {
    warn('Some components are missing. See messages above.');
  }
}

main().catch(err => {
  console.error('[setup] FATAL:', err);
  process.exit(1);
});
