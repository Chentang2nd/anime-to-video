/**
 * convert-video.js — 使用 ffmpeg 将 WebM 转为 MP4（短视频平台兼容格式）
 *
 * 用法:
 *   node convert-video.js --input <webm-path> --output <mp4-path> [options]
 *
 * 参数:
 *   --input <path>    WebM 输入文件路径（必填）
 *   --output <path>   MP4 输出文件路径（必填）
 *   --width <px>      输出宽度（默认: 1080）
 *   --height <px>     输出高度（默认: 1920）
 *   --fps <n>         帧率（默认: 30）
 *   --crf <n>         质量 0-51，越低越好（默认: 18）
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ==================== 参数解析 ====================
const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--') && args[i + 1]) {
    opts[args[i].slice(2)] = args[i + 1];
    i++;
  }
}

const inputPath = opts.input ? path.resolve(opts.input) : null;
const outputPath = opts.output ? path.resolve(opts.output) : null;
const width = opts.width || '1080';
const height = opts.height || '1920';
const fps = opts.fps || '30';
const crf = opts.crf || '18';

if (!inputPath || !outputPath) {
  console.error('Error: --input and --output parameters are required');
  console.error('Usage: node convert-video.js --input <webm> --output <mp4> [--width 1080] [--height 1920] [--fps 30] [--crf 18]');
  process.exit(1);
}

if (!fs.existsSync(inputPath)) {
  console.error(`Error: Input file not found: ${inputPath}`);
  process.exit(1);
}

// ==================== 查找 ffmpeg ====================
function findFfmpeg() {
  // 1. 配置文件中的路径
  const configPaths = [
    path.join(process.cwd(), '.anime-to-video-config.json'),
  ];
  for (const p of configPaths) {
    if (fs.existsSync(p)) {
      const config = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (config.ffmpegPath && fs.existsSync(config.ffmpegPath)) {
        return config.ffmpegPath;
      }
    }
  }
  // 2. ffmpeg-bin 目录
  const localFfmpeg = path.join(process.cwd(), 'ffmpeg-bin', 'ffmpeg.exe');
  if (fs.existsSync(localFfmpeg)) return localFfmpeg;
  // 3. 系统 PATH
  try {
    execSync('ffmpeg -version', { stdio: 'pipe' });
    return 'ffmpeg';
  } catch {
    // 4. skill 目录下的 ffmpeg
    const skillFfmpeg = path.join(__dirname, '..', 'ffmpeg-bin', 'ffmpeg.exe');
    if (fs.existsSync(skillFfmpeg)) return skillFfmpeg;
  }
  return null;
}

// ==================== 主流程 ====================
function main() {
  const ffmpeg = findFfmpeg();

  if (!ffmpeg) {
    console.error('Error: ffmpeg not found!');
    console.error('Please run setup-env.js first, or install ffmpeg manually.');
    process.exit(1);
  }

  console.log(`[convert] ffmpeg: ${ffmpeg}`);
  console.log(`[convert] Input:  ${inputPath}`);
  console.log(`[convert] Output: ${outputPath}`);
  console.log(`[convert] Target: ${width}x${height} @ ${fps}fps, CRF=${crf}`);

  // 确保输出目录存在
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // ffmpeg 命令
  // -y: 覆盖输出
  // -c:v libx264: H.264 编码
  // -preset medium: 平衡速度与压缩
  // -crf 18: 高质量
  // -pix_fmt yuv420p: 最大兼容性
  // -vf scale=W:H,fps=N: 缩放 + 帧率
  // -movflags +faststart: 流式播放优化
  const cmd = `"${ffmpeg}" -y -i "${inputPath}" -c:v libx264 -preset medium -crf ${crf} -pix_fmt yuv420p -vf "scale=${width}:${height},fps=${fps}" -movflags +faststart "${outputPath}"`;

  console.log('[convert] Running ffmpeg...');

  try {
    execSync(cmd, { stdio: 'inherit' });
    const sizeMB = (fs.statSync(outputPath).size / 1048576).toFixed(2);
    console.log(`[convert] ✓ MP4 saved: ${outputPath} (${sizeMB} MB)`);
  } catch (e) {
    console.error('[convert] ❌ Conversion failed:', e.message);
    process.exit(1);
  }
}

main();
