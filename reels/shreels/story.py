"""'Hero Story': the person the story is about is on screen the whole time.

Either a freely licensed photo (Wikimedia Commons, checked at render time: only public
domain, CC0 or CC BY unless the spec allows CC BY-SA; the credit goes on screen and in
the description) or, when no such photo exists, our own animated player in the team's
colours acting out the moment (drive, six, celebration, bowling, wicket).

Look: night stadium, floodlight beams, crowd bokeh in team colours, name plate and a big
counting stat. One palette per reel (the team colours), never changes inside the reel.

Spec (type "story"):
  kicker ("ON THIS DAY", "RECORD"...)  date_label  name  team  colors: [main, second]
  stat: {value: 208, suffix: "*", label: "NOT OUT"}   facts: [short lines]
  hero: {photo: "File:Name.jpg", allow_sa: false}  and/or  {figure: "batter"|"bowler"}
  lines: each may have "beat" (stat, name, fact0..) and "act" (stance, drive, six,
         celebrate, runup, bowl, wicket) to drive the animated player.
"""
import io
import json
import math
import os
import random
import sys
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw, ImageFilter, ImageOps

from .core import (GOLD, H, W, WHITE, clamp, ease_back, ease_in_out, ease_out, hexc, mix, paste, prog, rrect,
                   script_font, text_img, vgrad)
from .templates import OUTRO, Base

CACHE = os.environ.get('SH_REELS_PHOTOS', os.path.join(os.path.expanduser('~'), '.cache', 'sh-reels', 'photos'))
UA = 'SHSportsReels/1.0 (https://github.com/shsportsaclub-dot/mename-shs-backend)'
OK_LICENCES = ('cc0', 'public domain', 'pd', 'cc by 1.0', 'cc by 2.0', 'cc by 2.5', 'cc by 3.0', 'cc by 4.0')
SA_LICENCES = ('cc by-sa 2.0', 'cc by-sa 2.5', 'cc by-sa 3.0', 'cc by-sa 4.0')


def _plain(html):
    out, skip = [], False
    for ch in html or '':
        if ch == '<':
            skip = True
        elif ch == '>':
            skip = False
        elif not skip:
            out.append(ch)
    return ' '.join(''.join(out).split())


def commons_photo(title, allow_sa=False):
    """Download a Commons file if its licence allows reuse. Returns (PIL image, credit) or (None, reason)."""
    os.makedirs(CACHE, exist_ok=True)
    title = title if title.startswith('File:') else 'File:' + title
    q = urllib.parse.urlencode({'action': 'query', 'titles': title, 'prop': 'imageinfo', 'iiprop': 'url|extmetadata',
                                'iiurlwidth': 1600, 'format': 'json'})
    try:
        req = urllib.request.Request('https://commons.wikimedia.org/w/api.php?' + q, headers={'User-Agent': UA})
        data = json.load(urllib.request.urlopen(req, timeout=30))
        page = next(iter(data['query']['pages'].values()))
        info = page['imageinfo'][0]
        meta = info.get('extmetadata', {})
        lic = _plain(meta.get('LicenseShortName', {}).get('value', '')).lower()
        allowed = any(lic.startswith(x) for x in OK_LICENCES) or (allow_sa and any(lic.startswith(x) for x in SA_LICENCES))
        if not allowed:
            return None, f'licence "{lic}" not allowed'
        artist = _plain(meta.get('Artist', {}).get('value', '')) or 'unknown author'
        name = os.path.join(CACHE, urllib.parse.quote(title, safe='') + '.jpg')
        if not os.path.exists(name):
            req = urllib.request.Request(info.get('thumburl') or info['url'], headers={'User-Agent': UA})
            with open(name, 'wb') as f:
                f.write(urllib.request.urlopen(req, timeout=60).read())
        im = Image.open(name)
        im = ImageOps.exif_transpose(im).convert('RGB')
        credit = f'Photo: {artist[:60]}, {_plain(meta.get("LicenseShortName", {}).get("value", ""))}, via Wikimedia Commons'
        return im, credit
    except Exception as e:
        return None, f'{e.__class__.__name__}: {e}'


