#!/usr/bin/env python3
"""Render one day's SH Sports Club reels (YouTube Shorts, 1080x1920) from a day file.

    python3 reels/render_reels.py reels/days/2026-12-13.json --out reels-out/2026-12-13
    python3 reels/render_reels.py DAY.json --only news --preview      # quick check frames

Each reel gets: <id>.mp4, <id>.txt (title, description, hashtags for YouTube) and
<id>-check.png (a contact sheet of frames used for the visual check).
Voice: Kokoro (natural, free for commercial use) or Piper (free). Lines can carry
'speed' (1.0 normal, a bit faster on big moments) and 'pause' (seconds after the line)
so the voice-over breathes like a person talking. If the voices can't be downloaded the reel is rendered silent
with music only and the .txt says so.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PIL import Image  # noqa: E402

from shreels import audio  # noqa: E402
from shreels.core import FPS, H, W  # noqa: E402
from shreels.templates import OUTRO, TEMPLATES  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
GAP = 0.32      # pause between spoken lines
LEAD_IN = 0.9   # seconds before the first line


def load_hashtags():
    p = os.path.join(HERE, 'hashtags.txt')
    if not os.path.exists(p):
        return ''
    tags = [ln.strip() for ln in open(p, encoding='utf-8') if ln.strip() and not ln.startswith('//')]
    return ' '.join(tags)


def build_voice(reel, tmp, with_voice):
    """Returns (lines with timing, voice clips, total seconds, voiced?)."""
    vkey = reel.get('voice', reel.get('lang', 'en'))
    voiced = with_voice and audio.voice_available(vkey)
    t = LEAD_IN
    lines, clips = [], []
    for i, ln in enumerate(reel['lines']):
        if isinstance(ln, str):
            ln = {'text': ln}
        say = ln.get('say', ln['text'])
        if voiced:
            clip = audio.speak(vkey, say, os.path.join(tmp, f'{reel["id"]}-{i}.wav'), rate=reel.get('rate', 0.92),
                               speed=ln.get('speed', reel.get('speed', 1.0)))
            dur = len(clip) / audio.SR
            clips.append((t, clip))
        else:
            dur = audio.estimate_seconds(say)
        lines.append({'start': t, 'end': t + dur, 'text': ln['text'], 'beat': ln.get('beat'), 'step': ln.get('step'), 'act': ln.get('act')})
        t += dur + ln.get('pause', reel.get('pause', GAP))
    total = t + 0.4 + OUTRO
    return lines, clips, total, voiced


def describe(reel, day, voiced, hashtags):
    yt = reel.get('youtube', {})
    title = yt.get('title', reel.get('headline', 'SH Sports Club'))
    if '#shorts' not in title.lower() and len(title) < 90:
        title += ' #Shorts'
    parts = [yt.get('description', '').strip()]
    if reel.get('sources'):
        parts.append('Source: ' + '; '.join(reel['sources']))
    parts.append('Graphics, animation, music and voice made by SH Sports Club. Scoring Heroes app by SH Sports.')
    if hashtags:
        parts.append(hashtags)
    txt = f'TITLE:\n{title}\n\nDESCRIPTION:\n' + '\n\n'.join(p for p in parts if p) + '\n'
    if not voiced:
        txt += '\n[preview: rendered without voice]\n'
    return txt


def render(reel, day, out_dir, with_voice=True, preview=False):
    rid = reel['id']
    spec = dict(reel)
    spec.setdefault('date_label', day.get('date_label', ''))
    spec.setdefault('handle', day.get('handle', '@shsportsclub.'))
    with tempfile.TemporaryDirectory() as tmp:
        lines, clips, total, voiced = build_voice(spec, tmp, with_voice)
        tpl = TEMPLATES[spec['type']](spec, lines, total)
        os.makedirs(out_dir, exist_ok=True)
        # contact sheet times: start, each line middle, outro
        sheet_t = [0.6] + [(ln['start'] + ln['end']) / 2 for ln in lines] + [total - 0.8]
        if preview:
            frames = [tpl.frame(x) for x in sheet_t]
            contact(frames, os.path.join(out_dir, f'{rid}-check.png'))
            return {'id': rid, 'seconds': round(total, 1), 'voiced': voiced, 'preview': True}
        hits = [ln['start'] - .25 for ln in lines if ln.get('beat')]
        track = audio.mix_track(total, clips, tpl.style, hits=hits)
        wav = os.path.join(tmp, 'mix.wav')
        audio.write_wav(wav, track)
        mp4 = os.path.join(out_dir, f'{rid}.mp4')
        cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
               '-i', wav, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
               '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', mp4]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        n = int(total * FPS)
        keep = {int(x * FPS) for x in sheet_t}
        sheet = []
        t0 = time.time()
        for i in range(n):
            fr = tpl.frame(i / FPS)
            if i in keep:
                sheet.append(fr)
            p.stdin.write(fr.tobytes())
        p.stdin.close()
        if p.wait() != 0:
            raise RuntimeError('ffmpeg failed for ' + rid)
        contact(sheet, os.path.join(out_dir, f'{rid}-check.png'))
        with open(os.path.join(out_dir, f'{rid}.txt'), 'w', encoding='utf-8') as f:
            f.write(describe(spec, day, voiced, load_hashtags()))
        print(f'[reel] {rid}: {total:.1f}s, {n} frames in {time.time() - t0:.0f}s, voice={voiced}', file=sys.stderr)
        return {'id': rid, 'file': os.path.basename(mp4), 'seconds': round(total, 1), 'voiced': voiced}


def contact(frames, path, cols=4):
    if not frames:
        return
    tw, th = W // 4, H // 4
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * th), (30, 30, 30))
    for i, fr in enumerate(frames):
        sheet.paste(fr.resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
    sheet.save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('day')
    ap.add_argument('--out', default=None)
    ap.add_argument('--only', default=None, help='comma list of reel ids or types')
    ap.add_argument('--no-voice', action='store_true')
    ap.add_argument('--preview', action='store_true', help='contact sheet only, no video')
    ap.add_argument('--list-3d', default=None, help='write the 3D scenes to record (reels/capture3d.cjs) to this file and stop')
    a = ap.parse_args()
    day = json.load(open(a.day, encoding='utf-8'))
    if a.list_3d:
        scenes = [{'id': r['id'], 'scene': r['hero']['scene3d']} for r in day['reels'] if (r.get('hero') or {}).get('scene3d')]
        json.dump(scenes, open(a.list_3d, 'w', encoding='utf-8'), indent=1)
        print(len(scenes), '3D scene(s)')
        return
    out = a.out or os.path.join('reels-out', day['date'])
    only = set(a.only.split(',')) if a.only else None
    results = []
    for reel in day['reels']:
        if only and reel['id'] not in only and reel['type'] not in only:
            continue
        results.append(render(reel, day, out, with_voice=not a.no_voice, preview=a.preview))
    with open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump({'date': day['date'], 'reels': results}, f, indent=2, ensure_ascii=False)
    print(json.dumps(results, ensure_ascii=False))


if __name__ == '__main__':
    main()
