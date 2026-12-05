# Scoring Heroes Virtual Broadcast: match checklist (start to end)

Page: `/virtual-live?id=<match>` (`id=auto` = top live match). Languages: `lang=en|te|hi`.
The bottom score bar stays on screen the whole time, under every board.
Backdrop: SH's own 3D stadium (public/vendor/shstadium.js, built in code: stands with crowd, roof, floodlights, mowed turf, pitch, rope and SH boards, big screen showing the live score), from a fixed broadcast camera behind the bowler. Effects are placed on the real 3D rope and stands. `flat=1` falls back to the drawn 2D ground.
Built only from what the data provider sends. Nothing is invented: no shot direction, ball speed or betting odds are shown.

## What others do (researched Dec 2026) and what we add on top

| Who | What they give | Scoring Heroes adds |
|---|---|---|
| OnAirHero | Desktop OBS overlay from Cricbuzz/SofaScore pages; 4 overlay styles; AI voice (Urdu/Punjabi/English) on Pro; 30 min/day free with watermark | Runs in the phone app and on YouTube with no PC; free; Telugu, Hindi and English; stadium animations; tiger mascot |
| NV Play | Club streaming with camera video; scorecards, Manhattans; paid Vision AI ball tracking | No camera needed: full virtual broadcast from live data |
| KeepTheScore, ScoreBird, CricHeroes ticker | Manual or device-fed score bugs for OBS | Fully automatic from the provider; boards rotate by themselves |
| FanCode + CAMB.AI, Star Sports + ElevenLabs | AI dubbing of human commentary into Hindi and other languages (broadcaster-grade, paid) | Our own commentary written per ball in 3 languages, two voices (lead + expert), crowd bed |
| Freelance AI YouTube streams | Ball-by-ball text to speech with a static scoreboard; YouTube demonetises templated, repeating AI streams | Context-aware lines (pressure, streaks, chase maths, milestones, hat-trick, free hit, powerplay, death overs); no line repeats until every variant has been used |
| Virtual Eye / Hawk-Eye / CricViz (TV) | Ball tracking, wagon wheels, fireworks, win predictor | Fireworks, ball flight, stump-shatter and light effects drawn live; win % only from betting markets (percentage only, hidden when there is no market) |

## Commentary agents

- Records agent (page): fetches the career figures of the two batters at the crease and the bowler as soon as they appear (`/api/cric?ep=players_info`, cached a day on the server). New batter card shows the format record; the expert voice reads it for each new batter and each new bowler.
- TV commentator (server, `broadcast-commentary.mjs`, `POST /api/vl-commentary`): Gemini writes each call from the ball, the match situation and those records only, in English, Telugu or Hindi. One call per ball per language, shared by every viewer and stream. Uses GOOGLE_API_KEY (or GEMINI_API_KEY); model COMMENTARY_MODEL (default gemini-2.5-flash-lite); daily cap COMMENTARY_AI_DAILY (default 4000 calls); COMMENTARY_AI=0 turns it off. When off, capped or slow (3.5 s) the page uses its own lines.

## Screens in order

| # | Moment | Screen / effect | Status |
|---|---|---|---|
| 1 | Before the first ball | Match centre card (teams, venue, start time) | Built |
| 2 | Toss known | Toss card + voice | Built |
| 3 | Every ball | Commentary caption + voice in the chosen language | Built |
| 4 | Every ball | Bottom bar: team, score, overs, run rate, batters (striker dot), bowler figures, this over's balls, target or projected | Built |
| 5 | Four | Score-box flash, ball rolls to the rope, rope ring, tiger, roar + horns | Built |
| 6 | Six | Score-box flash, ball flies into the stands, 5 fireworks bursts, crowd-light wave, tiger, big roar + horns | Built |
| 7 | Wicket | Score-box flash, stumps and bails fly, red pulse, wicket card, tiger, gasp then roar + drums | Built |
| 8 | Wide / no ball | Tiger umpire signal; free-hit call after a no ball | Built |
| 9 | Dot-ball run | Pressure meter, "N dots in a row" badge, expert voice line | Built |
| 10 | Boundary streak | "N boundaries in a row" badge, expert voice line | Built |
| 11 | Hat-trick ball | Hat-trick card + voice | Built |
| 12 | New batter | Intro card with photo, "walks in at" score + voice | Built |
| 13 | Batter near 50/100 | Expert voice "needs N for a fifty/hundred" | Built |
| 14 | 50 / 100 / 150 / 200 | Gold flash, confetti, spotlight, milestone card, roar | Built |
| 15 | Team 50s | Voice | Built |
| 16 | Partnership 50/100/150 | Voice; partnership board in rotation | Built |
| 17 | End of over | Light sweep, runs-per-over board, over summary voice | Built |
| 18 | End of powerplay | Voice with score | Built |
| 19 | Death overs begin | Light sweep + voice | Built |
| 20 | Chase | Equation in bar + chase board + voice each over; crowd tension and claps when tight | Built |
| 21 | Rotation between balls | Batting, bowling, partnership, runs per over, chase or run rate, projected score, match centre | Built |
| 22 | Momentum | Momentum + pressure meters (last 12 balls) | Built |
| 23 | Win % | Market-based percentage bar | Built (shows only when a market exists) |
| 24 | Innings break | Summary: top batters, top bowlers, target; confetti; voice | Built |
| 25 | Result | Result card, player of the match, fireworks, voice | Built |
| 26 | Next match | `id=auto` moves to the next live match by itself | Built |
| — | Wagon wheel, pitch map, ball speed, DRS ball tracking | Not shown | The provider does not send these |
