import unittest, tempfile, hashlib
from pathlib import Path
from io import BytesIO
from PIL import Image
from sh_squad_avatar_agent import roster,candidate,status_png,canonical_team,series_roster

class Review(unittest.TestCase):
 def test_exact_fixture_team_and_division(self):
  m=dict(id='ykm123',seriesId='season',women=False,teams=['Brisbane Heat','Sydney Sixers'])
  a=dict(teamName='Brisbane Heat',players=[dict(id='ykpabcdef',name='Alex Example'),dict(id='not-id',name='Missing ID')])
  b=dict(teamName='Perth Scorchers',players=[dict(id='ykp123abc',name='Wrong Team')])
  records,issues=roster([m],{'ykm123':dict(id='ykm123',mi={'seriesId':'season'},squads=[a,b])},'season','MEN')
  self.assertEqual([(p['id'],p['team'],p['division']) for p in records],[('ykpabcdef','Brisbane Heat','MEN')])
  self.assertEqual({x['reason'] for x in issues},{'missing_exact_identity','foreign_squad'})
  self.assertEqual(roster([m],{},'season','WOMEN')[0],[])
 def test_series_raw_ids_match_existing_adapter_and_do_not_copy_photos(self):
  payload=dict(id='season',teams=[dict(team='Brisbane Heat Women',players=[dict(id='pabcdef',name='Alex Example',photo={'url':'wrong'})])])
  rows,issues=series_roster(payload,'season','WOMEN',[])
  self.assertFalse(issues); self.assertEqual(rows[0]['id'],'ykpabcdef')
  self.assertNotIn('photo',rows[0])
  self.assertEqual(series_roster(payload,'season','MEN',[])[0],[])
 def test_no_credit_rule(self):
  for name,url,status in [('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/','credit_required'),('CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/','credit_required'),('CC0','http://creativecommons.org/publicdomain/zero/1.0/deed.en','identity_review'),('Public domain','https://creativecommons.org/publicdomain/mark/1.0/','public_domain_review')]:
   info={'extmetadata':{'LicenseShortName':{'value':name},'LicenseUrl':{'value':url}}}
   self.assertEqual(candidate(info)['status'],status)
  self.assertEqual(candidate({'extmetadata':{'LicenseUrl':{'value':'https://creativecommons.org.example.org/publicdomain/zero/1.0/'}}})['status'],'unverified_license')
 def test_stage_only_reviewed_noncolliding(self):
  img=BytesIO();Image.new('RGB',(480,480),'white').save(img,'WEBP'); raw=img.getvalue()
  p=dict(id='ykpabcdef',team='Brisbane Heat',division='MEN')
  a=dict(scope='review-2d',rights='CC0-1.0',source='Commons:Test',digest=hashlib.sha256(raw).hexdigest())
  with tempfile.TemporaryDirectory() as d:
   paths=[Path(d)/'a',Path(d)/'b']
   self.assertEqual(status_png(p,a,b'wrong',paths),'hash_mismatch')
   self.assertEqual(status_png(p,a,raw,paths),'staged')
   self.assertEqual(status_png(p,a,raw,paths),'existing_verified')
   self.assertEqual(paths[0].joinpath('ykpabcdef.png').read_bytes(),paths[1].joinpath('ykpabcdef.png').read_bytes())
 def test_aliases_but_no_unknown_teams(self):
  self.assertEqual(canonical_team('Perth Scorchers Women'),'Perth Scorchers')
  self.assertIsNone(canonical_team('Random XI'))
