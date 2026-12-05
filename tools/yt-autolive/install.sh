#!/usr/bin/env bash
# One-time setup on any free Ubuntu server (for example Oracle Cloud "Always Free", ARM Ampere 4 cores):
#   curl -fsSL https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/install.sh | sudo bash -s -- ENGLISH_KEY TELUGU_KEY HINDI_KEY
# Leave a key as - to skip that language. It installs Docker, builds the streamer and keeps it running (also after a reboot).
set -euo pipefail
EN="${1:--}"; TE="${2:--}"; HI="${3:--}"; FORMAT="${FORMAT:-h}"
command -v docker >/dev/null || { apt-get update && apt-get install -y docker.io git; systemctl enable --now docker; }
command -v git >/dev/null || apt-get install -y git
rm -rf /opt/sh-src /opt/sh-autolive && git clone --depth 1 https://github.com/shsportsaclub-dot/mename-shs-backend /opt/sh-src
mv /opt/sh-src/tools/yt-autolive /opt/sh-autolive && rm -rf /opt/sh-src
docker build -t sh-autolive /opt/sh-autolive
docker rm -f sh-autolive 2>/dev/null || true
args=()
[ "$EN" != "-" ] && args+=(-e "YT_KEY_EN=$EN")
[ "$TE" != "-" ] && args+=(-e "YT_KEY_TE=$TE")
[ "$HI" != "-" ] && args+=(-e "YT_KEY_HI=$HI")
docker run -d --name sh-autolive --restart unless-stopped --shm-size=2g -e FORMAT="$FORMAT" "${args[@]}" sh-autolive
echo "Scoring Heroes auto-streamer is running. Logs: docker logs -f sh-autolive"
