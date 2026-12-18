"""Local-only review batch builder; run with separate trusted roster and approval snapshots."""
import argparse
import hashlib
import json
import os
import re
import stat
import tempfile
from pathlib import Path

HASH = re.compile(r'[0-9a-f]{64}')
PID = re.compile(r'ykp[0-9a-f]{3,32}')
LIMIT = 8_000_000

def identities(rows):
    if not isinstance(rows,list):
        raise ValueError('expected a list of identity records')
    seen = {}
    for row in rows:
        if not isinstance(row,dict):
            raise ValueError('malformed identity')
        p,t,d = (row.get(k) for k in ('id','team','division'))
        if not all(isinstance(x,str) and x==x.strip() and x for x in (p,t,d)) or not PID.fullmatch(p) or not re.fullmatch('[A-Z0-9_]{1,20}',d) or len(t)>120:
            raise ValueError('invalid exact ID/team/division')
        if (p,t,d) in seen:
            raise ValueError('duplicate exact ID/team/division')
        seen[(p,t,d)] = row
    return seen

def batch(rows, approvals, read, draw, write):
    out=[]
    for k in identities(rows):
        p,t,d=k
        result=dict(id=p,team=t,division=d)
        a=approvals.get(k,{})
        h=a.get('digest')
        if a.get('scope')!='review-2d':
            result['status']='missing_approval'
        elif not isinstance(h,str) or not HASH.fullmatch(h):
            result['status']='invalid_approval_hash'
        else:
            try:
                raw=read(h)
            except FileNotFoundError:
                result['status']='reference_missing'
            except (OSError,ValueError):
                result['status']='reference_unreadable'
            else:
                if len(raw)>LIMIT or hashlib.sha256(raw).hexdigest()!=h:
                    result['status']='reference_hash_mismatch'
                else:
                    try:
                        dest,payload=draw(k,approvals,raw)
                    except (OSError,ValueError,TypeError,SyntaxError):
                        result['status']='image_or_approval_invalid'
                    else:
                        try:
                            result.update(status=write(dest,payload),asset=dest)
                        except (OSError,ValueError):
                            result['status']='output_conflict_or_unwritable'
        out.append(result)
    return out

def local_read(directory, name):
    with os.fdopen(os.open(directory/name, os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
        meta=os.fstat(f.fileno())
        if not stat.S_ISREG(meta.st_mode) or not 0<meta.st_size<=LIMIT:
            raise ValueError('not a bounded regular file')
        return f.read(LIMIT+1)

def local_write(directory, name, data):
    # The final name is content-addressed and cannot escape the output directory.
    if not re.fullmatch(r'ykp[0-9a-f]{3,32}-[0-9a-f]{64}\.webp',name) or name.split('-')[1][:-5]!=hashlib.sha256(data).hexdigest():
        raise ValueError('invalid output name')
    try:
        if local_read(directory,name)==data:
            return 'existing_verified'
        raise ValueError('existing bytes differ')
    except FileNotFoundError:
        pass
    fd, temp=tempfile.mkstemp(dir=directory)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data)
        os.link(temp,directory/name,follow_symlinks=False)
    finally:
        os.unlink(temp)
    return 'generated'

def main():
    from sh_avatar_bridge_review import render
    from PIL import Image
    from io import BytesIO
    def draw(key, approvals, data):
        a=approvals[key]
        if a.get('mode') != 'verified-studio-asset':
            return render(key,approvals,data)
        if a.get('scope')!='review-2d' or a.get('rights')!='CC0-1.0' or not a.get('source'):
            raise ValueError('unapproved existing study asset')
        with Image.open(BytesIO(data),formats=['WEBP']) as img:
            if img.size!=(480,480) or getattr(img,'n_frames',1)!=1:
                raise ValueError('wrong portrait dimensions')
            img.verify()
        return f'{key[0]}-{hashlib.sha256(data).hexdigest()}.webp', data
    parser=argparse.ArgumentParser()
    parser.add_argument('--roster',required=True,type=Path)
    parser.add_argument('--approvals',required=True,type=Path)
    parser.add_argument('--inputs',required=True,type=Path)
    parser.add_argument('--output',required=True,type=Path)
    a=parser.parse_args()
    approvals=identities(json.loads(a.approvals.read_text()))
    rows=json.loads(a.roster.read_text())
    # Directories are owner-controlled review paths, created outside this tool.
    ins=a.inputs.resolve(strict=True)
    out=a.output.resolve(strict=True)
    if not ins.is_dir() or not out.is_dir() or ins==out:
        parser.error('need two separate existing directories')
    report=batch(rows,approvals,lambda h:local_read(ins,h),draw,lambda n,b:local_write(out,n,b))
    totals={}
    for row in report:
        s=row['status']
        totals[s]=totals.get(s,0)+1
    print(json.dumps(dict(total=len(report),coverage=totals,players=report),ensure_ascii=False))
    return 0 if len(report) and all(s in ('generated','existing_verified') for s in totals) else 2

if __name__ == '__main__': raise SystemExit(main())
