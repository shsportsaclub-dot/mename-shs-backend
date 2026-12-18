"""Private review portrait bridge. Intake and approvals must have separate trusted origins."""
import re
from hashlib import sha256
from io import BytesIO
from PIL import Image, ImageDraw, ImageOps, ImageFilter, ImageEnhance

def render(identity, approvals, photo):
    player_id, team, division = identity
    if not re.fullmatch(r'ykp[0-9a-f]{3,32}',player_id):
        raise ValueError('invalid player id')
    row = approvals.get((player_id,team,division), {})
    if row.get('scope') != 'review-2d' or not row.get('source') or row.get('rights') not in {'CC0-1.0','owner-authorized-review'}:
        raise ValueError('no approved review reference')
    if not isinstance(photo,bytes) or not 0 < len(photo) <= 8_000_000 or sha256(photo).hexdigest()!=row.get('digest'):
        raise ValueError('photo bytes do not match approval')
    with Image.open(BytesIO(photo),formats=['JPEG','PNG','WEBP']) as image:
        if image.width*image.height>12_000_000 or getattr(image,'n_frames',1)!=1:
            raise ValueError('unsupported image dimensions or frame count')
        image=ImageOps.exif_transpose(image).convert('RGB')
    points=row.get('face',[])
    if not 5<=len(points)<=128 or any(len(pt)!=2 or any(type(v)!=int for v in pt) or not (0<=pt[0]<image.width and 0<=pt[1]<image.height) for pt in points):
        raise ValueError('missing or invalid approved face outline')
    mask=Image.new('L', image.size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    box=mask.getbbox()
    if not box or min(box[2]-box[0],box[3]-box[1])<25:
        raise ValueError('approved face area too small')
    cut=image.crop(box).filter(ImageFilter.SMOOTH_MORE)
    cut=ImageEnhance.Color(cut).enhance(.90).quantize(colors=65,dither=Image.Dither.NONE).convert('RGB')
    face=ImageOps.contain(cut,(230,300),Image.Resampling.LANCZOS)
    light=mask.crop(box).filter(ImageFilter.GaussianBlur(2)).resize(face.size,Image.Resampling.LANCZOS)
    art=Image.new('RGB',(480,480),'#f4f8f5')
    d=ImageDraw.Draw(art)
    d.ellipse((52,39,430,417),fill='#deede4',outline='#c0d9cd',width=2)
    d.polygon([(184,300),(275,288),(286,350),(242,371),(178,344)],fill='#aa856e')
    d.polygon([(33,480),(59,408),(111,369),(172,338),(242,369),(307,335),(373,366),(423,406),(448,480)],fill='#132935')
    d.polygon([(33,480),(59,408),(111,369),(172,338),(200,354),(148,396),(111,480)],fill='#158353')
    d.polygon([(352,480),(326,391),(281,353),(307,335),(373,366),(423,406),(448,480)],fill='#116f49')
    d.line([(170,342),(245,375),(309,339)],fill='#64c88f',width=6,joint='curve')
    art.paste(face,((480-face.width)//2,335-face.height),light)
    d.rounded_rectangle((133,39,334,121),radius=42,fill='#152d39')
    d.polygon([(132,126),(142,104),(170,99),(205,98),(250,105),(294,117),(335,122),(340,137),(307,139),(253,125),(206,112),(167,110),(130,132)],fill='#255849')
    d.line([(138,125),(167,109),(206,109),(251,116),(306,135),(334,133)],fill='#6cb48b',width=3,joint='curve')
    # Editorial 2D pose, not a copied match uniform or a claim of exact kit.
    if team != 'Melbourne Stars' or division != 'MEN':
        raise ValueError('no reviewed jersey template for this team/division')
    d.polygon([(66,426),(114,404),(151,414),(162,435),(141,461),(100,477),(65,463)],fill='#187c4f')
    d.polygon([(418,426),(372,404),(336,415),(324,436),(342,460),(381,477),(416,463)],fill='#146e48')
    # Layer the nearer forearm above the farther one; sample only the approved face surface.
    base=Image.Image.resize(image.crop((box[0]+(box[2]-box[0])*53/100,box[1]+(box[3]-box[1])*43/100,box[0]+(box[2]-box[0])*61/100,box[1]+(box[3]-box[1])*48/100)),(1,1),Image.Resampling.BOX).getpixel((0,0))
    def tone(f):
        return tuple(int(max(0,min(255,c*f))) for c in base)
    d.polygon([(110,438),(139,456),(288,417),(323,408),(354,414),(362,429),(342,441),(139,482),(106,467)],fill=tone(.84))
    d.polygon([(367,444),(348,467),(195,432),(161,413),(139,413),(122,427),(131,442),(176,455),(347,484),(377,469)],fill=tone(.99))
    d.line([(137,438),(181,452),(333,479)],fill=tone(.73),width=3,joint='curve')
    out=BytesIO()
    art.save(out,'WEBP',quality=86)
    payload=out.getvalue()
    return f'{player_id}-{sha256(payload).hexdigest()}.webp', payload
