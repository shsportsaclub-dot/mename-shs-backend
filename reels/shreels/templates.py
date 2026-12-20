"""Five reel looks. Each one has its own background, motion and type, so no two reels
look like reskins of each other. Within one reel the colours never change.

    news    "Pulse"       navy + red light streaks, headline wipe, fact chips
    record  "Gold Vault"  black + gold rays, counting number, laurel
    top3    "Countdown"   teal equaliser bars, 3-2-1 cards that stack away
    module  "Feature Drop" brand navy-to-red, phone mock-up of the app screen
    promo   "Kinetic"     split navy/red, word-by-word type in the day's language
"""
import math
import random

from PIL import Image, ImageDraw, ImageFilter

from .core import (FPS, GOLD, H, INK, NAVY, NAVY_D, RED, W, WHITE, clamp, crest, ease_back, ease_in_out,
                   ease_out, font, glow, hexc, hgrad, icon, lerp, logo, mascot, mix, overlay, paste, prog, rrect,
                   script_font, text_img, vgrad)

OUTRO = 2.6  # seconds of brand end card on every reel


class Base:
    style = 'news'

    def __init__(self, spec, lines, total):
        self.spec = spec
        self.lines = lines  # [{'start','end','text','beat'}]
        self.total = total
        self.lang = spec.get('lang', 'en')
        self.handle = spec.get('handle', '@shsportsclub.')

    # current spoken line and its local progress
    def current(self, t):
        cur = None
        for ln in self.lines:
            if ln['start'] - 0.15 <= t:
                cur = ln
        return cur

    def beat_at(self, t):
        cur = self.current(t)
        return cur.get('beat') if cur else None

    def beat_start(self, beat):
        for ln in self.lines:
            if ln.get('beat') == beat:
                return ln['start']
        return None

    def frame(self, t):
        raise NotImplementedError

    # ---- shared end card (each look passes its own colours) ----
    def outro(self, im, t, c1, c2, accent):
        t0 = self.total - OUTRO
        if t < t0 - 0.4:
            return
        p = ease_in_out(prog(t, t0 - 0.4, 0.55))
        # iris wipe: a circle grows from the centre
        r = int(p * 1300)
        mask = Image.new('L', (W, H), 0)
        ImageDraw.Draw(mask).ellipse((W // 2 - r, H // 2 - r, W // 2 + r, H // 2 + r), fill=255)
        card = vgrad((W, H), c1, c2)
        d = ImageDraw.Draw(card)
        for i in range(14):
            y = (i * 160 + int(t * 120)) % (H + 200) - 100
            d.line([(0, y), (W, y - 300)], fill=accent + (40,), width=6)
        q = ease_back(prog(t, t0 - 0.05, 0.6))
        paste(card, logo(700), W // 2, 640, alpha=clamp(q), scale=0.6 + 0.4 * clamp(q), anchor='cc')
        sub = self.spec.get('outro_line') or 'Scoring Heroes  |  Free to join'
        paste(card, text_img(sub, script_font(self.lang) if self.lang != 'en' else 'oswald', 58, WHITE, max_w=940, align='center', lang=self.lang),
              W // 2, 900, alpha=prog(t, t0 + 0.25, 0.4), anchor='ct')
        btn = rrect((560, 120), 60, RED)
        bt = text_img('SUBSCRIBE  ' + self.handle, 'oswald', 44, WHITE, max_w=0)
        btn.alpha_composite(bt, ((560 - bt.width) // 2, (120 - bt.height) // 2))
        pulse = 1 + 0.04 * math.sin(t * 8)
        paste(card, btn, W // 2, 1110, alpha=prog(t, t0 + 0.5, 0.4), scale=pulse, anchor='cc')
        im.paste(card, (0, 0), mask)

    def small_logo(self, im, x=46, y=60, width=250, alpha=1.0):
        paste(im, logo(width), x, y, alpha=alpha)


# =====================================================================
class News(Base):
    """'Pulse': deep navy, sliding red/blue light streaks, headline wipe, fact chips."""
    style = 'news'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.bg = vgrad((W, H), (12, 34, 98), NAVY_D)
        dots = overlay()
        d = ImageDraw.Draw(dots)
        for y in range(0, H, 48):
            for x in range(0, W, 48):
                d.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(255, 255, 255, 50))
        self.bg.alpha_composite(dots)
        rnd = random.Random(4)
        self.streaks = [(rnd.uniform(0, 1), rnd.uniform(60, 200), rnd.choice([RED, (40, 110, 255)]), rnd.uniform(.4, 1.1)) for _ in range(9)]
        self.kicker = text_img(spec.get('kicker', 'SPORTS'), 'oswald', 46, GOLD, max_w=0, weight='SemiBold')
        self.head = text_img(spec['headline'], 'anton', 98, WHITE, max_w=960, spacing=1.06, shadow=4)
        bar = rrect((420, 78), 39, RED)
        lt = text_img('SH SPORTS NEWS', 'oswald', 42, WHITE, max_w=0)
        bar.alpha_composite(lt, (70, (78 - lt.height) // 2))
        self.bar = bar
        self.date = text_img(spec.get('date_label', ''), 'oswald', 40, (210, 220, 255), max_w=0, weight='Medium')
        self.chips = []
        for k, v in spec.get('chips', []):
            kt = text_img(k, 'oswald', 30, GOLD, max_w=0, weight='SemiBold')
            vt = text_img(v, 'oswald', 46, WHITE, max_w=0, weight='SemiBold')
            w = max(kt.width, vt.width) + 56
            c = rrect((w, 132), 22, (255, 255, 255, 34), outline=(255, 255, 255, 90), width=2)
            c.alpha_composite(kt, (28, 14))
            c.alpha_composite(vt, (28, 54))
            self.chips.append(c)
        em = spec.get('emblem', {})
        self.em = em
        if em.get('kind') == 'versus':
            self.ca = crest(em['a'], 300, hexc(em.get('ca', '#1f4fd1')), hexc(em.get('ca2', '#0b2a6b')))
            self.cb = crest(em['b'], 300, hexc(em.get('cb', '#0b3d91')), hexc(em.get('cb2', '#f5b301')))
            self.vs = text_img('VS', 'anton', 120, GOLD, max_w=0, stroke=4, stroke_fill=INK)
        else:
            self.ic = icon(em.get('icon', 'cricket'), 330, WHITE, bg=(255, 255, 255, 30))
        self.head_h = self.head.height

    def frame(self, t):
        im = self.bg.copy()
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for x0, wdt, col, sp in self.streaks:
            x = ((x0 + t * sp * 0.25) % 1.4 - 0.2) * W
            d.polygon([(x, 0), (x + wdt, 0), (x + wdt - 700, H), (x - 700, H)], fill=col + (38,))
        im.alpha_composite(ov)
        self.small_logo(im)
        p = ease_out(prog(t, 0.1, .5))
        paste(im, self.bar, lerp(-440, 60, p), 210)
        blink = 0.35 + 0.65 * (math.sin(t * 6) > 0)
        d2 = ImageDraw.Draw(im)
        bx = lerp(-440, 60, p) + 38
        d2.ellipse((bx - 13, 249 - 13, bx + 13, 249 + 13), fill=(255, 255, 255, int(255 * blink)))
        paste(im, self.date, W - 60, 228, alpha=p, anchor='rt')
        # kicker + headline wipe
        paste(im, self.kicker, 60, 345, alpha=prog(t, .3, .4))
        wp = ease_in_out(prog(t, .35, .7))
        if wp > 0:
            hw = int(self.head.width * wp)
            if hw > 2:
                crop = self.head.crop((0, 0, hw, self.head.height))
                paste(im, crop, 56, 410)
            d2.rectangle((56 + hw - 10, 410, 56 + hw, 410 + self.head.height), fill=RED + (255,)) if wp < 1 else None
        y_em = 430 + self.head_h + 40
        # emblem
        if self.em.get('kind') == 'versus':
            q = ease_back(prog(t, .9, .7))
            paste(im, self.ca, lerp(-320, 70, clamp(q)), y_em)
            paste(im, self.cb, lerp(W + 20, W - 370, clamp(q)), y_em)
            v = prog(t, 1.4, .35)
            paste(im, self.vs, W // 2, y_em + 150, alpha=v, scale=1.6 - .6 * ease_out(v) + 0.03 * math.sin(t * 5), anchor='cc')
        else:
            q = ease_back(prog(t, .9, .7))
            paste(im, glow(self.ic, 30, (255, 255, 255, 120)), W // 2, y_em + 165, alpha=clamp(q) * .6, anchor='cc')
            paste(im, self.ic, W // 2, y_em + 165, alpha=clamp(q), scale=.7 + .3 * clamp(q), anchor='cc')
            d2.arc((W // 2 - 200, y_em - 35, W // 2 + 200, y_em + 365), int(t * 160) % 360, int(t * 160) % 360 + 110, fill=RED + (255,), width=8)
        # chips: chip i shows from the line whose beat == 'chip{i}' (or staggered after the headline)
        y_c = y_em + 380
        x = 60
        row_y = y_c
        for i, c in enumerate(self.chips):
            st = self.beat_start(f'chip{i}')
            st = st if st is not None else 1.6 + i * .5
            a = ease_out(prog(t, st, .45))
            if x + c.width > W - 60:
                x, row_y = 60, row_y + 150
            paste(im, c, x, row_y + (1 - a) * 40, alpha=a)
            x += c.width + 22
        self.caption(im, t, max(row_y + 170, 1360))
        # bottom crawl band (decorative)
        d2.rectangle((0, H - 36, W, H), fill=RED + (255,))
        self.outro(im, t, (12, 34, 98), NAVY_D, RED)
        return im.convert('RGB')

    def caption(self, im, t, y):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 50, INK, max_w=900, weight='SemiBold', lang=self.lang, spacing=1.2)
        box = rrect((tx.width + 60, tx.height + 44), 26, (255, 255, 255, 236))
        box.alpha_composite(tx, (30, 20))
        ImageDraw.Draw(box).rectangle((0, 18, 8, box.height - 18), fill=RED)
        paste(im, box, 60, y + (1 - a) * 18, alpha=a)


# =====================================================================
class Record(Base):
    """'Gold Vault': black, rotating gold rays, counting number, laurel arcs."""
    style = 'record'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        S = 2400
        rays = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(rays)
        for i in range(36):
            a0 = math.radians(i * 10)
            a1 = math.radians(i * 10 + 4)
            c = S / 2
            d.polygon([(c, c), (c + S * math.cos(a0), c + S * math.sin(a0)), (c + S * math.cos(a1), c + S * math.sin(a1))], fill=GOLD + (22,))
        self.rays = rays.filter(ImageFilter.GaussianBlur(6))
        self.bg = vgrad((W, H), (18, 14, 4), (0, 0, 0))
        self.title = text_img(spec.get('title', 'ALL-TIME RECORD'), 'oswald', 64, GOLD, max_w=980, align='center')
        self.suffix = spec.get('suffix', '')
        self.num = int(spec['number'])
        self.label = text_img(spec['label'], 'oswald', 64, WHITE, max_w=960, align='center')
        self.name = text_img(spec['name'], 'anton', 104, WHITE, max_w=980, align='center', shadow=4)
        self.tag = text_img(spec.get('tag', ''), 'oswald', 46, GOLD, max_w=980, align='center', weight='Medium')
        self.facts = []
        for f in spec.get('facts', []):
            tx = text_img(f, 'sans', 44, WHITE, max_w=840, weight='SemiBold')
            r = rrect((940, tx.height + 44), 18, (40, 30, 0, 200), outline=GOLD, width=3)
            r.alpha_composite(tx, (70, 22))
            ImageDraw.Draw(r).ellipse((26, r.height // 2 - 11, 48, r.height // 2 + 11), fill=GOLD)
            self.facts.append(r)
        rnd = random.Random(9)
        self.sparks = [(rnd.uniform(0, W), rnd.uniform(0, H), rnd.uniform(.5, 2), rnd.uniform(0, 6.28)) for _ in range(70)]
        self.num_cache = {}

    def number_img(self, n):
        if n not in self.num_cache:
            s = f'{n:,}' + (self.suffix if n == self.num else '')
            t = text_img(s, 'anton', 360, WHITE, max_w=0)
            g = vgrad(t.size, (255, 230, 140), (200, 130, 0))
            g.putalpha(t.getchannel('A'))
            self.num_cache[n] = g
        return self.num_cache[n]

    def frame(self, t):
        im = self.bg.copy()
        rot = self.rays.rotate(t * 8, resample=Image.BILINEAR)
        paste(im, rot, W // 2, 760, anchor='cc')
        ov = overlay()
        d = ImageDraw.Draw(ov)
        for x, y, s, ph in self.sparks:
            a = int(120 + 120 * math.sin(t * s * 2 + ph))
            yy = (y - t * 30 * s) % H
            d.ellipse((x - 3, yy - 3, x + 3, yy + 3), fill=(255, 220, 120, max(0, a)))
        im.alpha_composite(ov)
        d = ImageDraw.Draw(im)
        self.small_logo(im, alpha=.95)
        p = ease_out(prog(t, .1, .6))
        paste(im, self.title, W // 2, 230 - (1 - p) * 40, alpha=p, anchor='ct')
        # laurel arcs around the number
        lp = ease_in_out(prog(t, .3, 1.2))
        cx, cy, R = W // 2, 640, 310
        for side in (-1, 1):
            for k in range(8):
                if k / 8 > lp:
                    break
                ang = math.radians(152 + k * 15) if side < 0 else math.radians(28 - k * 15)
                x = cx + R * math.cos(ang)
                y = cy + R * math.sin(ang) * 1.05
                d.ellipse((x - 24, y - 12, x + 24, y + 12), fill=GOLD + (230,))
        # count-up 0 -> number
        cp = ease_out(prog(t, .5, 2.2))
        n = int(round(self.num * cp))
        ni = self.number_img(n)
        pop = 1 + 0.08 * math.exp(-max(0, t - 2.7) * 6) * (t > 2.7)
        paste(im, glow(ni, 26, (255, 200, 60, 255)), W // 2, 640, alpha=.45, anchor='cc')
        paste(im, ni, W // 2, 640, scale=pop, anchor='cc')
        # sheen sweep across the number once it lands
        sp = prog(t, 2.8, .8)
        if 0 < sp < 1:
            sx = int(lerp(W // 2 - ni.width // 2 - 200, W // 2 + ni.width // 2, sp))
            sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(sh).polygon([(sx, 440), (sx + 70, 440), (sx - 10, 840), (sx - 80, 840)], fill=(255, 255, 255, 110))
            im.alpha_composite(sh)
        paste(im, self.label, W // 2, 850, alpha=prog(t, 1.2, .5), anchor='ct')
        # name reveal from the line marked beat 'name' (or at 3 s)
        st = self.beat_start('name') or 3.0
        a = ease_out(prog(t, st, .6))
        paste(im, self.name, W // 2, 950 + (1 - a) * 50, alpha=a, anchor='ct')
        paste(im, self.tag, W // 2, 950 + self.name.height + 6, alpha=prog(t, st + .3, .5), anchor='ct')
        y = 950 + self.name.height + self.tag.height + 40
        # facts swap in one at a time (one visible) to keep the frame calm
        shown = None
        for i, f in enumerate(self.facts):
            s = self.beat_start(f'fact{i}')
            if s is not None and t >= s - .2:
                shown = (i, s)
        if shown:
            i, s = shown
            a = ease_out(prog(t, s - .2, .4))
            paste(im, self.facts[i], W // 2, y + (1 - a) * 30, alpha=a, anchor='ct')
        self.caption(im, t)
        self.outro(im, t, (30, 22, 0), (0, 0, 0), GOLD)
        return im.convert('RGB')

    def caption(self, im, t):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 48, (255, 236, 170), max_w=940, align='center', weight='SemiBold', lang=self.lang, spacing=1.2)
        band = Image.new('RGBA', (W, tx.height + 50), (0, 0, 0, 170))
        band.alpha_composite(tx, ((W - tx.width) // 2, 25))
        ImageDraw.Draw(band).line([(140, 2), (W - 140, 2)], fill=GOLD, width=3)
        paste(im, band, 0, 1530, alpha=a)


# =====================================================================
class Top3(Base):
    """'Countdown': teal/charcoal, equaliser bars, giant 3-2-1 numerals and stacked cards."""
    style = 'top3'
    TEAL = (0, 196, 180)

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.bg = vgrad((W, H), (3, 40, 46), (10, 12, 18))
        self.title = text_img(spec.get('title', '3 BIG SPORTS STORIES'), 'anton', 120, WHITE, max_w=900, align='center', spacing=1.0)
        self.sub = text_img(spec.get('subtitle', ''), 'oswald', 48, self.TEAL, max_w=900, align='center', weight='Medium')
        self.items = spec['items']
        self.cards = []
        self.nums = []
        for k, it in enumerate(self.items):
            n = 3 - k
            num = text_img(str(n), 'anton', 420, self.TEAL, max_w=0)
            self.nums.append(num)
            tag = text_img(it.get('tag', '').upper(), 'oswald', 40, INK, max_w=0, weight='SemiBold')
            head = text_img(it['headline'], 'oswald', 64, WHITE, max_w=860, spacing=1.05)
            sub = text_img(it.get('sub', ''), 'sans', 36, (190, 235, 230), max_w=860, weight='Medium', spacing=1.25)
            ch = 60 + tag.height + 30 + head.height + 24 + sub.height + 60
            card = rrect((960, ch), 34, (18, 30, 36, 245), outline=self.TEAL, width=3)
            pill = rrect((tag.width + 44, tag.height + 18), 22, self.TEAL)
            pill.alpha_composite(tag, (22, 9))
            card.alpha_composite(pill, (50, 50))
            card.alpha_composite(head, (50, 60 + pill.height + 22))
            card.alpha_composite(sub, (50, 60 + pill.height + 22 + head.height + 20))
            ic = icon(it.get('icon', 'star'), 150, WHITE, bg=(0, 196, 180, 60))
            card.alpha_composite(ic, (960 - 190, 30))
            self.cards.append(card)

    def item_starts(self):
        return [self.beat_start(f'item{k}') for k in range(len(self.items))]

    def frame(self, t):
        im = self.bg.copy()
        ov = overlay()
        d = ImageDraw.Draw(ov)
        # equaliser bars along the bottom
        for i in range(18):
            hgt = 120 + 160 * abs(math.sin(t * (1.3 + i * .17) + i))
            x = 30 + i * 58
            d.rounded_rectangle((x, H - 40 - hgt, x + 36, H - 40), 10, fill=self.TEAL + (55,))
        im.alpha_composite(ov)
        d = ImageDraw.Draw(im)
        self.small_logo(im)
        starts = self.item_starts()
        # story progress segments
        for k in range(3):
            x0 = 60 + k * 330
            d.rounded_rectangle((x0, 190, x0 + 300, 202), 6, fill=(255, 255, 255, 60))
            s = starts[k] if k < len(starts) and starts[k] is not None else None
            if s is not None:
                e = starts[k + 1] if k + 1 < len(starts) and starts[k + 1] else self.total - OUTRO
                f = prog(t, s, max(.1, e - s))
                if f > 0:
                    d.rounded_rectangle((x0, 190, x0 + int(300 * f), 202), 6, fill=self.TEAL + (255,))
        first = starts[0] if starts and starts[0] is not None else 2.5
        # intro title
        if t < first + .4:
            a = ease_out(prog(t, .1, .5)) * (1 - prog(t, first - .3, .5))
            paste(im, self.title, W // 2, 560, alpha=a, scale=1.15 - .15 * ease_out(prog(t, .1, .6)), anchor='ct')
            paste(im, self.sub, W // 2, 560 + self.title.height + 20, alpha=a * prog(t, .5, .4), anchor='ct')
        # items
        for k in range(len(self.items)):
            s = starts[k]
            if s is None or t < s - .3:
                continue
            nxt = starts[k + 1] if k + 1 < len(starts) else None
            ent = ease_out(prog(t, s - .3, .55))
            leave = ease_in_out(prog(t, nxt - .35, .5)) if nxt else ease_in_out(prog(t, self.total - OUTRO - .4, .4))
            if leave >= 1:
                continue
            num = self.nums[k]
            paste(im, num, lerp(W + 50, 40, ent) - lerp(0, 600, leave), 160, alpha=.9 * (1 - leave))
            cy = 680 + (1 - ent) * 500 - leave * 900
            paste(im, self.cards[k], W // 2, int(cy), alpha=ent * (1 - leave), scale=1 - .1 * leave, anchor='ct')
        self.caption(im, t)
        self.outro(im, t, (3, 40, 46), (10, 12, 18), self.TEAL)
        return im.convert('RGB')

    def caption(self, im, t):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 48, WHITE, max_w=900, weight='SemiBold', lang=self.lang, spacing=1.2, shadow=3)
        y = 1470
        d = ImageDraw.Draw(im)
        d.rectangle((50, y, 58, y + tx.height), fill=self.TEAL + (int(255 * a),))
        paste(im, tx, 80, y, alpha=a)


# =====================================================================
class Module(Base):
    """'Feature Drop': brand navy->red gradient, phone mock-up of the module screen, callouts."""
    style = 'module'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.bg = hgrad((W, H), (10, 31, 110), (190, 20, 40))
        dk = vgrad((W, H), (0, 0, 0), (0, 0, 0))
        dk.putalpha(Image.linear_gradient('L').resize((W, H)).point(lambda v: int(v * .55)))
        self.bg.alpha_composite(dk)
        self.pill = self._pill('FEATURE OF THE DAY')
        self.name = text_img(spec['module'], 'anton', 112, WHITE, max_w=960, spacing=1.0, shadow=4)
        self.tagline = text_img(spec.get('tagline', ''), 'oswald', 46, (255, 225, 140), max_w=960, weight='Medium')
        self.bullets = []
        for b in spec.get('bullets', []):
            tx = text_img(b, 'sans', 34, INK, max_w=380, weight='Bold', spacing=1.1)
            card = rrect((440, tx.height + 36), 24, (255, 255, 255, 245))
            card.alpha_composite(tx, (40, 18))
            ImageDraw.Draw(card).rounded_rectangle((0, 0, 14, card.height), 7, fill=RED)
            self.bullets.append(card)
        self.phone_w, self.phone_h = 470, 940
        rnd = random.Random(2)
        self.bubbles = [(rnd.uniform(0, W), rnd.uniform(0, H), rnd.uniform(40, 140), rnd.uniform(.2, .6)) for _ in range(10)]

    def _pill(self, s):
        tx = text_img(s, 'oswald', 38, NAVY, max_w=0, weight='SemiBold')
        p = rrect((tx.width + 50, tx.height + 20), 30, GOLD)
        p.alpha_composite(tx, (25, 10))
        return p

    # ---- phone screens (drawn mock-ups of the app's own screens) ----
    def screen(self, t):
        w, h = self.phone_w - 36, self.phone_h - 36
        s = Image.new('RGBA', (w, h), (8, 14, 36, 255))
        d = ImageDraw.Draw(s)
        hdr = hgrad((w, 90), NAVY, RED)
        s.alpha_composite(hdr)
        paste(s, logo(150), 16, 22)
        ui = self.spec.get('ui', 'list')
        if ui == 'scoring':
            self._scoring(s, d, w, h, t)
        else:
            self._list(s, d, w, h, t)
        return s

    def _scoring(self, s, d, w, h, t):
        sc = self.spec.get('score', {})
        seq = sc.get('sequence', ['1', '4', '0', '6', 'W', '2'])
        step = 1.1
        n = clamp(int((t - 1.6) / step) + 1, 0, len(seq)) if t > 1.6 else 0
        n = int(n)
        runs, wk = sc.get('runs', 128), sc.get('wkts', 3)
        balls = sc.get('balls', 92)
        for b in seq[:n]:
            if b == 'W':
                wk += 1
            elif b.isdigit():
                runs += int(b)
            balls += 1
        ov = f'{balls // 6}.{balls % 6}'
        team = sc.get('team', 'SH XI')
        paste(s, text_img(team, 'oswald', 34, (180, 200, 255), max_w=0, weight='Medium'), 24, 110)
        big = text_img(f'{runs}/{wk}', 'anton', 120, WHITE, max_w=0)
        paste(s, big, 24, 150)
        paste(s, text_img(f'({ov} ov)', 'oswald', 40, GOLD, max_w=0), 40 + big.width, 210)
        # this over
        paste(s, text_img('THIS OVER', 'oswald', 26, (160, 170, 200), max_w=0), 24, 312)
        for i, b in enumerate(seq[:n][-6:]):
            x = 24 + i * 66
            col = RED if b == 'W' else (30, 140, 60) if b in ('4', '6') else (60, 70, 100)
            d.ellipse((x, 350, x + 56, 406), fill=col)
            bt = text_img(b, 'oswald', 30, WHITE, max_w=0)
            paste(s, bt, x + 28, 378, anchor='cc')
        # batter rows
        for i, (nm, rb) in enumerate(sc.get('batters', [['Batter A*', '45 (31)'], ['Batter B', '22 (18)']])):
            y = 440 + i * 64
            d.rounded_rectangle((16, y, w - 16, y + 54), 12, fill=(255, 255, 255, 18))
            paste(s, text_img(nm, 'sans', 30, WHITE, max_w=0, weight='SemiBold'), 32, y + 8)
            paste(s, text_img(rb, 'sans', 30, GOLD, max_w=0, weight='SemiBold'), w - 32, y + 8, anchor='rt')
        # keypad
        keys = ['0', '1', '2', '3', '4', '6', 'W', 'WD', 'NB']
        pressed = seq[n - 1] if n else None
        press_t = (t - 1.6) % step if n else 9
        for i, k in enumerate(keys):
            r, c = divmod(i, 3)
            x0 = 20 + c * ((w - 40) // 3)
            y0 = 600 + r * 92
            bw = (w - 40) // 3 - 12
            hot = (k == pressed and press_t < .45)
            fill = GOLD if hot else (RED if k == 'W' else (255, 255, 255, 30))
            d.rounded_rectangle((x0, y0, x0 + bw, y0 + 78), 16, fill=fill)
            kt = text_img(k, 'oswald', 38, INK if hot else WHITE, max_w=0)
            paste(s, kt, x0 + bw // 2, y0 + 39, anchor='cc')
        # finger tap ring
        if pressed and press_t < .45 and pressed in keys:
            i = keys.index(pressed)
            r, c = divmod(i, 3)
            x0 = 20 + c * ((w - 40) // 3) + ((w - 40) // 3 - 12) // 2
            y0 = 600 + r * 92 + 39
            rr = int(20 + 60 * press_t / .45)
            d.ellipse((x0 - rr, y0 - rr, x0 + rr, y0 + rr), outline=(255, 255, 255, int(255 * (1 - press_t / .45))), width=5)

    def _list(self, s, d, w, h, t):
        title = self.spec.get('screen_title', self.spec['module'])
        paste(s, text_img(title, 'oswald', 40, WHITE, max_w=w - 40), 24, 110)
        rows = self.spec.get('rows', [])
        for i, row in enumerate(rows[:8]):
            a = ease_out(prog(t, 1.2 + i * .35, .4))
            y = 180 + i * 92 + (1 - a) * 40
            card = rrect((w - 32, 78), 16, (255, 255, 255, 24))
            paste(card, text_img(row[0], 'sans', 30, WHITE, max_w=w - 200, weight='SemiBold'), 20, 18)
            if len(row) > 1:
                paste(card, text_img(row[1], 'oswald', 30, GOLD, max_w=0), w - 52, 20, anchor='rt')
            paste(s, card, 16, int(y), alpha=a)

    def frame(self, t):
        im = self.bg.copy()
        ov = overlay()
        d = ImageDraw.Draw(ov)
        for x, y, r, sp in self.bubbles:
            yy = (y - t * 40 * sp) % (H + 300) - 150
            d.ellipse((x - r, yy - r, x + r, yy + r), fill=(255, 255, 255, 16))
        im.alpha_composite(ov)
        self.small_logo(im)
        p = ease_out(prog(t, .1, .5))
        paste(im, self.pill, 60, 200 - (1 - p) * 30, alpha=p)
        paste(im, self.name, 60, 280, alpha=prog(t, .25, .4), scale=1.08 - .08 * ease_out(prog(t, .25, .5)))
        paste(im, self.tagline, 60, 290 + self.name.height, alpha=prog(t, .5, .4))
        # phone
        top = 300 + self.name.height + self.tagline.height + 40
        q = ease_back(prog(t, .6, .8))
        ph = rrect((self.phone_w, self.phone_h), 60, (6, 8, 16, 255), outline=(200, 205, 220), width=4)
        ph.alpha_composite(self.screen(t), (18, 18))
        ImageDraw.Draw(ph).rounded_rectangle((self.phone_w // 2 - 60, 26, self.phone_w // 2 + 60, 44), 9, fill=(0, 0, 0))
        scale = 0.86
        paste(im, glow(ph, 40, (255, 255, 255, 90)), 60 + int(self.phone_w * scale / 2), top + int(self.phone_h * scale / 2) + int((1 - q) * 300), alpha=.5 * clamp(q), scale=scale, anchor='cc')
        paste(im, ph, 60 + int(self.phone_w * scale / 2), top + int(self.phone_h * scale / 2) + int((1 - q) * 300), alpha=clamp(q), scale=scale, anchor='cc')
        # bullets on the right, one per beat 'b{i}'
        y = top + 30
        for i, b in enumerate(self.bullets):
            s = self.beat_start(f'b{i}')
            s = s if s is not None else 1.5 + i * 1.2
            a = ease_back(prog(t, s, .5))
            paste(im, b, 590 + (1 - clamp(a)) * 200, y, alpha=clamp(a))
            y += b.height + 16
        self.caption(im, t)
        self.outro(im, t, (10, 31, 110), (150, 16, 34), GOLD)
        return im.convert('RGB')

    def caption(self, im, t):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 46, WHITE, max_w=940, align='center', weight='SemiBold', lang=self.lang, spacing=1.2)
        box = rrect((tx.width + 50, tx.height + 36), 28, (5, 12, 40, 215))
        box.alpha_composite(tx, (25, 16))
        paste(im, box, W // 2, 1520, alpha=a, anchor='ct')


# =====================================================================
class Promo(Base):
    """'Kinetic': diagonal navy/red split that swings, words pop one by one, tiger mascot."""
    style = 'promo'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.fk = script_font(self.lang)
        self.lang_badge = text_img(spec.get('lang_name', ''), self.fk, 40, NAVY, max_w=0, weight='Bold', lang=self.lang)
        self.tiger = mascot('sh.webp', 520, part=spec.get('mascot_part', 1)) if spec.get('mascot', True) else None

    def frame(self, t):
        im = Image.new('RGBA', (W, H), NAVY + (255,))
        d = ImageDraw.Draw(im)
        sw = 220 * math.sin(t * .9)
        d.polygon([(0, H * .55 + sw), (W, H * .35 - sw), (W, H), (0, H)], fill=RED + (255,))
        # rings
        ov = overlay()
        od = ImageDraw.Draw(ov)
        for k in range(4):
            r = ((t * 220 + k * 260) % 1040)
            od.ellipse((W // 2 - r, 820 - r, W // 2 + r, 820 + r), outline=(255, 255, 255, int(70 * (1 - r / 1040))), width=4)
        im.alpha_composite(ov)
        self.small_logo(im)
        if self.lang_badge.width > 4:
            b = rrect((self.lang_badge.width + 44, self.lang_badge.height + 18), 26, GOLD)
            b.alpha_composite(self.lang_badge, (22, 9))
            paste(im, b, W - 60, 74, anchor='rt')
        cur = self.current(t)
        if cur and t < self.total - OUTRO:
            words = cur['text'].split()
            dur = max(.6, cur['end'] - cur['start'])
            per = min(.38, dur / max(1, len(words)))
            shown = [wd for i, wd in enumerate(words) if t >= cur['start'] + i * per - .1]
            # lay out shown words as wrapped centred lines; newest word pops
            txt = ' '.join(shown)
            big = text_img(txt, self.fk, 104 if len(cur['text']) < 60 else 88, WHITE, max_w=940, align='center', lang=self.lang, spacing=1.15, stroke=3, stroke_fill=INK, weight='Black')
            a = 1 - prog(t, cur['end'] + .05, .2)
            last = cur['start'] + (len(shown) - 1) * per
            pop = 1 + .06 * (1 - ease_out(prog(t, last, .25)))
            paste(im, big, W // 2, 640, alpha=a, scale=pop, anchor='cc')
        if self.tiger is not None:
            e = ease_back(prog(t, .6, .8))
            bob = 10 * math.sin(t * 3)
            paste(im, self.tiger, W // 2, int(1120 + (1 - clamp(e)) * 700 + bob), alpha=clamp(e), anchor='ct')
        self.outro(im, t, NAVY, (120, 10, 25), GOLD)
        return im.convert('RGB')


class OnThisDay(Base):
    """'Archive': cream newsprint, a calendar that rewinds the years, red ink stamp, column facts."""
    style = 'onthisday'
    PAPER = (243, 234, 214)
    INKC = (34, 28, 22)
    STAMP = (196, 30, 36)

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        rnd = random.Random(11)
        self.bg = Image.new('RGBA', (W, H), self.PAPER + (255,))
        d = ImageDraw.Draw(self.bg)
        for _ in range(9000):  # paper grain
            x, y = rnd.randrange(W), rnd.randrange(H)
            g = rnd.randrange(200, 232)
            d.point((x, y), fill=(g, g - 8, g - 26, 255))
        for y in range(330, H, 6):
            pass
        d.rectangle((40, 150, W - 40, 156), fill=self.INKC + (255,))
        d.rectangle((40, 164, W - 40, 166), fill=self.INKC + (255,))
        self.mast = text_img('ON THIS DAY', 'anton', 96, self.INKC, max_w=0)
        self.date = spec.get('day_label', '13 DECEMBER')
        self.year = int(spec.get('year', 2017))
        self.now = int(spec.get('now_year', 2026))
        self.head = text_img(spec['headline'], 'anton', 72, self.INKC, max_w=930, align='center', spacing=1.02)
        self.stamp = self._stamp(spec.get('stamp', ''))
        self.name = text_img(spec.get('name', ''), 'oswald', 60, self.STAMP, max_w=960, align='center')
        self.facts = [text_img(f, 'sans', 38, self.INKC, max_w=420, weight='SemiBold', spacing=1.15) for f in spec.get('facts', [])]
        self.reel_holes = [(x, 0) for x in range(0, W, 90)]

    def _stamp(self, txt):
        t = text_img(txt, 'anton', 180, self.STAMP, max_w=0)
        pad = 40
        im = Image.new('RGBA', (t.width + 2 * pad, t.height + 2 * pad), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((6, 6, im.width - 7, im.height - 7), 24, outline=self.STAMP + (255,), width=12)
        im.alpha_composite(t, (pad, pad - 10))
        # worn ink: knock out random specks
        rnd = random.Random(5)
        a = im.getchannel('A')
        ad = ImageDraw.Draw(a)
        for _ in range(500):
            x, y = rnd.randrange(im.width), rnd.randrange(im.height)
            ad.ellipse((x, y, x + rnd.randrange(2, 7), y + rnd.randrange(2, 7)), fill=0)
        im.putalpha(a)
        return im.rotate(-8, expand=True, resample=Image.BICUBIC)

    def frame(self, t):
        im = self.bg.copy()
        d = ImageDraw.Draw(im)
        # film strip edge running down the right side
        off = int(t * 140) % 90
        d.rectangle((W - 70, 0, W, H), fill=(30, 26, 22, 255))
        for y in range(-90 + off, H, 90):
            d.rounded_rectangle((W - 52, y, W - 18, y + 46), 8, fill=self.PAPER + (255,))
        self.small_logo(im, x=46, y=40, width=230)
        paste(im, self.mast, 40, 180, alpha=prog(t, .1, .4))
        # calendar block: date + rewinding year
        cal = rrect((360, 300), 26, (255, 252, 244, 255), outline=self.INKC, width=4)
        cd = ImageDraw.Draw(cal)
        cd.rounded_rectangle((0, 0, 359, 80), 26, fill=self.STAMP)
        cd.rectangle((0, 50, 359, 80), fill=self.STAMP)
        dl = text_img(self.date, 'oswald', 40, (255, 255, 255), max_w=0)
        cal.alpha_composite(dl, ((360 - dl.width) // 2, 16))
        rp = ease_in_out(prog(t, .5, 1.8))
        yr = int(round(lerp(self.now, self.year, rp)))
        yt = text_img(str(yr), 'anton', 150, self.INKC, max_w=0)
        cal.alpha_composite(yt, ((360 - yt.width) // 2, 100))
        paste(im, cal, W - 120 - 360, 175, scale=1 + .05 * (rp < 1) * math.sin(t * 30) * 0.2)
        if rp < 1 and t > .5:
            paste(im, text_img('REWIND', 'oswald', 34, self.STAMP, max_w=0), W - 120 - 180, 490, alpha=.6 + .4 * math.sin(t * 12), anchor='ct')
        # headline types in after the rewind
        hp = prog(t, 2.2, .5)
        paste(im, self.head, (W - 70) // 2, 520, alpha=hp, anchor='ct')
        hy = 520 + self.head.height + 10
        # stamp slams in on beat 'name' (or at 3 s)
        st = self.beat_start('name') or 3.0
        sp = prog(t, st - .4, .3)
        if sp > 0:
            sc = 1.8 - .8 * ease_out(sp)
            paste(im, self.stamp, (W - 70) // 2, hy + 180, alpha=clamp(sp * 1.5), scale=sc, anchor='cc')
        paste(im, self.name, (W - 70) // 2, hy + 410, alpha=prog(t, st, .4), anchor='ct')
        # facts in two newspaper columns, one appears per beat
        y0 = hy + 505
        d.line([(W // 2 - 40, y0), (W // 2 - 40, y0 + 270)], fill=self.INKC + (255,), width=2) if self.beat_start('fact0') and t > self.beat_start('fact0') else None
        for i, f in enumerate(self.facts[:4]):
            s0 = self.beat_start(f'fact{i}')
            if s0 is None or t < s0 - .2:
                continue
            a = ease_out(prog(t, s0 - .2, .4))
            col, row = i % 2, i // 2
            paste(im, f, 50 + col * 480, y0 + row * 140 + (1 - a) * 20, alpha=a)
        self.caption(im, t)
        self.outro(im, t, (60, 40, 20), (20, 14, 8), self.STAMP)
        return im.convert('RGB')

    def caption(self, im, t):
        cur = self.current(t)
        if not cur or t > self.total - OUTRO:
            return
        a = prog(t, cur['start'] - .15, .25) * (1 - prog(t, cur['end'] + .05, .2))
        tx = text_img(cur['text'], script_font(self.lang), 46, self.PAPER, max_w=880, align='center', weight='SemiBold', lang=self.lang, spacing=1.2)
        box = rrect((tx.width + 60, tx.height + 40), 10, self.INKC + (235,))
        box.alpha_composite(tx, (30, 18))
        paste(im, box, (W - 70) // 2, 1490, alpha=a, anchor='ct')


TEMPLATES = {'onthisday': OnThisDay, 'news': News, 'record': Record, 'top3': Top3, 'module': Module, 'promo': Promo}


from .tour import Tour  # noqa: E402  (imports Base from this module)

TEMPLATES['tour'] = Tour
from .story import Story  # noqa: E402
TEMPLATES['story'] = Story
from .result import Result  # noqa: E402
TEMPLATES['result'] = Result
