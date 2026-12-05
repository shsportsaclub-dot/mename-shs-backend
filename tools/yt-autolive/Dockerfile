# Scoring Heroes YouTube auto-streamer: virtual screen + speaker, Chromium, ffmpeg, open-source voice.
# Works on x86 and ARM servers (Oracle Cloud Always Free Ampere is ARM).
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates xvfb pulseaudio ffmpeg chromium \
      speech-dispatcher speech-dispatcher-espeak-ng fonts-noto-core fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY autolive.mjs .
ENV APP_URL=https://scoring-heroes-api.onrender.com FORMAT=h CHECK_SECONDS=60 CHROME_PATH=/usr/bin/chromium
CMD ["node", "autolive.mjs"]
