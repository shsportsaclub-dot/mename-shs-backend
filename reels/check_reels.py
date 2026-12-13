#!/usr/bin/env python3
"""Checks every rendered reel before anyone sees it (Test -> Verify step).

    python3 reels/check_reels.py reels-out/2026-12-13 [--need-voice]

Fails (exit 1) if a video is not 1080x1920, has no audio, is longer than 3 minutes,
is silent, or (with --need-voice) was rendered without the voice-over.
"""
import json
import os
import re
import subprocess
import sys


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def loudness(path):
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'volumedetect', '-vn', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    m = re.search(r'mean_volume: (-?[\d.]+) dB', err)
    return float(m.group(1)) if m else -99.0


def main():
    folder = sys.argv[1]
    need_voice = '--need-voice' in sys.argv
    man = json.load(open(os.path.join(folder, 'manifest.json')))
    problems = []
    for r in man['reels']:
        f = os.path.join(folder, r.get('file', ''))
        if not os.path.exists(f):
            problems.append(f'{r["id"]}: video missing')
            continue
        info = probe(f)
        v = [s for s in info['streams'] if s['codec_type'] == 'video']
        a = [s for s in info['streams'] if s['codec_type'] == 'audio']
        dur = float(info['format']['duration'])
        if not v or (v[0]['width'], v[0]['height']) != (1080, 1920):
            problems.append(f'{r["id"]}: not 1080x1920')
        if not a:
            problems.append(f'{r["id"]}: no audio')
        if dur > 180:
            problems.append(f'{r["id"]}: {dur:.0f}s is over 3 minutes')
        lv = loudness(f)
        if lv < -40:
            problems.append(f'{r["id"]}: audio is almost silent ({lv} dB)')
        if need_voice and not r.get('voiced'):
            problems.append(f'{r["id"]}: rendered without voice-over')
        if not os.path.exists(os.path.join(folder, r['id'] + '.txt')):
            problems.append(f'{r["id"]}: YouTube text missing')
        print(f'{r["id"]}: {dur:.1f}s, mean volume {lv} dB, voice={r.get("voiced")}')
    if problems:
        print('PROBLEMS:\n' + '\n'.join(problems))
        sys.exit(1)
    print('all reels passed')


if __name__ == '__main__':
    main()
