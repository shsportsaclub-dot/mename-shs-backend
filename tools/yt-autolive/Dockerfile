# Scoring Heroes YouTube auto-streamer: virtual screen + speaker, Chromium, ffmpeg, open-source voice.
# Works on x86 and ARM servers (Oracle Cloud Always Free Ampere is ARM).
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates xvfb pulseaudio ffmpeg chromium \
      speech-dispatcher speech-dispatcher-espeak-ng fonts-noto-core fonts-noto-color-emoji curl \
 && rm -rf /var/lib/apt/lists/*
# free open-source commentator voices (Piper): English, Hindi and Telugu, two voices each; the streams fall back to the system voice if a download fails
RUN set -e; A=$(dpkg --print-architecture); case "$A" in arm64) P=piper_linux_aarch64;; *) P=piper_linux_x86_64;; esac; \
    mkdir -p /opt/piper && curl -fsSL "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/$P.tar.gz" | tar xz -C /opt \
    && ln -sf /opt/piper/piper /usr/local/bin/piper; \
    H=https://huggingface.co/rhasspy/piper-voices/resolve/main; \
    for v in en/en_US/ryan/high/en_US-ryan-high en/en_GB/alan/medium/en_GB-alan-medium hi/hi_IN/rohan/medium/hi_IN-rohan-medium hi/hi_IN/pratham/medium/hi_IN-pratham-medium te/te_IN/venkatesh/medium/te_IN-venkatesh-medium te/te_IN/padmavathi/medium/te_IN-padmavathi-medium; do \
      n=$(basename $v); curl -fsSL -o /opt/piper/$n.onnx "$H/$v.onnx" && curl -fsSL -o /opt/piper/$n.onnx.json "$H/$v.onnx.json" || echo "voice $n not downloaded"; done
WORKDIR /app
COPY autolive.mjs .
ENV APP_URL=https://scoring-heroes-api.onrender.com FORMAT=h CHECK_SECONDS=60 CHROME_PATH=/usr/bin/chromium
CMD ["node", "autolive.mjs"]
