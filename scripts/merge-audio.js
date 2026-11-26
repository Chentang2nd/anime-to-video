/**
 * merge-audio.js — 把 tts-narrate.js 生成的各段配音，按 pauseAfterMs 补上静音后
 * 拼接成一条完整解说轨，再与无声视频合并。
 *
 * 用法:
 *   node merge-audio.js --timings ./narration/timings.json --narration-dir ./narration \
 *     --video ./videos/demo.mp4 --output ./videos/demo-with-audio.mp4
 *
 * 合并只重新编码音频（-c:a aac），画面用 -c:v copy 直接复制、不重新压制，速度快。
 * 音视频长度不一致时用 -shortest 取较短的一边。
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

const timingsPath = opts.timings ? path.resolve(opts.timings) : null;
const narrationDir = opts['narration-dir'] ? path.resolve(opts['narration-dir']) : null;
const videoPath = opts.video ? path.resolve(opts.video) : null;
const outputPath = opts.output ? path.resolve(opts.output) : null;

if (!timingsPath || !narrationDir || !videoPath || !outputPath) {
  console.error('Error: --timings --narration-dir --video --output 均为必填参数');
  process.exit(1);
}
for (const p of [timingsPath, narrationDir, videoPath]) {
  if (!fs.existsSync(p)) {
    console.error(`Error: 路径不存在: ${p}`);
    process.exit(1);
  }
}

// ==================== 查找 ffmpeg（与 convert-video.js 一致） ====================
function findFfmpeg() {
  const configPaths = [path.join(process.cwd(), '.anime-to-video-config.json')];
  for (const p of configPaths) {
    if (fs.existsSync(p)) {
      const config = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (config.ffmpegPath && fs.existsSync(config.ffmpegPath)) return config.ffmpegPath;
    }
  }
  const localFfmpeg = path.join(process.cwd(), 'ffmpeg-bin', 'ffmpeg.exe');
  if (fs.existsSync(localFfmpeg)) return localFfmpeg;
  try {
    execSync('ffmpeg -version', { stdio: 'pipe' });
    return 'ffmpeg';
  } catch {
    const skillFfmpeg = path.join(__dirname, '..', 'ffmpeg-bin', 'ffmpeg.exe');
    if (fs.existsSync(skillFfmpeg)) return skillFfmpeg;
  }
  return null;
}

// ==================== 最简 WAV 读写（PCM only） ====================
function readWav(filePath) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`不是合法 WAV 文件: ${filePath}`);
  }
  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (chunkId === 'fmt ') {
      fmt = {
        audioFormat: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bitsPerSample: buffer.readUInt16LE(body + 14),
      };
    } else if (chunkId === 'data') {
      data = buffer.subarray(body, body + chunkSize);
    }
    offset = body + chunkSize + (chunkSize % 2);
  }
  if (!fmt || !data) throw new Error(`WAV 缺少 fmt 或 data chunk: ${filePath}`);
  return { fmt, data };
}

function writeWav(filePath, fmt, pcmData) {
  const byteRate = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
  const blockAlign = fmt.channels * (fmt.bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(fmt.audioFormat || 1, 20);
  header.writeUInt16LE(fmt.channels, 22);
  header.writeUInt32LE(fmt.sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(fmt.bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  fs.writeFileSync(filePath, Buffer.concat([header, pcmData]));
}

function silenceBuffer(fmt, ms) {
  const byteRate = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
  const blockAlign = fmt.channels * (fmt.bitsPerSample / 8);
  const bytes = Math.round((ms / 1000) * byteRate);
  const alignedBytes = bytes - (bytes % blockAlign);
  return Buffer.alloc(alignedBytes); // 全 0 即 PCM 静音
}

// ==================== 主流程 ====================
function main() {
  const timings = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
  if (!Array.isArray(timings) || timings.length === 0) {
    console.error('Error: timings.json 为空或格式不对');
    process.exit(1);
  }

  let baseFmt = null;
  const pieces = [];
  for (const seg of timings) {
    const wavPath = path.join(narrationDir, seg.file);
    const { fmt, data } = readWav(wavPath);
    if (!baseFmt) {
      baseFmt = fmt;
    } else if (
      fmt.sampleRate !== baseFmt.sampleRate ||
      fmt.channels !== baseFmt.channels ||
      fmt.bitsPerSample !== baseFmt.bitsPerSample
    ) {
      console.error(`Error: ${seg.file} 的音频格式（采样率/声道/位深）与前面片段不一致，无法直接拼接`);
      console.error('通常是中途切换过 GPT-SoVITS 模型或采样率导致，需保证同一批 TTS 调用参数一致');
      process.exit(1);
    }
    pieces.push(data);
    if (seg.pauseAfterMs) {
      pieces.push(silenceBuffer(baseFmt, seg.pauseAfterMs));
    }
  }

  const narrationWav = path.join(narrationDir, 'narration.wav');
  writeWav(narrationWav, baseFmt, Buffer.concat(pieces));
  console.log(`[merge] ✓ 解说音轨已拼接: ${narrationWav}`);

  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    console.error('Error: 找不到 ffmpeg，请先运行 setup-env.js');
    process.exit(1);
  }

  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  console.log('[merge] 合并音视频...');
  const cmd = `"${ffmpeg}" -y -i "${videoPath}" -i "${narrationWav}" -c:v copy -c:a aac -shortest "${outputPath}"`;
  execSync(cmd, { stdio: 'inherit' });

  const sizeMB = (fs.statSync(outputPath).size / 1048576).toFixed(2);
  console.log(`[merge] ✓ 完成: ${outputPath} (${sizeMB} MB)`);
}

main();
