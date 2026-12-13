# Joins the equipment close-ups into one sheet and prints it as base64 lines "SHEET equip <chunk>"
import base64, os
from PIL import Image, ImageDraw
D='runtime-evidence'; names=['bat-back','bat-face','bat-toe','wicket','bails','ball-red','ball-white','football','volleyball','shuttle']
cw,ch=480,300; cols=5; im=Image.new('RGB',(cw*cols,ch*2),(20,24,32)); d=ImageDraw.Draw(im)
for i,n in enumerate(names):
    f=f'{D}/equip-{n}.png'
    if os.path.exists(f): im.paste(Image.open(f).convert('RGB').resize((cw,ch)),((i%cols)*cw,(i//cols)*ch))
    d.text(((i%cols)*cw+6,(i//cols)*ch+6),n,fill=(255,255,255))
im.save(f'{D}/sheet-equip.jpg',quality=80); b=base64.b64encode(open(f'{D}/sheet-equip.jpg','rb').read()).decode()
for i in range(0,len(b),3000): print('SHEET equip',b[i:i+3000])