# ---------------- animated player ----------------
# Key points in a 600x900 box (batter faces right). hands: (lead, back) share the bat for batters.
BAT_POSES = {
    'stance':    dict(hip=(300, 540), neck=(288, 352), lh=(334, 472), rh=(326, 452), bat=104, fk=(352, 652), ff=(376, 772), bk=(262, 656), bf=(240, 772)),
    'backlift':  dict(hip=(296, 538), neck=(282, 348), lh=(258, 330), rh=(250, 312), bat=-58, fk=(356, 650), ff=(384, 772), bk=(258, 656), bf=(238, 772)),
    'drive':     dict(hip=(318, 548), neck=(344, 366), lh=(424, 440), rh=(410, 424), bat=16, fk=(408, 640), ff=(458, 772), bk=(262, 672), bf=(214, 776)),
    'six':       dict(hip=(312, 542), neck=(318, 348), lh=(352, 244), rh=(340, 232), bat=-112, fk=(396, 646), ff=(444, 772), bk=(262, 664), bf=(222, 774)),
    'celebrate': dict(hip=(300, 532), neck=(300, 340), lh=(250, 178), rh=(352, 176), bat=-96, fk=(332, 650), ff=(346, 776), bk=(268, 650), bf=(252, 776)),
}
BOWL_POSES = {
    'runup':  dict(hip=(260, 540), neck=(278, 352), lh=(330, 430), rh=(206, 450), fk=(330, 640), ff=(352, 760), bk=(214, 650), bf=(176, 740)),
    'gather': dict(hip=(290, 520), neck=(280, 338), lh=(350, 260), rh=(230, 300), fk=(350, 600), ff=(330, 700), bk=(254, 650), bf=(226, 776)),
    'bowl':   dict(hip=(320, 540), neck=(348, 352), lh=(250, 470), rh=(372, 160), fk=(398, 650), ff=(430, 776), bk=(268, 650), bf=(212, 740)),
    'follow': dict(hip=(340, 556), neck=(392, 388), lh=(270, 500), rh=(470, 500), fk=(412, 660), ff=(440, 776), bk=(300, 640), bf=(250, 690)),
    'wicket': dict(hip=(300, 532), neck=(300, 340), lh=(220, 210), rh=(380, 210), fk=(330, 650), ff=(346, 776), bk=(268, 650), bf=(252, 776)),
}
ACT_SEQ = {  # act -> list of (pose, seconds)
    'stance': [('stance', 9)],
    'drive': [('stance', .5), ('backlift', .45), ('drive', .35), ('drive', 9)],
    'six': [('stance', .4), ('backlift', .45), ('six', .35), ('six', 9)],
    'celebrate': [('six', .3), ('celebrate', .45), ('celebrate', 9)],
    'runup': [('runup', 9)],
    'bowl': [('runup', .5), ('gather', .45), ('bowl', .25), ('follow', .35), ('follow', 9)],
    'wicket': [('follow', .2), ('wicket', .45), ('wicket', 9)],
}


def _lerp_pose(a, b, p):
    out = {}
    for k in a:
        if isinstance(a[k], tuple):
            out[k] = (a[k][0] + (b[k][0] - a[k][0]) * p, a[k][1] + (b[k][1] - a[k][1]) * p)
        else:
            out[k] = a[k] + (b[k] - a[k]) * p
    return out


def _elbow(sh, hand, bend):
    mx, my = (sh[0] + hand[0]) / 2, (sh[1] + hand[1]) / 2
    dx, dy = hand[0] - sh[0], hand[1] - sh[1]
    ln = math.hypot(dx, dy) or 1
    return mx - dy / ln * bend, my + dx / ln * bend


