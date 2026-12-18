"""BBL/WBBL review roster and photo candidate intake. Never downloads or publishes candidates."""
import argparse, hashlib, json, os, re, tempfile, time
from collections import Counter
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from PIL import Image

TEAMS=('Adelaide Strikers','Brisbane Heat','Hobart Hurricanes','Melbourne Renegades','Melbourne Stars','Perth Scorchers','Sydney Sixers','Sydney Thunder')
PID=re.compile(r'ykp[0-9a-f]{3,32}')
MID=re.compile(r'ykm[0-9a-f]{3,32}')
SH='https://scoring-heroes-api.onrender.com'
WIKI='https://en.wikipedia.org/w/api.php'
COMMONS='https://commons.wikimedia.org/w/api.php'
USER_AGENT='SHSportsReview/1.0 (shsportsaclub@gmail.com)'

def canonical_team(name):
    if not isinstance(name,str): return None
    key=re.sub(r'[\s-]+(?:women|men|w|m)$','',name.strip().casefold())
    return next((t for t in TEAMS if t.casefold()==key),None)

def roster(fixtures,journals,series,division):
    if division not in ('MEN','WOMEN'): raise ValueError('unexpected division')
    rows,issues,conflicts={},[],set()
    for m in fixtures:
        if m.get('seriesId')!=series or m.get('women') is not (division=='WOMEN'): continue
        mid=m.get('id','')
        if not MID.fullmatch(mid): continue
        teams={canonical_team(t.get('name') if isinstance(t,dict) else t) for t in m.get('teams',[])}-{None}
        if len(teams)!=2: continue
        j=journals.get(mid,{})
        if j.get('id')!=mid or j.get('mi',{}).get('seriesId') not in (None,series):
            issues.append(dict(fixture=mid,reason='journal_missing_or_unmatched'))
            continue
        for squad in j.get('squads',[]):
            team=canonical_team(squad.get('teamName'))
            if team not in teams:
                issues.append(dict(fixture=mid,reason='foreign_squad'))
                continue
            for p in squad.get('players',[]):
                pid,name=p.get('id'),p.get('name')
                if not isinstance(pid,str) or not PID.fullmatch(pid) or not isinstance(name,str) or not name.strip():
                    issues.append(dict(fixture=mid,team=team,reason='missing_exact_identity'))
                    continue
                key=(division,pid)
                if key in conflicts: continue
                if key in rows:
                    if (rows[key]['name'].casefold(),rows[key]['team'])!=(name.strip().casefold(),team):
                        conflicts.add(key); rows.pop(key)
                        issues.append(dict(id=pid,fixture=mid,reason='conflicting_identity'))
                    else: rows[key]['fixtures'].add(mid)
                else: rows[key]=dict(id=pid,name=name.strip(),team=team,division=division,fixtures={mid})
    return sorted((dict(p,fixtures=sorted(p['fixtures'])) for p in rows.values()),key=lambda x:(x['team'],x['name'])),issues

def series_roster(data,series,division,match_rows):
    if data.get('id')!=series or division not in ('MEN','WOMEN'):
        raise ValueError('series mismatch')
    known={x['id']:x for x in match_rows}
    rows={}; conflicts=set(); issues=[]
    for t in data.get('teams',[]):
        label=t.get('team',''); team=canonical_team(label)
        women=bool(re.search(r'[\s-]+(?:women|w)$',label.strip().casefold())) if team else False
        if not team or women!=(division=='WOMEN'):
            issues.append(dict(reason='unexpected_series_team')); continue
        for p in t.get('players',[]):
            raw=p.get('id'); name=p.get('name')
            # Existing SH Yorker adapter adds its provider namespace; no hashing/generation.
            pid=raw if isinstance(raw,str) and PID.fullmatch(raw) else ('yk'+raw if isinstance(raw,str) else '')
            if not PID.fullmatch(pid) or not isinstance(name,str) or not name.strip():
                issues.append(dict(team=team,reason='missing_exact_identity'));continue
            if pid in conflicts: continue
            old=rows.get(pid) or known.get(pid)
            if old and (old['team']!=team or old['name'].strip().casefold()!=name.strip().casefold()):
                conflicts.add(pid);rows.pop(pid,None)
                issues.append(dict(id=pid,reason='conflicting_identity'));continue
            rows[pid]=dict(id=pid,name=name.strip(),team=team,division=division,fixtures=known.get(pid,{}).get('fixtures',[]))
    return sorted(rows.values(),key=lambda r:(r['team'],r['name'])),issues

