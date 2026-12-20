# contact sheets (and an mp4 per sport when ffmpeg is there) from the sports 3D frames; both also printed into the log as base64
import glob,os,sys,subprocess,base64
from PIL import Image
d=sys.argv[1] if len(sys.argv)>1 else 'runtime-evidence/sports3d'
def dump(f):
    b=base64.b64encode(open(f,'rb').read()).decode()
    print('B64BEGIN',os.path.basename(f));[print('B64',b[i:i+3000]) for i in range(0,len(b),3000)];print('B64END',os.path.basename(f))
for sp in sorted({os.path.basename(f).split('-')[0] for f in glob.glob(d+'/*.jpg') if not os.path.basename(f).startswith('sheet')}):
    fs=sorted(glob.glob(f'{d}/{sp}-*.jpg'))
    if not fs: continue
    pick=fs if len(fs)<=20 else [fs[int(i*(len(fs)-1)/19)] for i in range(20)]
    w,h=320,180;cols=4;rows=(len(pick)+cols-1)//cols;S=Image.new('RGB',(w*cols,h*rows),'black')
    for i,f in enumerate(pick):S.paste(Image.open(f).resize((w,h)),((i%cols)*w,(i//cols)*h))
    S.save(f'{d}/sheet-{sp}.jpg',quality=78);print('sheet',sp,len(fs));dump(f'{d}/sheet-{sp}.jpg')
    try:
        lst=f'{d}/{sp}.txt';open(lst,'w').write(''.join(f"file '{os.path.abspath(f)}'\nduration 0.5\n" for f in fs)+f"file '{os.path.abspath(fs[-1])}'\n")
        subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',lst,'-vf','fps=10,format=yuv420p','-c:v','libx264','-crf','30',f'{d}/clip-{sp}.mp4'],check=True);dump(f'{d}/clip-{sp}.mp4')
    except Exception as e: print('no clip',sp,e)
