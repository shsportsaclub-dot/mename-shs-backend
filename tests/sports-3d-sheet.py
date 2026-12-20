# contact sheets (and an mp4 per sport when ffmpeg is there) from the sports 3D frames
import glob,os,sys,subprocess
from PIL import Image
d=sys.argv[1] if len(sys.argv)>1 else 'runtime-evidence/sports3d'
for sp in sorted({os.path.basename(f).split('-')[0] for f in glob.glob(d+'/*.jpg')}):
    fs=sorted(glob.glob(f'{d}/{sp}-*.jpg'));
    if not fs: continue
    pick=fs if len(fs)<=24 else [fs[int(i*(len(fs)-1)/23)] for i in range(24)]
    w,h=320,180;cols=4;rows=(len(pick)+cols-1)//cols;S=Image.new('RGB',(w*cols,h*rows),'black')
    for i,f in enumerate(pick):S.paste(Image.open(f).resize((w,h)),((i%cols)*w,(i//cols)*h))
    S.save(f'{d}/sheet-{sp}.jpg',quality=82);print('sheet',sp,len(fs))
    try:
        lst=f'{d}/{sp}.txt';open(lst,'w').write(''.join(f"file '{os.path.abspath(f)}'\nduration 0.35\n" for f in fs))
        subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',lst,'-vf','fps=12,format=yuv420p','-c:v','libx264',f'{d}/clip-{sp}.mp4'],check=True)
    except Exception as e: print('no clip',sp,e)
