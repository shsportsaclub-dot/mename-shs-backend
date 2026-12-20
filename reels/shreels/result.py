"""'Scoreline': the match-result reel. Team colours split the screen on a slant, the two official team logos
fly in, the best-known player of each side stands behind his logo, both innings count up on a glass scoreboard,
then the winner's name stamps down on a gold ribbon with a burst of confetti. One look, one set of colours."""
import math
import os
import random
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw, ImageFilter

from .core import (GOLD, H, INK, REPO, RED, W, WHITE, clamp, ease_back, ease_in_out, ease_out, hexc, lerp, logo,
                   paste, prog, rrect, script_font, text_img, crest)
from .templates import OUTRO, Base

API = os.environ.get('SH_API', 'https://scoring-heroes-api.onrender.com')
CACHE = os.path.expanduser('~/.cache/sh-reels/pics')


def _team_logo(t, size):
    f = t.get('logo')
    if f:
        p = os.path.join(REPO, 'public', 'logos', os.path.basename(f))
        if os.path.exists(p):
            im = Image.open(p).convert('RGBA')
            im.thumbnail((size, size), Image.LANCZOS)
            return im
    return crest(t.get('short', 'T')[:4], size, hexc(t.get('c1', '#1f4fd1')), hexc(t.get('c2', '#0b2a6b')))


