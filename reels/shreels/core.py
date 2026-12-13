"""Shared drawing helpers for SH Sports Club reels (1080x1920, 30 fps).

Everything on screen is drawn here from our own shapes, text and brand art,
so no outside footage or photos are ever used (keeps the channel clear of
"reused content").
"""
import math
import os
import urllib.request
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)
FONT_DIR = os.environ.get('SH_REELS_FONTS', os.path.join(os.path.expanduser('~'), '.cache', 'sh-reels', 'fonts'))

NAVY = (10, 31, 92)
NAVY_D = (5, 15, 50)
RED = (215, 25, 45)
GOLD = (245, 179, 1)
WHITE = (255, 255, 255)
INK = (14, 20, 40)

# Open-licence (SIL OFL) Google Fonts, fetched once and cached.
FONT_SRC = {
    'sans': 'ofl/notosans/NotoSans%5Bwdth,wght%5D.ttf',
    'anton': 'ofl/anton/Anton-Regular.ttf',
    'oswald': 'ofl/oswald/Oswald%5Bwght%5D.ttf',
    'te': 'ofl/notosanstelugu/NotoSansTelugu%5Bwdth,wght%5D.ttf',
    'hi': 'ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf',
    'mr': 'ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf',
    'ne': 'ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf',
    'ar': 'ofl/notosansarabic/NotoSansArabic%5Bwdth,wght%5D.ttf',
    'ur': 'ofl/notosansarabic/NotoSansArabic%5Bwdth,wght%5D.ttf',
    'fa': 'ofl/notosansarabic/NotoSansArabic%5Bwdth,wght%5D.ttf',
    'ta': 'ofl/notosanstamil/NotoSansTamil%5Bwdth,wght%5D.ttf',
    'bn': 'ofl/notosansbengali/NotoSansBengali%5Bwdth,wght%5D.ttf',
    'kn': 'ofl/notosanskannada/NotoSansKannada%5Bwdth,wght%5D.ttf',
    'ml': 'ofl/notosansmalayalam/NotoSansMalayalam%5Bwdth,wght%5D.ttf',
    'gu': 'ofl/notosansgujarati/NotoSansGujarati%5Bwdth,wght%5D.ttf',
    'pa': 'ofl/notosansgurmukhi/NotoSansGurmukhi%5Bwdth,wght%5D.ttf',
    'th': 'ofl/notosansthai/NotoSansThai%5Bwdth,wght%5D.ttf',
    'si': 'ofl/notosanssinhala/NotoSansSinhala%5Bwdth,wght%5D.ttf',
}
RTL = {'ar', 'ur', 'fa', 'he', 'ps', 'sd'}


def font_path(key):
    src = FONT_SRC.get(key, FONT_SRC['sans'])
    os.makedirs(FONT_DIR, exist_ok=True)
    name = src.split('/')[-1].replace('%5B', '[').replace('%5D', ']')
    path = os.path.join(FONT_DIR, name)
    if not os.path.exists(path):
        url = 'https://raw.githubusercontent.com/google/fonts/main/' + src
        tmp = path + '.part'
        urllib.request.urlretrieve(url, tmp)
        os.replace(tmp, path)
    return path


@lru_cache(maxsize=256)
def font(key, size, weight='Bold'):
    f = ImageFont.truetype(font_path(key), size, layout_engine=ImageFont.Layout.RAQM)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def script_font(lang):
    """Font key for running text in a language (Latin languages use Noto Sans)."""
    return lang if lang in FONT_SRC else 'sans'


# ---------- easing ----------
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def prog(t, t0, dur):
    return clamp((t - t0) / dur) if dur > 0 else float(t >= t0)


def ease_out(x):
    return 1 - (1 - x) ** 3


def ease_in_out(x):
    return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_back(x):
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


def lerp(a, b, x):
    return a + (b - a) * x


def mix(c1, c2, x):
    return tuple(int(lerp(a, b, x)) for a, b in zip(c1, c2))


def hexc(s):
    s = s.lstrip('#')
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


# ---------- text ----------
def wrap(text, f, max_w, lang='en'):
    """Greedy word wrap that measures with the real shaper (works for Indic scripts)."""
    words = text.split()
    lines, cur = [], ''
    for w in words:
        cand = (cur + ' ' + w).strip()
        if f.getlength(cand, direction='rtl' if lang in RTL else None) <= max_w or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


_text_cache = {}


