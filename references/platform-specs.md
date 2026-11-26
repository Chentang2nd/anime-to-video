# 视频平台规格参考

## 竖屏视频规格（9:16）

### 抖音 / TikTok

| 参数 | 推荐值 | 备注 |
|------|--------|------|
| 分辨率 | 1080×1920 | 最高支持 4K |
| 帧率 | 30fps | 支持 60fps |
| 编码 | H.264 (libx264) | |
| 像素格式 | yuv420p | 最大兼容性 |
| 容器 | MP4 | |
| 时长 | 15-60s | 推荐 15-30s |
| 码率 | 2-5 Mbps | |
| 文件大小 | < 300MB | |

### 微信视频号

| 参数 | 推荐值 |
|------|--------|
| 分辨率 | 1080×1920 |
| 帧率 | 30fps |
| 编码 | H.264 |
| 时长 | 15-60s |
| 文件大小 | < 200MB |

### B站竖屏

| 参数 | 推荐值 |
|------|--------|
| 分辨率 | 1080×1920 |
| 帧率 | 30fps |
| 编码 | H.264 |
| 时长 | 15-180s |

### 小红书

| 参数 | 推荐值 |
|------|--------|
| 分辨率 | 1080×1920 |
| 帧率 | 30fps |
| 编码 | H.264 |
| 时长 | 15-60s |

## ffmpeg 转换命令模板

### 标准竖屏 MP4（抖音通用）

```bash
ffmpeg -y -i input.webm \
  -c:v libx264 \
  -preset medium \
  -crf 18 \
  -pix_fmt yuv420p \
  -vf "scale=1080:1920,fps=30" \
  -movflags +faststart \
  output.mp4
```

### 高质量版

```bash
ffmpeg -y -i input.webm \
  -c:v libx264 \
  -preset slow \
  -crf 15 \
  -pix_fmt yuv420p \
  -vf "scale=1080:1920,fps=30" \
  -movflags +faststart \
  output.mp4
```

### 快速压缩版（文件更小）

```bash
ffmpeg -y -i input.webm \
  -c:v libx264 \
  -preset fast \
  -crf 23 \
  -pix_fmt yuv420p \
  -vf "scale=1080:1920,fps=30" \
  -movflags +faststart \
  output.mp4
```

### 参数说明

| 参数 | 说明 |
|------|------|
| `-y` | 覆盖输出文件 |
| `-c:v libx264` | H.264 编码器 |
| `-preset` | 编码速度：`ultrafast` → `slow` → `veryslow`（越慢压缩越好） |
| `-crf` | 质量：0-51，越低越好。18=高质量，23=默认，28=低质量 |
| `-pix_fmt yuv420p` | 像素格式，确保所有平台兼容 |
| `-vf scale=W:H` | 缩放到目标分辨率 |
| `-vf fps=N` | 设置帧率 |
| `-movflags +faststart` | 将 moov atom 移到文件开头，支持流式播放 |

## 横屏视频规格（16:9）

如果需要横屏视频（B站/YouTube），修改尺寸：

```bash
ffmpeg -y -i input.webm \
  -c:v libx264 -preset medium -crf 18 \
  -pix_fmt yuv420p \
  -vf "scale=1920:1080,fps=30" \
  -movflags +faststart \
  output.mp4
```

## 添加背景音乐

```bash
ffmpeg -y -i video.mp4 -i audio.mp3 \
  -c:v copy \
  -c:a aac -b:a 128k \
  -shortest \
  output_with_music.mp4
```

## 裁剪视频

```bash
# 裁剪前 15 秒
ffmpeg -i input.mp4 -t 15 -c copy output.mp4

# 裁剪 5-25 秒
ffmpeg -i input.mp4 -ss 5 -to 25 -c copy output.mp4
```
