"""'App Tour': real Scoring Heroes screens in a phone, used step by step like a person would.

Look: dark charcoal room with two soft glows, a big phone in the middle, a touch dot that
moves to the next button and taps it (with a ripple), smooth slide between screens and
slow zoom on the part being talked about. One accent colour per reel, never changes.

Spec (type "tour"):
  title   short line at the top        part   e.g. "2/6" (shown in the chip)
  accent  hex colour                   steps  list of
     {screen: file in reels/assets/app, zoom: [cx, cy, size] (fractions, size 1 = whole screen),
      tap: [fx, fy] (fractions, tapped near the end of the step), hl: [x0, y0, x1, y1] box to
      highlight, blur: [[x0, y0, x1, y1], ...] parts to blur (e.g. photos of real people)}
  lines   each line may say which step it belongs to with "step" (default: same as before)
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter

from .core import (H, ROOT, W, WHITE, clamp, ease_in_out, ease_out, hexc, logo, mix, paste, prog, rrect,
                   script_font, text_img, vgrad)
from .templates import OUTRO, Base

APP = os.path.join(ROOT, 'assets', 'app')
SW, SH = 700, 1260          # screen size on the reel
PAD = 20                    # phone bezel
PX, PY = (W - SW - 2 * PAD) // 2, 330   # phone top-left
SX, SY = PX + PAD, PY + PAD             # screen top-left
SLIDE = 0.45
PAN = 0.7


def _rounded_mask(size, r):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=255)
    return m


def cur_fade(step):
    return step.get('enter') == 'fade'


class Tour(Base):
    style = 'tour'

    def __init__(self, spec, lines, total):
        super().__init__(spec, lines, total)
        self.acc = hexc(spec.get('accent', '#d7192d'))
        self.steps = spec['steps']
        self._screens = {}
        # step start times from the lines
        starts = {}
        cur = 0
        for ln in lines:
            if ln.get('step') is not None:
                cur = ln['step']
            starts.setdefault(cur, ln['start'])
        last = 0.0
        self.t0 = []
        for k in range(len(self.steps)):
            last = starts.get(k, last + 2.0)
            self.t0.append(last)
        self.t0.append(total - OUTRO)
        # background: charcoal with two soft glows in the accent and a cool blue
        bg = vgrad((W, H), (28, 30, 38), (9, 10, 14))
        g = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(g)
        d.ellipse((-380, -260, 620, 760), fill=self.acc + (95,))
        d.ellipse((520, 1150, 1500, 2150), fill=(40, 90, 220, 80))
        bg.alpha_composite(g.filter(ImageFilter.GaussianBlur(160)))
        dots = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        dd = ImageDraw.Draw(dots)
        for y in range(0, H, 54):
            for x in range(0, W, 54):
                dd.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(255, 255, 255, 22))
        bg.alpha_composite(dots)
        # phone shadow + body
        sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((PX + 10, PY + 40, PX + SW + 2 * PAD + 10, PY + SH + 2 * PAD + 50), 80, fill=(0, 0, 0, 170))
        self.shadow = sh.filter(ImageFilter.GaussianBlur(40))
        body = Image.new('RGBA', (SW + 2 * PAD, SH + 2 * PAD), (0, 0, 0, 0))
        bd = ImageDraw.Draw(body)
        bd.rounded_rectangle((0, 0, body.width - 1, body.height - 1), 72, fill=(16, 16, 20), outline=(84, 86, 98), width=3)
        bd.rounded_rectangle((6, 6, body.width - 7, body.height - 7), 66, outline=(40, 41, 48), width=2)
        self.body = body
        self.mask = _rounded_mask((SW, SH), 52)
        self.bg = bg
        # top chip + title
        part = spec.get('part', '')
        chip_t = text_img(('APP TOUR  ' + part).strip(), 'oswald', 36, WHITE, max_w=0, weight='SemiBold')
        chip = rrect((chip_t.width + 56, 66), 33, self.acc)
        chip.alpha_composite(chip_t, (28, (66 - chip_t.height) // 2))
        self.chip = chip
        self.title = text_img(spec.get('title', ''), 'anton', 66, WHITE, max_w=980, align='center', spacing=1.04, shadow=3)
        self.logo = logo(170)

    # ---------- screens ----------
    def screen(self, k):
        st = self.steps[k]
        key = (st['screen'], tuple(tuple(b) for b in st.get('blur', [])))
        if key not in self._screens:
            im = Image.open(os.path.join(APP, st['screen'])).convert('RGB')
            big = im.resize((SW * 2, int(SW * 2 * im.height / im.width)), Image.LANCZOS)
            for b in st.get('blur', []):
                box = (int(b[0] * big.width), int(b[1] * big.height), int(b[2] * big.width), int(b[3] * big.height))
                part = big.crop(box).filter(ImageFilter.GaussianBlur(28))
                dark = Image.new('RGB', part.size, (12, 16, 30))
                big.paste(Image.blend(part, dark, 0.45), box)
            self._screens[key] = big
        return self._screens[key]

    def view(self, k):
        z = self.steps[k].get('zoom', [0.5, 0.5, 1.0])
        s = clamp(z[2], 0.35, 1.0)
        img = self.screen(k)
        ar = (img.height / img.width) / (SH / SW)   # >1 when the shot is a bit taller than the phone
        sh_ = s / ar
        cx = clamp(z[0], s / 2, 1 - s / 2)
        cy = clamp(z[1], sh_ / 2, 1 - sh_ / 2)
        return cx, cy, s

    def cam(self, k, t):
        """(step, cx, cy, s) for step k at time t, with pan from the previous view if same screen."""
        cx, cy, s = self.view(k)
        st = self.t0[k]
        # slow push-in during the step
        dur = max(0.5, self.t0[k + 1] - st)
        s *= 1 - 0.035 * ease_in_out(prog(t, st, dur))
        if k > 0 and self.steps[k - 1]['screen'] == self.steps[k]['screen']:
            px, py, ps = self.view(k - 1)
            p = ease_in_out(prog(t, st, PAN))
            cx, cy, s = px + (cx - px) * p, py + (cy - py) * p, ps + (s - ps) * p
        return cx, cy, s

    def render_screen(self, k, cx, cy, s, fast=True):
        img = self.screen(k)
        w = s * img.width
        h = w * SH / SW
        x0 = clamp(cx * img.width - w / 2, 0, img.width - w)
        y0 = clamp(cy * img.height - h / 2, 0, img.height - h)
        crop = img.crop((int(x0), int(y0), int(x0 + w), int(y0 + h)))
        return crop.resize((SW, SH), Image.BILINEAR if fast else Image.LANCZOS), (x0, y0, w, h, img.width, img.height)

    @staticmethod
    def to_px(f, geo):
        x0, y0, w, h, iw, ih = geo
        return SX + (f[0] * iw - x0) / w * SW, SY + (f[1] * ih - y0) / h * SH

    def step_at(self, t):
        k = 0
        for i in range(len(self.steps)):
            if t >= self.t0[i]:
                k = i
        return k

    # ---------- frame ----------
    def frame(self, t):
        im = self.bg.copy()
        # one slow light sweep across the room
        sw = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        x = int((t * 90) % (W + 900)) - 450
        ImageDraw.Draw(sw).polygon([(x, 0), (x + 120, 0), (x - 380, H), (x - 500, H)], fill=(255, 255, 255, 10))
        im.alpha_composite(sw)
        intro = ease_out(prog(t, 0.0, 0.8))
        dy = int((1 - intro) * 260)
        paste(im, self.chip, W // 2, 70 - int((1 - intro) * 60), alpha=intro, anchor='ct')
        paste(im, self.title, W // 2, 158, alpha=prog(t, 0.2, 0.5), anchor='ct')
        paste(im, self.logo, 40, 78, alpha=0.9 * intro)
        shadow = self.shadow if dy == 0 else self.shadow.transform((W, H), Image.AFFINE, (1, 0, 0, 0, 1, -dy))
        im.alpha_composite(shadow)
        im.alpha_composite(self.body, (PX, PY + dy))

        k = self.step_at(t)
        cx, cy, s = self.cam(k, t)
        scr, geo = self.render_screen(k, cx, cy, s)
        st = self.t0[k]
        new_screen = k > 0 and self.steps[k - 1]['screen'] != self.steps[k]['screen']
        layer = Image.new('RGB', (SW, SH))
        if new_screen and cur_fade(self.steps[k]) and t < st + 0.35:
            p = ease_in_out(prog(t, st, 0.35))
            pcx, pcy, ps = self.cam(k - 1, st)
            old, _ = self.render_screen(k - 1, pcx, pcy, ps)
            layer = Image.blend(old, scr, p)
        elif new_screen and t < st + SLIDE:
            p = ease_in_out(prog(t, st, SLIDE))
            pcx, pcy, ps = self.cam(k - 1, st)
            old, _ = self.render_screen(k - 1, pcx, pcy, ps)
            off = int(p * SW)
            layer.paste(old.point(lambda v: int(v * (1 - 0.45 * p))), (-int(off * 0.35), 0))
            layer.paste(scr, (SW - off, 0))
        else:
            layer = scr
        im.paste(layer, (SX, SY + dy), self.mask)
        ImageDraw.Draw(im).ellipse((W // 2 - 7, PY + dy + 5, W // 2 + 7, PY + dy + 17), fill=(40, 42, 52))

        cur = self.steps[k]
        # highlight box on the part being talked about
        if cur.get('hl') and t > st + 0.35:
            a = prog(t, st + 0.35, 0.35)
            x0, y0 = self.to_px(cur['hl'][:2], geo)
            x1, y1 = self.to_px(cur['hl'][2:], geo)
            x0, x1 = max(SX + 10, x0), min(SX + SW - 10, x1)
            y0, y1 = max(SY + 10, y0), min(SY + SH - 10, y1)
            pulse = 0.5 + 0.5 * math.sin((t - st) * 5)
            ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            od = ImageDraw.Draw(ov)
            od.rounded_rectangle((x0 - 8, y0 - 8 + dy, x1 + 8, y1 + 8 + dy), 18, outline=self.acc + (int(255 * a),), width=6)
            od.rounded_rectangle((x0 - 16, y0 - 16 + dy, x1 + 16, y1 + 16 + dy), 24, outline=self.acc + (int(90 * a * pulse),), width=4)
            im.alpha_composite(ov)
        # touch dot: comes in, taps, ripples
        if cur.get('tap'):
            end = self.t0[k + 1]
            tap_t = end - cur.get('tap_before', 0.55)
            if tap_t - 0.6 < t < tap_t + 0.6:
                tx, ty = self.to_px(cur['tap'], geo)
                come = ease_out(prog(t, tap_t - 0.6, 0.5))
                fx, fy = tx + (1 - come) * 90, ty + dy + (1 - come) * 160
                press = 1 - 0.18 * math.sin(math.pi * prog(t, tap_t - 0.08, 0.22))
                fade = 1 - prog(t, tap_t + 0.3, 0.3)
                ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
                od = ImageDraw.Draw(ov)
                r = 40 * press
                od.ellipse((fx - r, fy - r, fx + r, fy + r), fill=(255, 255, 255, int(150 * come * fade)), outline=(255, 255, 255, int(230 * come * fade)), width=3)
                if t >= tap_t:
                    rp = prog(t, tap_t, 0.5)
                    rr = 40 + 80 * ease_out(rp)
                    od.ellipse((tx - rr, ty + dy - rr, tx + rr, ty + dy + rr), outline=self.acc + (int(220 * (1 - rp)),), width=6)
                im.alpha_composite(ov)
        self.caption(im, t)
        self.outro(im, t, mix(self.acc, (20, 20, 26), 0.55), (10, 10, 14), self.acc)
        return im.convert('RGB')

    def caption(self, im, t):
        ln = self.current(t)
        if not ln or t > self.total - OUTRO:
            return
        a = prog(t, ln['start'] - 0.15, 0.22) * (1 - prog(t, ln['end'] + 0.1, 0.2))
        if a <= 0:
            return
        tx = text_img(ln['text'], script_font(self.lang) if self.lang != 'en' else 'sans', 46, WHITE, max_w=860,
                      align='center', weight='SemiBold', lang=self.lang, spacing=1.18)
        box = rrect((tx.width + 70, tx.height + 44), 26, (14, 15, 20, 232), outline=self.acc + (255,), width=3)
        box.alpha_composite(tx, (35, 20))
        paste(im, box, W // 2, 1660, alpha=a, anchor='ct')
