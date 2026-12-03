# Pitch Analyst agent

Locked specification. The agent has no LLM and no paid service; it is deterministic code that only reads real records.

## Appointment
- Appointed automatically per match the moment the match feed names a venue (`W.m.venue`). Until then the panel says "waiting for venue".
- One agent per ground and format (T20 / ODI / Test). It is shown in the Info tab (Pitch report) and its picture and numbers in the Insights tab.

## Research modules (in order; a module with no data is shown as "-", never guessed)
1. Ground archive: Cricsheet open data, last 8 years (`/api/history/venue`). Gives matches played, average 1st and 2nd innings, highest and lowest total, highest chased, lowest defended, runs per wicket, boundary share, bat first vs chase, last 5 results, T20/ODI split. Kept in the database so redeploys do not re-download it.
2. Series results: provider `/series/<id>/matches` (`/api/series-matches`), used for fixtures, results and the computed points table.
3. Live feed: finished matches at the same ground in the provider's list (fallback when the archive has none).
4. Weather: Open-Meteo at the ground (rain chance at start time, local hour). Rain switches the picture to the cricket-ball cut-away with covers; evening starts show floodlights.
5. Surface rules (inference): par scores T20 140-165, ODI 240-285, Test 300-400. Above par = flat and hard; below par with low boundary share or bat-first wins = dry and gripping; below par otherwise = green and lively; in between = even.

## Output
Stat tiles, bat-first vs chase bar, format split, surface read, stadium picture (colours from the venue name, pitch colour from the surface read), and the agent panel listing which modules produced data.

## Honesty rules
- Soil and grass cover are not published by any cricket data source; the surface description is labelled as inferred.
- Small samples (under 5 matches) are flagged.
- It is a statistical read, not a curator's report.