def _photo(name, size):
    """Licensed player picture from the app's photo agent; None when there is none."""
    if not name:
        return None
    os.makedirs(CACHE, exist_ok=True)
    fp = os.path.join(CACHE, ''.join(c for c in name.lower() if c.isalnum()) + '.img')
    if not os.path.exists(fp):
        try:
            with urllib.request.urlopen(API + '/api/player-pic?name=' + urllib.parse.quote(name), timeout=40) as r:
                if r.status != 200:
                    return None
                open(fp, 'wb').write(r.read())
        except Exception:
            return None
    try:
        im = Image.open(fp).convert('RGB')
    except Exception:
        return None
    s = min(im.size)
    im = im.crop(((im.width - s) // 2, 0, (im.width - s) // 2 + s, s)).resize((size, size), Image.LANCZOS)
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new('RGBA', (size + 24, size + 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    d.ellipse((0, 0, size + 23, size + 23), fill=GOLD + (255,))
    d.ellipse((6, 6, size + 17, size + 17), fill=WHITE + (255,))
    out.paste(im, (12, 12), m)
    return out


class Result(Base):
    style = 'result'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.T = spec['teams'][:2]
        self.win = spec.get('winner', -1)
        ca, cb = hexc(self.T[0].get('c1', '#1f4fd1')), hexc(self.T[1].get('c1', '#c8102e'))
        self.ca, self.cb = ca, cb
        bg = Image.new('RGBA', (W, H), (6, 10, 26, 255))
        d = ImageDraw.Draw(bg)
        d.polygon([(0, 0), (W, 0), (W, 520), (0, 980)], fill=ca + (255,))
        d.polygon([(0, 980), (W, 520), (W, H), (0, H)], fill=cb + (255,))
        shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(shade)
        for i in range(H):
            sd.line([(0, i), (W, i)], fill=(0, 0, 0, int(70 + 120 * abs(i - 760) / H)))
        bg.alpha_composite(shade)
        rays = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        rd = ImageDraw.Draw(rays)
        for k in range(16):
            a = k * math.pi / 8
            rd.polygon([(W // 2, 760), (W // 2 + 1600 * math.cos(a), 760 + 1600 * math.sin(a)), (W // 2 + 1600 * math.cos(a + .09), 760 + 1600 * math.sin(a + .09))], fill=(255, 255, 255, 14))
        self.rays = rays.filter(ImageFilter.GaussianBlur(3))
        self.bg = bg
        lg = spec.get('league')
        self.league = None
        if not lg and spec.get('league_url'):
            try:
                import base64, json
                with urllib.request.urlopen(API + spec['league_url'], timeout=40) as r:
                    data = json.loads(r.read().decode())
                os.makedirs(CACHE, exist_ok=True)
                lp = os.path.join(CACHE, 'league-' + spec['league_url'].split('=')[-1] + '.png')
                open(lp, 'wb').write(base64.b64decode(data['png'].split(',', 1)[1]))
                self.league = Image.open(lp).convert('RGBA')
                self.league.thumbnail((210, 210), Image.LANCZOS)
            except Exception:
                self.league = None
        if lg and os.path.exists(os.path.join(REPO, 'public', 'logos', os.path.basename(lg))):
            self.league = Image.open(os.path.join(REPO, 'public', 'logos', os.path.basename(lg))).convert('RGBA')
            self.league.thumbnail((210, 210), Image.LANCZOS)
        self.kick = text_img(spec.get('kicker', 'MATCH RESULT'), 'oswald', 50, GOLD, max_w=0, weight='SemiBold', shadow=3)
        self.logos = [_team_logo(t, 290) for t in self.T]
        self.pics = [_photo(t.get('star'), 250) for t in self.T]
        self.stars = [text_img(t.get('star', '').upper(), 'oswald', 34, WHITE, max_w=0, weight='SemiBold', shadow=3) if t.get('star') else None for t in self.T]
        self.vs = text_img('VS', 'anton', 130, WHITE, max_w=0, stroke=5, stroke_fill=INK)
        rows = []
        for i, t in enumerate(self.T):
            nm = text_img(t.get('name', '').upper(), 'anton', 58, WHITE, max_w=560)
            ov = text_img(f"({t['overs']} ov)" if t.get('overs') else '', 'oswald', 38, (200, 210, 240), max_w=0, weight='Medium')
            rows.append((nm, ov))
        self.rows = rows
        self.mini = [_team_logo(t, 110) for t in self.T]
        res = spec.get('result', '')
        self.ribbon_txt = text_img(res.upper(), 'anton', 66, INK, max_w=940, align='center', spacing=1.0)
        self.meta = text_img('  •  '.join(x for x in [spec.get('series', ''), spec.get('venue', '')] if x)[:70], 'oswald', 36, (225, 230, 250), max_w=980, align='center', weight='Medium')
        rnd = random.Random(7)
        self.conf = [(rnd.uniform(0, W), rnd.uniform(-300, 0), rnd.uniform(-160, 160), rnd.uniform(300, 700), rnd.choice([GOLD, WHITE, ca, cb, RED]), rnd.uniform(0, 6.28)) for _ in range(140)]
        self.t_score = self.beat_start('score') or 3.0
        self.t_win = self.beat_start('win') or (self.total - OUTRO - 4)

    def num(self, i, t):
        sc = self.T[i].get('runs')
        if sc is None:
            return None
        p = ease_out(prog(t, self.t_score + i * .8, 1.3))
        txt = f"{int(round(sc * p))}/{self.T[i].get('wkts', 0)}" if p < 1 else f"{sc}/{self.T[i].get('wkts', 0)}"
        return text_img(txt, 'anton', 104, WHITE, max_w=0, shadow=4)

    def frame(self, t):
        im = self.bg.copy()
        rot = self.rays.rotate(t * 6, center=(W // 2, 760))
        im.alpha_composite(rot)
        d = ImageDraw.Draw(im)
        self.small_logo(im, 40, 48, 240)
        if self.league:
            paste(im, self.league, W - 50 - self.league.width, 30, alpha=ease_out(prog(t, .2, .5)))
        paste(im, self.kick, W // 2, 215, alpha=prog(t, .3, .4), anchor='ct')
        won = t >= self.t_win
        # players behind their logos, logos fly in from the sides
        for i in (0, 1):
            q = ease_back(prog(t, .4 + i * .25, .8))
            x = lerp(-420 if i == 0 else W + 420, 270 if i == 0 else W - 270, clamp(q))
            y = 800 if self.pics[i] is not None else 640
            dim = .45 if (won and self.win in (0, 1) and self.win != i) else 1.0
            if self.pics[i] is not None:
                px = x + (-30 if i == 0 else 30)
                paste(im, self.pics[i], px, 470, alpha=clamp(q) * dim, anchor='cc')
                if self.stars[i] is not None:
                    paste(im, self.stars[i], px, 612, alpha=clamp(prog(t, 1.2, .4)) * dim, anchor='ct')
            ly = y
            pulse = 1 + (.06 * math.sin(t * 7) if won and self.win == i else 0)
            paste(im, self.logos[i], x, ly, alpha=clamp(q) * dim, scale=pulse, anchor='cc')
        v = prog(t, 1.1, .35)
        paste(im, self.vs, W // 2, 800 if any(p is not None for p in self.pics) else 640, alpha=v * (0.35 if won else 1), scale=1.5 - .5 * ease_out(v), anchor='cc')
        # glass scoreboard
        top = 1050
        a = ease_out(prog(t, self.t_score - .4, .5))
        if a > 0:
            board = rrect((980, 330), 34, (8, 14, 40, 200), outline=(255, 255, 255, 70), width=3)
            paste(im, board, W // 2, top + (1 - a) * 60, alpha=a, anchor='ct')
            for i in (0, 1):
                y = top + 22 + i * 152 + (1 - a) * 60
                hl = won and self.win == i
                if hl:
                    d.rounded_rectangle((W // 2 - 478, y - 6, W // 2 + 478, y + 136), 26, fill=GOLD + (60,))
                paste(im, self.mini[i], 70, y + 8, alpha=a)
                nm, ov = self.rows[i]
                paste(im, nm, 200, y + 12, alpha=a)
                paste(im, ov, 200, y + 82, alpha=a)
                n = self.num(i, t)
                if n is not None:
                    paste(im, n, W - 70, y + 10, alpha=a * prog(t, self.t_score + i * .8, .2), anchor='rt')
        # winner ribbon + confetti
        if won:
            p = ease_back(prog(t, self.t_win, .55))
            rb = rrect((1000, self.ribbon_txt.height + 70), 24, GOLD)
            rb.alpha_composite(self.ribbon_txt, ((1000 - self.ribbon_txt.width) // 2, 35))
            paste(im, rb, W // 2, 1405, alpha=clamp(p * 1.5), scale=lerp(1.6, 1.0, clamp(p)), anchor='ct')
            ct = t - self.t_win
            for x0, y0, vx, vy, c, ph in self.conf:
                x = x0 + vx * ct
                y = y0 + vy * ct + 120 * ct * ct
                if 0 <= y < H:
                    s = 9 + 5 * math.sin(ph + ct * 9)
                    d.rectangle((x, y, x + 14, y + s), fill=c + (230,))
        paste(im, self.meta, W // 2, 985, alpha=prog(t, 1.6, .5), anchor='ct')
        self.caption(im, t)
        d.rectangle((0, H - 30, W, H), fill=RED + (255,))
        self.outro(im, t, (12, 20, 60), (5, 10, 30), GOLD)
        return im.convert('RGB')

    def caption(self, im, t):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 46, INK, max_w=900, weight='SemiBold', lang=self.lang, spacing=1.2)
        box = rrect((tx.width + 60, tx.height + 40), 26, (255, 255, 255, 236))
        box.alpha_composite(tx, (30, 18))
        paste(im, box, W // 2, 1770 - box.height + (1 - a) * 18, alpha=a, anchor='ct')
