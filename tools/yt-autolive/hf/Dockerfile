# Scoring Heroes auto-streamer as a Hugging Face Docker Space (free CPU). Streams over RTMPS (port 443).
# Space secret: YT_STREAMER_SECRET. It steps aside by itself when the always-on cloud server streams.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates xvfb pulseaudio ffmpeg chromium \
      speech-dispatcher speech-dispatcher-espeak-ng fonts-noto-core fonts-noto-color-emoji curl \
 && rm -rf /var/lib/apt/lists/*
RUN set -e; mkdir -p /opt/piper && curl -fsSL "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz" | tar xz -C /opt; \
    H=https://huggingface.co/rhasspy/piper-voices/resolve/main; \
    for v in en/en_US/ryan/high/en_US-ryan-high en/en_GB/alan/medium/en_GB-alan-medium hi/hi_IN/rohan/medium/hi_IN-rohan-medium hi/hi_IN/pratham/medium/hi_IN-pratham-medium te/te_IN/venkatesh/medium/te_IN-venkatesh-medium te/te_IN/padmavathi/medium/te_IN-padmavathi-medium; do \
      n=$(basename $v); curl -fsSL -o /opt/piper/$n.onnx "$H/$v.onnx" && curl -fsSL -o /opt/piper/$n.onnx.json "$H/$v.onnx.json" || echo "voice $n not downloaded"; done; \
    chmod -R a+rX /opt/piper
RUN mkdir -p /app && curl -fsSL -o /app/autolive.mjs https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/autolive.mjs && chown -R 1000:1000 /app
USER 1000
ENV HOME=/home/node APP_URL=https://scoring-heroes-api.onrender.com FORMAT=h CHECK_SECONDS=60 CHROME_PATH=/usr/bin/chromium \
    PORT=7860 RTMPS=1 STREAMER_WHO=pc MAX_STREAMS=1 PIPER_DIR=/opt/piper
WORKDIR /app
# newest streamer code at every start, the built-in copy if GitHub is not reachable
CMD ["sh", "-c", "curl -fsSL -o /tmp/autolive.mjs https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/autolive.mjs && node /tmp/autolive.mjs || node /app/autolive.mjs"]