def candidate(info):
    meta=info.get('extmetadata',{})
    name=meta.get('LicenseShortName',{}).get('value','')
    url=meta.get('LicenseUrl',{}).get('value','')
    attr=meta.get('AttributionRequired',{}).get('value','').casefold()
    u=urlparse(url)
    path=re.sub(r'/(?:deed|legalcode)(?:\.[A-Za-z-]+)?/?$', '', u.path.rstrip('/'))
    status='unverified_license'
    if u.scheme in ('https','http') and u.netloc=='creativecommons.org':
        if path=='/publicdomain/zero/1.0' and attr!='true': status='identity_review'
        elif re.fullmatch(r'/licenses/by(?:-sa)?/[1-4]\.0',path): status='credit_required'
        elif path.startswith('/publicdomain/mark/'): status='public_domain_review'
    if status=='unverified_license' and (name.casefold().startswith('public domain') or name.casefold().startswith('pd ')):
        status='public_domain_review'
    return dict(license=name,licenseUrl=url,status=status)

def get_json(endpoint,params):
    req=Request(endpoint+'?'+urlencode(params),headers={'User-Agent':USER_AGENT,'Accept':'application/json'})
    with urlopen(req,timeout=10) as response:
        if urlparse(response.url).hostname!=urlparse(endpoint).hostname:
            raise ValueError('unexpected API response host')
        raw=response.read(6_000_001)
    if len(raw)>6_000_000: raise ValueError('API result too large')
    result=json.loads(raw)
    if 'error' in result: raise ValueError('API request returned an error')
    return result

def groups(values,n=20):
    for i in range(0,len(values),n): yield values[i:i+n]

def lookup(players):
    # PageImages only proposes a candidate, never an identity or reuse grant.
    by_name,issues={},[]
    names=sorted({p['name'] for p in players if '|' not in p['name']})
    for chunk in groups(names):
        try:
            q=get_json(WIKI,dict(action='query',prop='pageimages|pageprops',piprop='name',pilicense='free',redirects=1,format='json',formatversion=2,maxlag=5,titles='|'.join(chunk)))['query']
            refs={row['title']:row for row in q.get('pages',[]) if row.get('pageimage') and 'disambiguation' not in row.get('pageprops',{})}
            redirects={r['from']:r['to'] for r in q.get('normalized',[])+q.get('redirects',[])}
            for n in chunk:
                title=redirects.get(n,n); title=redirects.get(title,title)
                if title in refs: by_name[n]=refs[title]['pageimage']
        except (ValueError,OSError,KeyError) as e: issues.append(dict(source='Wikipedia',reason=type(e).__name__,count=len(chunk)))
        time.sleep(.2)
    info={}
    for chunk in groups(sorted(set(by_name.values()))):
        try:
            q=get_json(COMMONS,dict(action='query',prop='imageinfo',iiprop='extmetadata',iiextmetadatafilter='LicenseShortName|LicenseUrl|AttributionRequired',format='json',formatversion=2,maxlag=5,titles='|'.join('File:'+n for n in chunk)))['query']
            for page in q.get('pages',[]):
                if page.get('imageinfo'): info[page['title'][5:].replace(' ','_')]=candidate(page['imageinfo'][0])
        except (ValueError,OSError,KeyError) as e: issues.append(dict(source='Commons',reason=type(e).__name__,count=len(chunk)))
        time.sleep(.2)
    out=[]
    for p in players:
        file=by_name.get(p['name'])
        if file:
            out.append(dict(id=p['id'],team=p['team'],division=p['division'],name=p['name'],file=file,
                            **info.get(file.replace(' ','_'),{'status':'license_lookup_unavailable'})))
    return out,issues

