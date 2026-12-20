# Contact sheets for tests/players3d-live-bugs.cjs, printed into the CI log as base64 lines "SHEET <name> <chunk>".
import base64, glob, io, os
from PIL import Image, ImageDraw
W, H = 400, 225
def sheet(name, rows):
    rows = [r for r in rows if any(os.path.exists(f) for f in r[1])]
    if not rows: return
    cols = max(len(r[1]) for r in rows)
    im = Image.new('RGB', (cols * W, len(rows) * H), (24, 26, 32)); d = ImageDraw.Draw(im)
    for y, (lab, fs) in enumerate(rows):
        for x, f in enumerate(fs):
            if os.path.exists(f): im.paste(Image.open(f).convert('RGB').resize((W, H)), (x * W, y * H))
            d.rectangle([x * W, y * H, x * W + 210, y * H + 14], fill=(0, 0, 0)); d.text((x * W + 3, y * H + 2), lab + ' ' + os.path.basename(f)[5:-4], fill=(255, 255, 255))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=72); s = base64.b64encode(b.getvalue()).decode()
    for i in range(0, len(s), 3000): print('SHEET', name, s[i:i + 3000])
    im.save(f'runtime-evidence/sheet-{name}.jpg')
E = 'runtime-evidence/live-'
for v in ['embed', 'only3d']:
    sheet('gear-' + v, [(l, [f'{E}{l}-{v}-drone.jpg', f'{E}{l}-{v}-batter.jpg']) for l in ['before', 'after']])
    sheet('idle-' + v, [(l, [f'{E}{l}-{v}-idle{i}.jpg' for i in range(6)]) for l in ['before', 'after']])
    sheet('batgap-' + v, [(l, [f'{E}{l}-{v}-batgap{i}.jpg' for i in range(6)]) for l in ['before', 'after']])
    sheet('break-' + v, [('after', [f'{E}after-{v}-brk{i}.jpg' for i in range(4)] + [f'{E}after-{v}-back.jpg']), ('after', [f'{E}after-{v}-{n}.jpg' for n in ['huddle-a', 'huddle-b', 'hand']])])
    sheet('equip-' + v, [(l, [f'{E}{l}-{v}-eq-{n}.jpg' for n in ['stumps', 'bat-face', 'bat-back', 'ball']]) for l in ['before', 'after']])
P = 'runtime-evidence/play-'
for v in ['only3d', 'embed']:
    for k in ['fast', 'medium', 'off', 'leg', 'unknown']:
        sheet(f'bowl-{k}-{v}', [(l + str(h), [f'{P}{l}-{v}-bowl-{k}-{i}.jpg' for i in range(h * 5, h * 5 + 5)]) for l in ['before', 'after'] for h in (0, 1)])
    sheet('run-' + v, [(l + str(h), [f'{P}{l}-{v}-run-{i}.jpg' for i in range(h * 5, h * 5 + 5)]) for l in ['before', 'after'] for h in (0, 1)])
    sheet('grip-' + v, [(l, [f'{P}{l}-{v}-{n}.jpg' for n in ['grip-a', 'grip-b', 'batter-full', 'teams']]) for l in ['before', 'after']])
R = 'runtime-evidence/proto-'
sheet('proto-head', [(v.upper() + ' ' + ('now' if v == 'a' else 'proto'), [f'{R}{v}-head{i}.jpg' for i in range(6)]) for v in ['a', 'b']])
sheet('proto-group', [(v.upper() + ' ' + ('now' if v == 'a' else 'proto'), [f'{R}{v}-group{i}.jpg' for i in range(6)]) for v in ['a', 'b']])
