"""Build the review avatar from the verified CC0 cropped reference, not a copied jersey."""
from PIL import Image, ImageDraw, ImageFilter, ImageOps, ImageEnhance
import sys
im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')
# Annotated outline of the head in the 1877 × 2329 CC0 reference.
outline=[(940,120),(1020,124),(1080,157),(1111,212),(1124,294),(1128,391),(1144,389),(1150,416),(1142,454),(1121,479),(1110,554),(1097,608),(1080,654),(1042,706),(1006,749),(957,766),(912,764),(860,733),(817,678),(791,621),(768,579),(748,576),(730,554),(727,507),(706,443),(703,414),(718,388),(746,391),(735,315),(739,255),(758,206),(808,153),(865,131)]
head=im.crop((676,104,1175,784))
mask=Image.new('L',head.size);ImageDraw.Draw(mask).polygon([(x-676,y-104) for x,y in outline],fill=255)
head=ImageEnhance.Color(head.filter(ImageFilter.SMOOTH_MORE)).enhance(.88)
head=ImageEnhance.Brightness(head).enhance(1.14)
head=head.quantize(colors=52,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert('RGB')
head=head.resize((238,325),Image.Resampling.LANCZOS)
mask=mask.filter(ImageFilter.GaussianBlur(2.1)).resize(head.size,Image.Resampling.LANCZOS)
art=Image.new('RGB',(480,480),'#edf4ef');d=ImageDraw.Draw(art)
d.ellipse((52,39,430,417),fill='#d9eae1',outline='#c0d9cd',width=2)
d.polygon([(0,385),(57,425),(432,267),(480,283),(480,480),(0,480)],fill='#d5e5de')
d.polygon([(195,289),(282,291),(287,370),(251,398),(195,369)],fill='#ae765c')
d.polygon([(110,367),(186,337),(207,353),(240,374),(274,350),(291,337),(368,367),(418,406),(446,480),(33,480),(60,406)],fill='#132935')
d.polygon([(110,367),(186,337),(207,353),(146,384),(104,480),(33,480),(60,406)],fill='#158353')
d.polygon([(350,480),(334,398),(285,351),(291,337),(368,367),(418,406),(446,480)],fill='#116f49')
d.line([(188,343),(240,379),(286,343)],fill='#64c88f',width=7,joint='curve')
art.paste(head,(122,39),mask)
art.save(sys.argv[2],'WEBP',quality=86,method=6)