def status_png(player,approval,data,outputs):
    if not PID.fullmatch(player.get('id','')): return 'invalid_id'
    if approval.get('scope')!='review-2d' or approval.get('rights') not in ('CC0-1.0','public-domain-verified') or not approval.get('source'):
        return 'missing_approval'
    if not 0<len(data)<=8_000_000 or hashlib.sha256(data).hexdigest()!=approval.get('digest'): return 'hash_mismatch'
    with Image.open(BytesIO(data),formats=['PNG','WEBP']) as im:
        if im.size!=(480,480) or im.n_frames!=1: raise ValueError('expected one 480px studio portrait')
        out=BytesIO()
        # A fresh image strips source metadata from the distributable bytes.
        clean=Image.new('RGB',im.size);clean.paste(im.convert('RGB'));clean.save(out,'PNG',optimize=True)
        payload=out.getvalue()
    dest=[d/(player['id']+'.png') for d in outputs]
    if any(p.is_symlink() or (p.exists() and (not p.is_file() or p.stat().st_size!=len(payload) or p.read_bytes()!=payload)) for p in dest):
        return 'output_conflict'
    existing=all(p.exists() for p in dest)
    for p in dest:
        if p.exists(): continue
        p.parent.mkdir(parents=True,exist_ok=True)
        fd,tmp=tempfile.mkstemp(dir=p.parent)
        try:
            with os.fdopen(fd,'wb') as f: f.write(payload)
            os.link(tmp,p,follow_symlinks=False)
        finally: os.unlink(tmp)
    return 'existing_verified' if existing else 'staged'

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--season',action='append',required=True,help='MEN:s... or WOMEN:s... exact SH series ID')
    ap.add_argument('--cache',type=Path,required=True,help='SH JSON snapshots: DIVISION.json and journals/<fixtureId>.json')
    ap.add_argument('--discover',action='store_true',help='query Wikipedia and Commons metadata only')
    ap.add_argument('--stage',type=Path,required=True,help='isolated review root')
    ap.add_argument('--approved',type=Path,help='trusted local JSON of exact ID/team/division and rendered-byte digests')
    ap.add_argument('--references',type=Path,help='trusted local directory of reviewed studio images named by digest')
    args=ap.parse_args()
    if bool(args.approved)!=bool(args.references): ap.error('provide both --approved and --references')
    all_rows=[]; issues=[]; coverage={}
    for binding in args.season:
        division,series=binding.split(':',1)
        if division not in ('MEN','WOMEN') or division in coverage or not re.fullmatch(r's[0-9a-f]+',series): ap.error('bad or repeated season binding')
        fixtures=json.loads((args.cache/(division+'.json')).read_text())['matches']
        journals={}
        for m in fixtures:
            mid=m.get('id','')
            if MID.fullmatch(mid):
                f=args.cache/'journals'/(mid+'.json')
                if f.exists(): journals[mid]=json.loads(f.read_text()).get('journal',{})
        match_rows, problems=roster(fixtures,journals,series,division)
        series_data=args.cache/(division+'-squads.json')
        rows, extra=series_roster(json.loads(series_data.read_text())['data'],series,division,match_rows) if series_data.is_file() else (match_rows,[])
        all_rows+=rows; issues+=problems+extra
        c=Counter(p['team'] for p in rows); coverage[division]={t:c[t] for t in TEAMS}
    args.stage.mkdir(parents=True,exist_ok=True)
    candidates,errors=lookup(all_rows) if args.discover else ([],[])
    approvals={}
    if args.approved:
        for a in json.loads(args.approved.read_text()):
            key=(a['id'],a['team'],a['division'])
            if key in approvals: raise ValueError('duplicate approval')
            approvals[key]=a
    counts=Counter(p['id'] for p in all_rows)
    for player in all_rows:
        a=approvals.get((player['id'],player['team'],player['division']),{})
        digest=a.get('digest','')
        status='awaiting_approved_photo'
        if counts[player['id']]>1: status='cross_division_id_conflict'
        elif isinstance(digest,str) and re.fullmatch(r'[0-9a-f]{64}',digest):
            ref=args.references/digest
            if ref.is_symlink() or not ref.is_file() or ref.stat().st_size>8_000_000: status='missing_reviewed_asset'
            else:
                status=status_png(player,a,ref.read_bytes(),[args.stage/'data/player-avatars',args.stage/'apk-build/www/assets/avatars'])
        player['status']=status
    report=dict(coverage=coverage,summary=dict(Counter(x['status'] for x in all_rows)),rows=all_rows,rosterIssues=issues,discoveryErrors=errors,candidates=candidates)
    (args.stage/'review-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:report[k] for k in ('coverage','summary','discoveryErrors')},ensure_ascii=False))
    return 2 if issues or errors or not all_rows or any(not n for teams in coverage.values() for n in teams.values()) or any(p['status'] not in ('staged','existing_verified') for p in all_rows) else 0

if __name__=='__main__': raise SystemExit(main())
