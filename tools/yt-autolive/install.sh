#!/usr/bin/env bash
# Moved: the streaming machines now follow the new Scoring Heroes server.
curl -fsSL --retry 6 --retry-delay 20 https://scoring-heroes-api-ihvj.onrender.com/streamer/install.sh | bash -s -- "$@"
# NOTE: ee file lo paata text mottham teesesi idi paste cheyyali. Machines 7:47 PM ki kotha server ki maarathayi.