def text_img(text, key, size, fill=WHITE, max_w=900, align='left', weight='Bold', lang='en',
             spacing=1.12, stroke=0, stroke_fill=(0, 0, 0), shadow=0):
    k = (text, key, size, fill, max_w, align, weight, lang, spacing, stroke, stroke_fill, shadow)
    if k in _text_cache:
        return _text_cache[k]
    f = font(key, size, weight)
    lines = wrap(text, f, max_w, lang) if max_w else [text]
    direction = 'rtl' if lang in RTL else None
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * spacing)
    widths = [int(f.getlength(l, direction=direction)) + 2 * stroke for l in lines]
    w = max(widths + [1]) + 2 * shadow + 4
    h = lh * len(lines) + desc + 2 * shadow + 2 * stroke + 4
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, l in enumerate(lines):
        lw = widths[i]
        x = {'left': 0, 'center': (w - 2 * shadow - lw) // 2, 'right': w - 2 * shadow - lw}[align if lang not in RTL or align == 'center' else 'right']
        y = i * lh
        if shadow:
            d.text((x + shadow + stroke, y + shadow + stroke + shadow // 2), l, font=f, fill=(0, 0, 0, 150), direction=direction)
        d.text((x + stroke, y + stroke), l, font=f, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill, direction=direction)
    if shadow:
        pass
    if len(_text_cache) > 600:
        _text_cache.clear()
    _text_cache[k] = im
    return im


def paste(base, im, x, y, alpha=1.0, scale=1.0, anchor='lt'):
    """Alpha-composite im onto base at (x, y). anchor: lt / ct (centre-top) / cc (centre)."""
    if alpha <= 0.003 or im is None:
        return
    if abs(scale - 1) > 0.004:
        q = round(scale * 50) / 50
        im = _scaled(id(im), im, q)
    if alpha < 0.997:
        a = im.getchannel('A').point(lambda v: int(v * alpha))
        im = im.copy()
        im.putalpha(a)
    w, h = im.size
    if anchor == 'ct':
        x -= w // 2
    elif anchor == 'cc':
        x -= w // 2
        y -= h // 2
    elif anchor == 'rt':
        x -= w
    base.alpha_composite(im, (int(x), int(y))) if _inside(base, im, x, y) else _safe_comp(base, im, int(x), int(y))


_scale_cache = {}


def _scaled(key, im, q):
    # The cache keeps the source image itself and checks it is the same object, because
    # Python reuses id() values for new images drawn each frame (that showed old frames).
    k = (key, im.size, q)
    hit = _scale_cache.get(k)
    if hit is None or hit[0] is not im:
        if len(_scale_cache) > 300:
            _scale_cache.clear()
        hit = (im, im.resize((max(1, int(im.width * q)), max(1, int(im.height * q))), Image.LANCZOS))
        _scale_cache[k] = hit
    return hit[1]


def _inside(base, im, x, y):
    return x >= 0 and y >= 0 and x + im.width <= base.width and y + im.height <= base.height


def _safe_comp(base, im, x, y):
    l, t = max(0, x), max(0, y)
    r, b = min(base.width, x + im.width), min(base.height, y + im.height)
    if r <= l or b <= t:
        return
    crop = im.crop((l - x, t - y, r - x, b - y))
    base.alpha_composite(crop, (l, t))


def rrect(size, radius, fill, outline=None, width=0):
    im = Image.new('RGBA', size, (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius, fill=fill, outline=outline, width=width)
    return im


def vgrad(size, top, bottom):
    w, h = size
    col = Image.new('RGB', (1, h))
    px = col.load()
    for y in range(h):
        px[0, y] = mix(top, bottom, y / max(1, h - 1))
    return col.resize((w, h)).convert('RGBA')


def hgrad(size, left, right):
    w, h = size
    row = Image.new('RGB', (w, 1))
    px = row.load()
    for x in range(w):
        px[x, 0] = mix(left, right, x / max(1, w - 1))
    return row.resize((w, h)).convert('RGBA')


def overlay():
    """Transparent layer to draw translucent shapes on, then alpha_composite onto the frame."""
    return Image.new('RGBA', (W, H), (0, 0, 0, 0))


def glow(im, radius=18, color=None):
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(radius))
    g = Image.new('RGBA', im.size, color or (255, 255, 255, 255))
    g.putalpha(a)
    return g


@lru_cache(maxsize=8)
def brand(name):
    p = os.path.join(REPO, 'public', name)
    return Image.open(p).convert('RGBA')


def logo(width):
    im = brand('logo-wide.png')
    return im.resize((width, int(im.height * width / im.width)), Image.LANCZOS)


@lru_cache(maxsize=16)
def mascot(name, height, part=None):
    """part: index of one figure when the art holds several side by side."""
    p = os.path.join(REPO, 'public', 'mascots', name)
    im = Image.open(p).convert('RGBA')
    if part is not None:
        a = im.getchannel('A').point(lambda v: 255 if v > 20 else 0)
        cols = [any(a.crop((x, 0, x + 1, im.height)).getdata()) for x in range(im.width)]
        runs, start = [], None
        for x, c in enumerate(cols + [False]):
            if c and start is None:
                start = x
            elif not c and start is not None:
                if x - start > 40:
                    runs.append((start, x))
                start = None
        if runs:
            x0, x1 = runs[min(part, len(runs) - 1)]
            im = im.crop((x0, 0, x1, im.height))
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    return im.resize((int(im.width * height / im.height), height), Image.LANCZOS)


# ---------- simple drawn icons (our own artwork) ----------
def icon(kind, size, color=WHITE, bg=None):
    s = size
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        d.ellipse((0, 0, s - 1, s - 1), fill=bg)
    c = s / 2
    r = s * .34
    lw = max(3, int(s * .045))
    if kind == 'football':
        d.ellipse((c - r, c - r, c + r, c + r), fill=WHITE, outline=INK, width=lw)
        pts = [(c + r * .45 * math.cos(math.radians(a - 90)), c + r * .45 * math.sin(math.radians(a - 90))) for a in range(0, 360, 72)]
        d.polygon(pts, fill=INK)
        for p in pts:
            q = (c + (p[0] - c) * 2.05, c + (p[1] - c) * 2.05)
            d.line([p, q], fill=INK, width=lw)
    elif kind == 'basketball':
        d.ellipse((c - r, c - r, c + r, c + r), fill=(238, 120, 30), outline=INK, width=lw)
        d.line([(c - r, c), (c + r, c)], fill=INK, width=lw)
        d.line([(c, c - r), (c, c + r)], fill=INK, width=lw)
        d.arc((c - r * 1.6, c - r, c - r * .2, c + r), -60, 60, fill=INK, width=lw)
        d.arc((c + r * .2, c - r, c + r * 1.6, c + r), 120, 240, fill=INK, width=lw)
    elif kind == 'cricket':
        d.ellipse((c - r, c - r, c + r, c + r), fill=(200, 20, 35), outline=(120, 0, 10), width=lw)
        d.arc((c - r * .55, c - r * 1.05, c + r * 1.55, c + r * 1.05), 140, 220, fill=WHITE, width=lw)
        d.arc((c - r * 1.55, c - r * 1.05, c + r * .55, c + r * 1.05), -40, 40, fill=WHITE, width=lw)
    elif kind == 'trophy':
        d.pieslice((c - r, c - r * 1.1, c + r, c + r * .7), 0, 180, fill=GOLD)
        d.rectangle((c - r, c - r * 1.1, c + r, c - r * .2), fill=GOLD)
        d.arc((c - r * 1.45, c - r * .9, c - r * .55, c + r * .1), 90, 270, fill=GOLD, width=lw)
        d.arc((c + r * .55, c - r * .9, c + r * 1.45, c + r * .1), -90, 90, fill=GOLD, width=lw)
        d.rectangle((c - r * .14, c + r * .5, c + r * .14, c + r * 1.0), fill=GOLD)
        d.rounded_rectangle((c - r * .6, c + r * .95, c + r * .6, c + r * 1.25), 6, fill=GOLD)
    elif kind == 'stumps':
        for i in (-1, 0, 1):
            x = c + i * r * .5
            d.rounded_rectangle((x - lw, c - r, x + lw, c + r), lw, fill=color)
        d.rectangle((c - r * .6, c - r - lw * 1.6, c + r * .6, c - r - lw * .6), fill=GOLD)
    elif kind == 'boxing':
        d.rounded_rectangle((c - r * .8, c - r, c + r * .8, c + r * .6), int(r * .5), fill=RED)
        d.rounded_rectangle((c - r * .7, c + r * .5, c + r * .7, c + r), 8, fill=WHITE)
    else:  # star
        pts = []
        for i in range(10):
            rr = r if i % 2 == 0 else r * .45
            a = math.radians(i * 36 - 90)
            pts.append((c + rr * math.cos(a), c + rr * math.sin(a)))
        d.polygon(pts, fill=color)
    return im


def crest(code, size, c1, c2):
    """Our own round team crest: two-tone disc with the team's short code (never an official logo)."""
    s = size
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((0, 0, s - 1, s - 1), fill=c1)
    band = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(band).polygon([(0, s * .62), (s, s * .38), (s, s), (0, s)], fill=c2)
    m = Image.new('L', (s, s), 0)
    ImageDraw.Draw(m).ellipse((0, 0, s - 1, s - 1), fill=255)
    band.putalpha(Image.composite(band.getchannel('A'), Image.new('L', (s, s), 0), m))
    im.alpha_composite(band)
    hl = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse((s * .12, s * .06, s * .88, s * .5), fill=(255, 255, 255, 45))
    im.alpha_composite(hl)
    d = ImageDraw.Draw(im)
    d.ellipse((0, 0, s - 1, s - 1), outline=GOLD, width=max(4, s // 24))
    d.ellipse((s * .06, s * .06, s * .94, s * .94), outline=(255, 255, 255, 255), width=max(2, s // 90))
    t = text_img(code, 'anton', int(s * .36), WHITE, max_w=0, stroke=3, stroke_fill=(0, 0, 0))
    im.alpha_composite(t, ((s - t.width) // 2, (s - t.height) // 2 - int(s * .03)))
    return im
