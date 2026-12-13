# SH Sports Club daily reels (YouTube Shorts)

Makes the daily Shorts for the SH Sports Club channel from one small JSON file per day.
Everything in the video is made here: graphics, animation, music (generated in code) and the
voice-over (Piper, free and offline). No clips from other channels, so the channel stays clear of
"reused content".

## Daily set
1. `onthisday`  on this day in sports history, with voice-over
2. `news`       the day's highlight / one real news story
3. `record`     an all-time record
4. `top3`       three important stories, quick
5. `module`     one Scoring Heroes app module
6. `promo`      Scoring Heroes promo in a different world language each day

Every template has its own look; one reel keeps one animation style and one set of colours.

## Make a day
1. Copy `days/2026-12-13.json` to `days/YYYY-MM-DD.json` and change the text. Every fact goes in our
   own words, with the source named in `source` (it is printed in the YouTube description).
2. Push it, on `main` or on a branch named `reels-day-YYYY-MM-DD` (a daily job can use such a
   branch so `main` stays untouched). The **Daily reels** workflow renders it with voice, checks every video
   (`check_reels.py`) and puts the videos and their YouTube text on the `reels-output` branch.
   It can also be run by hand from the Actions tab with a day file name.

Local silent preview (no voice, picture checks only):

    python3 reels/render_reels.py reels/days/2026-12-13.json --out /tmp/reels --preview --no-voice

`hashtags.txt` holds the channel's hashtags, added unchanged to every description.
