#!/usr/bin/env bash
# One-time setup on a free Ubuntu server (Oracle Cloud "Always Free", Ampere A1, 4 OCPU / 24 GB):
#   curl -fsSL https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/install.sh | bash -s -- STREAMER_SECRET [MAX_STREAMS]
# STREAMER_SECRET is the same value as YT_STREAMER_SECRET in the Scoring Heroes app on Render. After the channel owner
# has pressed "Allow" once (APP/yt/connect), every live match goes live on the channel by itself. Restarts after a reboot.
set -euo pipefail
SECRET="${1:?Give the streamer secret as the first argument}"; MAX="${2:-4}"; FORMAT="${FORMAT:-h}"
export DEBIAN_FRONTEND=noninteractive
command -v docker >/dev/null || { apt-get update && apt-get install -y docker.io git; systemctl enable --now docker; }
command -v git >/dev/null || apt-get install -y git
rm -rf /opt/sh-src /opt/sh-autolive && git clone --depth 1 https://github.com/shsportsaclub-dot/mename-shs-backend /opt/sh-src
mv /opt/sh-src/tools/yt-autolive /opt/sh-autolive && rm -rf /opt/sh-src
docker build -t sh-autolive /opt/sh-autolive
docker rm -f sh-autolive 2>/dev/null || true
docker run -d --name sh-autolive --restart unless-stopped --shm-size=2g -e YT_STREAMER_SECRET="$SECRET" -e MAX_STREAMS="$MAX" -e FORMAT="$FORMAT" sh-autolive
# daily 04:30 IST: pull the newest streamer code and restart (no live matches at that hour usually)
cat >/etc/cron.d/sh-autolive <<CRON
0 23 * * * root cd /tmp && curl -fsSL https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/install.sh | bash -s -- $SECRET $MAX >/var/log/sh-autolive-update.log 2>&1
CRON
echo "Scoring Heroes auto-streamer is running. Logs: docker logs -f sh-autolive"
