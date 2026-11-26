/**
 * tts-narrate.js — 调用 GPT-SoVITS api_v2.py 的 /tts 接口，逐段生成配音并测量真实时长
 *
 * 用法:
 *   node tts-narrate.js --config narration.json --output-dir ./narration
 *
 * 依赖：GPT-SoVITS 的 api_v2.py 已启动，且本地能访问到（通常经 SSH 隧道映射到
 * 127.0.0.1:9880）。部署/启动/调用参数见 GPT-SoVITS skill 的"启动 HTTP API 服务"一节。
 *
 * narration.json 格式：
 * {
 *   "apiUrl": "http://127.0.0.1:9880/tts",
 *   "refAudioPath": "/root/autodl-tmp/GPT-SoVITS/my_voice.wav",
 *   "promptText": "参考音频里实际说的话",
 *   "promptLang": "zh",
 *   "textLang": "zh",
 *   "textSplitMethod": "cut5",
 *   "segments": [
 *     { "id": "seg1", "text": "解说文案第一段", "pauseAfterMs": 500 },
 *     { "id": "seg2", "text": "解说文案第二段", "pauseAfterMs": 0 }
 *   ]
 * }
 *
 * 输出：
 *   <output-dir>/audio/<id>.wav   每段配音
 *   <output-dir>/timings.json     [{ id, text, file, durationMs, pauseAfterMs, waitMs }]
 *   waitMs = durationMs + pauseAfterMs，供 inject-timings.js 写入动画的 wait() 调用
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// ==================== 参数解析 ====================
const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--') && args[i + 1]) {
    opts[args[i].slice(2)] = args[i + 1];
    i++;
  }
}

const configPath = opts.config ? path.resolve(opts.config) : null;
const outputDir = opts['output-dir'] ? path.resolve(opts['output-dir']) : path.join(process.cwd(), 'narration');

if (!configPath) {
  console.error('Error: --config <narration.json> 是必填参数');
  process.exit(1);
}
if (!fs.existsSync(configPath)) {
  console.error(`Error: 找不到配置文件: ${configPath}`);
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
if (!Array.isArray(config.segments) || config.segments.length === 0) {
  console.error('Error: config.segments 必须是非空数组');
  process.exit(1);
}
if (!config.refAudioPath || !config.promptText) {
  console.error('Error: config.refAudioPath 和 config.promptText 是必填字段（参考音频路径+对应文本）');
  process.exit(1);
}

const apiUrl = config.apiUrl || 'http://127.0.0.1:9880/tts';

// ==================== 调用 GPT-SoVITS /tts ====================
function fetchTts(text) {
  return new Promise((resolve, reject) => {
    const u = new URL(apiUrl);
    const postData = JSON.stringify({
      text: text,
      text_lang: config.textLang || 'zh',
      ref_audio_path: config.refAudioPath,
      prompt_lang: config.promptLang || 'zh',
      prompt_text: config.promptText,
      text_split_method: config.textSplitMethod || 'cut5',
      batch_size: 1,
      media_type: 'wav',
      streaming_mode: false
    });

    const options = {
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const client = u.protocol === 'https:' ? https : http;
    const req = client.request(options, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}: ${body.toString('utf8').slice(0, 500)}`));
        } else {
          resolve(body);
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

// ==================== 解析 WAV 头，拿真实时长 ====================
function parseWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('返回内容不是合法的 WAV 文件（检查 GPT-SoVITS 接口是否报错、media_type 是否为 wav）');
  }
  let offset = 12;
  let fmt = null;
  let dataSize = null;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (chunkId === 'fmt ') {
      fmt = {
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bitsPerSample: buffer.readUInt16LE(body + 14),
      };
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
    }
    offset = body + chunkSize + (chunkSize % 2);
  }
  if (!fmt || dataSize == null) throw new Error('WAV 缺少 fmt 或 data chunk');
  const byteRate = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
  const durationMs = Math.round((dataSize / byteRate) * 1000);
  return { ...fmt, durationMs };
}

// ==================== 主流程 ====================
async function main() {
  const audioDir = path.join(outputDir, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });

  const timings = [];
  for (const seg of config.segments) {
    if (!seg.id || !seg.text) {
      console.error(`Error: segment 缺少 id 或 text: ${JSON.stringify(seg)}`);
      process.exit(1);
    }
    console.log(`[tts] 生成 ${seg.id}: ${seg.text.slice(0, 24)}${seg.text.length > 24 ? '...' : ''}`);
    const audioBuffer = await fetchTts(seg.text);
    const wavInfo = parseWav(audioBuffer);
    const relFile = `audio/${seg.id}.wav`;
    fs.writeFileSync(path.join(outputDir, relFile), audioBuffer);

    const pauseAfterMs = seg.pauseAfterMs || 0;
    timings.push({
      id: seg.id,
      text: seg.text,
      file: relFile,
      durationMs: wavInfo.durationMs,
      pauseAfterMs,
      waitMs: wavInfo.durationMs + pauseAfterMs,
      sampleRate: wavInfo.sampleRate,
      channels: wavInfo.channels,
      bitsPerSample: wavInfo.bitsPerSample,
    });
    console.log(`[tts] ✓ ${seg.id}: ${wavInfo.durationMs}ms（+${pauseAfterMs}ms 停顿 = ${wavInfo.durationMs + pauseAfterMs}ms）`);
  }

  const timingsPath = path.join(outputDir, 'timings.json');
  fs.writeFileSync(timingsPath, JSON.stringify(timings, null, 2));
  console.log(`[tts] ✓ 全部完成，时长清单: ${timingsPath}`);
}

main().catch((err) => {
  console.error('[tts] FATAL:', err.message);
  process.exit(1);
});