def draw_player(pose, kind, c1, c2, number='', bob=0.0):
    """Returns RGBA 600x900 of the stylised player in pose."""
    S = 2  # draw at 2x then shrink for smooth edges
    im = Image.new('RGBA', (600 * S, 900 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    P = {k: ((v[0] * S, (v[1] + bob) * S) if isinstance(v, tuple) else v) for k, v in pose.items()}
    skin = (176, 122, 86)
    dark = mix(c1, (0, 0, 0), 0.35)
    pad = (245, 245, 240)  # cricket whites for every player

    def limb(a, b, c, w, col):
        d.line([a, b, c], fill=col, width=w * S, joint='curve')
        for p in (a, b, c):
            r = w * S // 2
            d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=col)
    hip, neck = P['hip'], P['neck']
    # back leg, back arm (darker, behind)
    limb(hip, P['bk'], P['bf'], 46, mix(pad, (0, 0, 0), 0.18))
    d.ellipse((P['bf'][0] - 40 * S, P['bf'][1] - 6 * S, P['bf'][0] + 46 * S, P['bf'][1] + 22 * S), fill=(30, 30, 34))
    sh_b = (neck[0] - 14 * S, neck[1] + 26 * S)
    limb(sh_b, _elbow(sh_b, P['rh'], -34 * S), P['rh'], 30, dark)
    # torso
    tw = 74 * S
    ang = math.atan2(hip[1] - neck[1], hip[0] - neck[0])
    nx, ny = -math.sin(ang) * tw / 2, math.cos(ang) * tw / 2
    d.polygon([(neck[0] + nx * 1.1, neck[1] + ny * 1.1), (neck[0] - nx * 1.1, neck[1] - ny * 1.1),
               (hip[0] - nx * .9, hip[1] - ny * .9), (hip[0] + nx * .9, hip[1] + ny * .9)], fill=c1)
    d.line([((neck[0] + hip[0]) / 2 - nx, (neck[1] + hip[1]) / 2 - ny), ((neck[0] + hip[0]) / 2 + nx, (neck[1] + hip[1]) / 2 + ny)], fill=c2, width=10 * S)
    if number:
        f = text_img(str(number), 'anton', 70 * S // 2, c2, max_w=0)
        im.alpha_composite(f.resize((f.width * 2, f.height * 2)), (int((neck[0] + hip[0]) / 2 - f.width), int((neck[1] + hip[1]) / 2 - f.height * 1.4)))
    # front leg
    limb(hip, P['fk'], P['ff'], 48, pad)
    d.ellipse((P['ff'][0] - 40 * S, P['ff'][1] - 6 * S, P['ff'][0] + 48 * S, P['ff'][1] + 22 * S), fill=(24, 24, 28))
    # bat
    if kind == 'batter':
        hx, hy = (P['lh'][0] + P['rh'][0]) / 2, (P['lh'][1] + P['rh'][1]) / 2
        a = math.radians(P['bat'])
        L = 300 * S
        ex, ey = hx + math.cos(a) * L, hy + math.sin(a) * L
        d.line([(hx, hy), (hx + math.cos(a) * 70 * S, hy + math.sin(a) * 70 * S)], fill=(40, 40, 40), width=16 * S)
        bx, by = -math.sin(a) * 22 * S, math.cos(a) * 22 * S
        s0x, s0y = hx + math.cos(a) * 70 * S, hy + math.sin(a) * 70 * S
        d.polygon([(s0x + bx, s0y + by), (s0x - bx, s0y - by), (ex - bx * 1.2, ey - by * 1.2), (ex + bx * 1.2, ey + by * 1.2)], fill=(232, 205, 150))
    elif P['rh'][1] < neck[1]:
        d.ellipse((P['rh'][0] - 16 * S, P['rh'][1] - 16 * S, P['rh'][0] + 16 * S, P['rh'][1] + 16 * S), fill=(200, 20, 30))
    # front arm
    sh_f = (neck[0] + 12 * S, neck[1] + 24 * S)
    limb(sh_f, _elbow(sh_f, P['lh'], 30 * S), P['lh'], 32, c1)
    for h in ('lh', 'rh'):
        r = 19 * S
        d.ellipse((P[h][0] - r, P[h][1] - r, P[h][0] + r, P[h][1] + r), fill=(250, 250, 250) if kind == 'batter' else skin)
    # head + helmet / cap
    hx, hy = neck[0] + 6 * S, neck[1] - 62 * S
    d.ellipse((hx - 50 * S, hy - 52 * S, hx + 50 * S, hy + 52 * S), fill=skin)
    if kind == 'batter':
        d.chord((hx - 58 * S, hy - 64 * S, hx + 58 * S, hy + 40 * S), 180, 360, fill=c1)
        d.rectangle((hx - 10 * S, hy - 18 * S, hx + 70 * S, hy - 8 * S), fill=c1)
        for i in range(3):
            d.line([(hx + 22 * S, hy - 4 * S + i * 18 * S), (hx + 64 * S, hy - 4 * S + i * 18 * S)], fill=(60, 60, 66), width=5 * S)
        d.line([(hx + 40 * S, hy - 8 * S), (hx + 40 * S, hy + 44 * S)], fill=(60, 60, 66), width=5 * S)
    else:
        d.chord((hx - 54 * S, hy - 60 * S, hx + 54 * S, hy + 14 * S), 180, 360, fill=c1)
        d.polygon([(hx + 30 * S, hy - 20 * S), (hx + 90 * S, hy - 12 * S), (hx + 30 * S, hy - 4 * S)], fill=c1)
    return im.resize((600, 900), Image.LANCZOS)


class Clip3D:
    """Frames recorded from the app's 3D View, played as the hero picture (takes one after another)."""
    def __init__(self, folder, start):
        self.start, self.frames, self.slow = start, [], []
        meta = {}
        try:
            meta = json.load(open(os.path.join(folder, 'meta.json')))
        except Exception:
            return
        self.fps = meta.get('fps', 30)
        for i, tk in enumerate(meta.get('takes', [])):
            d = os.path.join(folder, str(i))
            files = sorted(f for f in os.listdir(d) if f.endswith('.jpg')) if os.path.isdir(d) else []
            if files:
                files = files[2:] if len(files) > 10 else files  # the first frames can still show the old camera
                self.slow.append((len(self.frames), tk.get('speed', 1) < 0.9))
                self.frames += [os.path.join(d, f) for f in files]
        self._cache = (None, None)
        self.mask = None

    def picture(self, i):
        if self._cache[0] != i:
            im = Image.open(self.frames[i]).convert('RGB')
            s = max(W / im.width, 1300 / im.height)
            im = im.resize((int(im.width * s + .5), int(im.height * s + .5)), Image.BILINEAR)
            x, y = (im.width - W) // 2, max(0, (im.height - 1300) // 3)
            self._cache = (i, im.crop((x, y, x + W, y + 1300)))
        return self._cache[1]

    def draw(self, im, t, accent):
        raw = max(0.0, t - self.start) * self.fps
        i = min(int(raw), len(self.frames) - 1)
        hold = max(0.0, raw - (len(self.frames) - 1)) / self.fps
        if self.mask is None:
            self.mask = Image.new('L', (W, 1300), 255)
            md = ImageDraw.Draw(self.mask)
            for k in range(300):
                md.line([(0, 1000 + k), (W, 1000 + k)], fill=int(255 * (1 - k / 300) ** 1.4))
        pic = self.picture(i)
        if hold > 0:  # past the last frame: a slow push-in instead of a frozen picture
            z = 1 + min(0.12, hold * 0.025)
            w2, h2 = int(W / z), int(1300 / z)
            pic = pic.crop(((W - w2) // 2, (1300 - h2) // 3, (W - w2) // 2 + w2, (1300 - h2) // 3 + h2)).resize((W, 1300), Image.BILINEAR)
        im.paste(pic, (0, 0), self.mask)
        # a quick flash and a REPLAY tag on slow-motion takes
        for first, slow in self.slow:
            if not slow or i < first:
                continue
            ft = (i - first) / self.fps
            if ft < 0.25:
                im.alpha_composite(Image.new('RGBA', (W, H), (255, 255, 255, int(200 * (1 - ft / 0.25)))))
            tag = text_img('SLOW MOTION REPLAY', 'oswald', 36, (10, 10, 14), max_w=0, weight='SemiBold')
            box = rrect((tag.width + 40, 58), 10, accent)
            box.alpha_composite(tag, (20, (58 - tag.height) // 2))
            if i < first + int(self.fps * 3.5):
                paste(im, box, 40, 1150, alpha=clamp(ft / 0.3))


class Story(Base):
    style = 'onthisday'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        cols = spec.get('colors', ['#1f4fd1', '#f5b301'])
        self.c1, self.c2 = hexc(cols[0]), hexc(cols[1])
        rnd = random.Random(21)
        bg = vgrad((W, H), mix(self.c1, (6, 8, 16), 0.72), (4, 5, 10))
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for _ in range(140):  # crowd bokeh
            x, y, r = rnd.randrange(W), rnd.randrange(80, 900), rnd.randrange(6, 22)
            c = rnd.choice([self.c1, self.c2, (255, 255, 255)])
            d.ellipse((x - r, y - r, x + r, y + r), fill=c + (rnd.randrange(30, 90),))
        bg.alpha_composite(ov.filter(ImageFilter.GaussianBlur(6)))
        self.bg = bg
        hero = spec.get('hero', {})
        self.photo, self.credit = None, ''
        if hero.get('photo'):
            ph, info = commons_photo(hero['photo'], hero.get('allow_sa', False))
            if ph is None:
                print(f'[story] photo {hero["photo"]} not used: {info}', file=sys.stderr)
            else:
                self.photo, self.credit = self._grade(ph), info
        self.clip = None
        if hero.get('scene3d') is not None:
            self.clip = Clip3D(os.path.join(os.environ.get('SH_REELS_3D', 'out/_3d'), spec['id']), hero.get('start', 0.3))
            if not self.clip.frames:
                raise SystemExit(f"[story] {spec['id']}: no 3D clip frames found; run reels/capture3d.cjs first")
        self.figure = hero.get('figure', 'batter' if self.photo is None and self.clip is None else None)
        self.number = hero.get('number', '')
        kicker = spec.get('kicker', 'ON THIS DAY')
        kt = text_img(kicker, 'oswald', 40, (10, 10, 14), max_w=0, weight='SemiBold')
        self.kick = rrect((kt.width + 50, 70), 12, self.c2)
        self.kick.alpha_composite(kt, (25, (70 - kt.height) // 2))
        self.date = text_img(spec.get('date_label', ''), 'oswald', 44, WHITE, max_w=0, weight='Medium')
        self.name = text_img(spec.get('name', '').upper(), 'anton', 104, WHITE, max_w=1000, spacing=1.0, shadow=4)
        self.team = text_img(spec.get('team', ''), 'oswald', 44, self.c2, max_w=0, weight='SemiBold')
        st = spec.get('stat', {})
        self.stat = st
        self.stat_label = text_img(st.get('label', ''), 'oswald', 44, WHITE, max_w=0, weight='SemiBold')
        self.facts = [text_img(f, 'sans', 40, WHITE, max_w=900, weight='SemiBold', spacing=1.15) for f in spec.get('facts', [])]
        self.creditimg = text_img(self.credit, 'sans', 24, (220, 220, 230), max_w=980) if self.credit else None
        # act timeline from lines
        self.acts = [(ln['start'], ln.get('act')) for ln in lines if ln.get('act')]

    def _grade(self, im):
        # cover-fit into the hero area (1080x1100), gentle grade toward the team colour
        tw, th = W, 1300
        s = max(tw / im.width, th / im.height) * 1.08
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
        tint = Image.new('RGB', im.size, mix(self.c1, (0, 0, 0), 0.4))
        return Image.blend(im, tint, 0.12)

    def pose_at(self, t):
        kind = self.figure
        poses = BAT_POSES if kind == 'batter' else BOWL_POSES
        act, t0 = ('stance' if kind == 'batter' else 'runup'), 0.0
        for st, a in self.acts:
            if t >= st - 0.1:
                act, t0 = a, st - 0.1
        seq = ACT_SEQ.get(act, ACT_SEQ['stance'])
        el = tt = t - t0
        prev = seq[0][0]
        for pose, dur in seq:
            if tt <= dur:
                p = ease_in_out(tt / dur) if dur < 5 else 1
                return _lerp_pose(poses[prev], poses[pose], p), act, el
            tt -= dur
            prev = pose
        return poses[seq[-1][0]], act, el

    def frame(self, t):
        im = self.bg.copy()
        d = ImageDraw.Draw(im)
        # floodlight beams sweeping slowly
        beams = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        bd = ImageDraw.Draw(beams)
        for i, bx in enumerate((120, 960)):
            sw = math.sin(t * 0.6 + i * 2) * 120
            bd.polygon([(bx, 0), (bx + 40, 0), (540 + sw + 260, 1300), (540 + sw - 260, 1300)], fill=(255, 255, 240, 18))
        im.alpha_composite(beams.filter(ImageFilter.GaussianBlur(20)))
        if self.clip is not None:
            self.clip.draw(im, t, self.c2)
        elif self.photo is not None:
            p = t / max(1.0, self.total)
            ph = self.photo
            x = int((ph.width - W) * (0.5 + 0.3 * math.sin(p * 2.2)))
            y = int((ph.height - 1300) * (0.2 + 0.3 * p))
            crop = ph.crop((x, y, x + W, y + 1300))
            mask = Image.new('L', (W, 1300), 255)
            md = ImageDraw.Draw(mask)
            for i in range(260):
                md.line([(0, 1300 - 260 + i), (W, 1300 - 260 + i)], fill=int(255 * (1 - i / 260)))
            im.paste(crop, (0, 0), mask)
        else:
            # pitch strip + animated player
            d.polygon([(400, 1150), (680, 1150), (800, 1270), (280, 1270)], fill=(150, 118, 70))
            pose, act, tt = self.pose_at(t)
            bob = math.sin(t * 3) * 3 if act in ('stance', 'runup') else 0
            pl = draw_player(pose, self.figure, self.c1, self.c2, self.number, bob)
            sc = 1.45
            pl = pl.resize((int(600 * sc), int(900 * sc)), Image.BILINEAR)
            sh = Image.new('RGBA', (500, 60), (0, 0, 0, 0))
            ImageDraw.Draw(sh).ellipse((0, 0, 499, 59), fill=(0, 0, 0, 120))
            im.alpha_composite(sh, (290, 1200))
            im.alpha_composite(pl, (W // 2 - pl.width // 2 - 90, 1410 - pl.height))
            # the ball after the shot / delivery
            if act in ('drive', 'six') and 1.25 < tt < 2.6:
                q = (tt - 1.25) / 1.35
                bx = 660 + q * 620
                by = (760 - q * 900 + q * q * 260) if act == 'six' else (800 + q * 260)
                d.ellipse((bx - 16, by - 16, bx + 16, by + 16), fill=(205, 20, 30))
                for k in range(1, 6):
                    d.ellipse((bx - k * 26 - 10, by + k * (20 if act == 'six' else -6) - 10, bx - k * 26 + 10, by + k * (20 if act == 'six' else -6) + 10),
                              fill=(255, 255, 255, 30))
        # top bar
        self.small_logo(im, x=40, y=40, width=190)
        paste(im, self.kick, W - 40, 40, alpha=prog(t, .1, .3), anchor='rt')
        paste(im, self.date, W - 40, 126, alpha=prog(t, .3, .3), anchor='rt')
        # name plate
        ns = self.beat_start('name') or 0.6
        a = ease_out(prog(t, ns - .2, .45))
        plate_y = 1300
        d.rectangle((0, plate_y, int(W * a), plate_y + 12), fill=self.c2)
        paste(im, self.name, 50 - (1 - a) * 80, plate_y + 30, alpha=a)
        paste(im, self.team, 54, plate_y + 40 + self.name.height, alpha=prog(t, ns + .2, .4))
        # big stat counting up
        ss = self.beat_start('stat')
        if ss is not None and self.stat.get('value') is not None and t > ss - .3:
            q = ease_out(prog(t, ss - .3, 1.2))
            val = int(round(float(self.stat['value']) * q))
            txt = f'{val}{self.stat.get("suffix", "") if q >= 1 else ""}'
            num = text_img(txt, 'anton', 230, self.c2, max_w=0, shadow=5)
            pop = 1 + 0.08 * math.sin(math.pi * prog(t, ss + .9, .3))
            paste(im, num, W - 44, 196, alpha=prog(t, ss - .3, .2), scale=pop, anchor='rt')
            paste(im, self.stat_label, W - 50, 196 + int(num.height * 0.82), alpha=prog(t, ss, .3), anchor='rt')
        # facts: the latest one only, so it never collides with the caption
        y = plate_y + 56 + self.name.height + self.team.height
        cur = None
        for i, f in enumerate(self.facts[:4]):
            s0 = self.beat_start(f'fact{i}')
            if s0 is not None and t >= s0 - .2:
                cur = (f, s0)
        if cur is not None:
            f, s0 = cur
            fa = ease_out(prog(t, s0 - .2, .35))
            d.rectangle((50, y + 8, 58, y + f.height - 4), fill=self.c2)
            paste(im, f, 76 + (1 - fa) * 30, y, alpha=fa)
        if self.creditimg is not None:
            paste(im, self.creditimg, 40, plate_y - 40, alpha=0.85)
        self.caption(im, t)
        self.outro(im, t, mix(self.c1, (0, 0, 0), 0.3), (6, 8, 16), self.c2)
        return im.convert('RGB')

    def caption(self, im, t):
        ln = self.current(t)
        if not ln or t > self.total - OUTRO:
            return
        a = prog(t, ln['start'] - .15, .22) * (1 - prog(t, ln['end'] + .1, .2))
        if a <= 0:
            return
        tx = text_img(ln['text'], script_font(self.lang), 44, WHITE, max_w=900,
                      align='center', weight='SemiBold', lang=self.lang, spacing=1.18)
        box = rrect((tx.width + 60, tx.height + 40), 20, (0, 0, 0, 200))
        box.alpha_composite(tx, (30, 18))
        paste(im, box, W // 2, 1815 - tx.height // 2, alpha=a, anchor='ct')
