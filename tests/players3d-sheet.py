# Joins the 3D players photos into contact sheets and prints them into the CI log as base64 (lines "SHEET <name> <chunk>"),
# so they can be read where artifact downloads are not possible.
import base64, glob, os, sys
from PIL import Image, ImageDraw
D = 'runtime-evidence'
def sheet(name, rows, cell=(240, 150)):
    W = max(len(r[1]) for r in rows) * cell[0] + 120; H = len(rows) * cell[1]
    im = Image.new('RGB', (W, H), (20, 24, 32)); d = ImageDraw.Draw(im)
    for y, (lab, files) in enumerate(rows):
        d.text((6, y * cell[1] + 6), lab, fill=(255, 255, 255))
        for x, f in enumerate(files):
            if f and os.path.exists(f): im.paste(Image.open(f).convert('RGB').resize(cell), (120 + x * cell[0], y * cell[1]))
    p = f'{D}/sheet-{name}.jpg'; im.save(p, quality=72)
    b = base64.b64encode(open(p, 'rb').read()).decode()
    for i in range(0, len(b), 3000): print(f'SHEET {name} {b[i:i+3000]}')
sheet('kit', [('before', [f'{D}/p3d-after-kit-before-batter.png', f'{D}/p3d-after-kit-before-bowler.png']), ('after', [f'{D}/p3d-after-kit-after-batter.png', f'{D}/p3d-after-kit-after-bowler.png'])], (480, 300))
cv = ['front', 'back', 'side', 'collar', 'hair', 'full']
sheet('close', [(l, [f'{D}/p3d-{l}-close-{v}.png' for v in cv]) for l in ('before', 'after')], (320, 200))
ids = sorted({os.path.basename(f).split('-')[3] for f in glob.glob(f'{D}/p3d-after-act-*.png')})
ph = ['bound', 'coil', 'ffc', 'release', 'follow']
for side in ('R', 'L'):
    sheet('act' + side, [(i, [f'{D}/p3d-after-act-{i}-{side}-{k}.png' for k in ph]) for i in ids])
