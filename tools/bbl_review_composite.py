"""Original illustrated review jersey around an independently verified face crop."""
import re
from PIL import Image,ImageDraw,ImageOps,ImageFilter,ImageFont

def render(image, outline, palette, abbrev):
    if len(outline)<5 or len(outline)>128 or any(len(p)!=2 or not all(type(x) is int for x in p) or not (0<=p[0]<image.width and 0<=p[1]<image.height) for p in outline):
        raise ValueError('an inspected face outline is required')
    if len(palette)!=2 or any(not re.fullmatch(r'#[0-9a-fA-F]{6}',c) for c in palette) or not re.fullmatch('[A-Z0-9-]{2,8}',abbrev):
        raise ValueError('invalid review jersey')
    base,accent=palette
    img=image.convert('RGB')
    mask=Image.new('L',img.size);ImageDraw.Draw(mask).polygon(outline,fill=255)
    rect=mask.getbbox()
    if min(rect[2]-rect[0],rect[3]-rect[1])<24: raise ValueError('outline too small')
    face=ImageOps.contain(img.crop(rect),(222,238),Image.Resampling.LANCZOS)
    matte=mask.crop(rect).resize(face.size,Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.8))
    skin=face.getpixel((face.width//2,face.height*5//8))
    def tone(f): return tuple(round(min(x*f,255)) for x in skin)
    art=Image.new('RGB',(480,480),'#fafafa');d=ImageDraw.Draw(art)
    d.ellipse((46,20,434,408),fill='#f1f4f7')
    d.polygon([(177,254),(290,245),(310,330),(236,360),(167,314)],fill=tone(.79))
    d.polygon([(21,480),(47,381),(86,344),(166,304),(238,336),(313,304),(391,341),(435,378),(459,480)],fill=base)
    d.polygon([(21,480),(48,381),(83,349),(128,328),(158,350),(104,400),(97,480)],fill='#182433')
    d.polygon([(459,480),(435,378),(392,341),(346,326),(327,351),(379,401),(386,480)],fill='#182433')
    d.line([(165,309),(238,342),(313,309)],fill=accent,width=8,joint='curve')
    d.line([(86,350),(132,328)],fill=accent,width=5);d.line([(394,347),(345,325)],fill=accent,width=5)
    art.paste(face,((480-face.width)//2,292-face.height),matte)
    d=ImageDraw.Draw(art)
    font=ImageFont.load_default(size=19)
    for x,txt in ((132,'SH'),(348,abbrev)):
        d.rounded_rectangle((x-29,359,x+29,384),radius=4,fill='#172438',outline=accent,width=2)
        d.text((x,372),txt,font=font,fill='white',anchor='mm')
    d.polygon([(80,419),(102,402),(144,409),(216,435),(356,418),(384,439),(371,471),(216,473),(95,455)],fill=tone(.82))
    d.polygon([(401,417),(380,399),(356,407),(267,430),(127,427),(100,444),(110,464),(147,474),(293,467),(388,454)],fill=tone(.97))
    d.line([(126,459),(160,466),(293,461),(384,444)],fill=tone(.70),width=3,joint='curve')
    return art
