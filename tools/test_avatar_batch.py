from build_all_player_avatars import batch
import unittest,hashlib
class BatchTests(unittest.TestCase):
 def test_complete(self):
  raw=b'approved'
  h=hashlib.sha256(raw).hexdigest()
  ids=[('ykp123','Stars','MEN'),('ykp456','Heat','MEN'),('ykp789','Heat','MEN')]
  rows=[dict(zip(('id','team','division'), k)) for k in ids]
  a={ids[0]:{'scope':'review-2d','digest':h},ids[2]:{'scope':'draft','digest':h}}
  calls=[]
  def read(d): calls.append(d); return raw
  def draw(k,approvals,b): return k[0]+'-signed.webp',b
  def write(n,b): calls.append(n); return 'generated'
  report=batch(rows,a,read,draw,write)
  self.assertEqual([x['status'] for x in report],['generated','missing_approval','missing_approval'])
  self.assertEqual(calls,[h,'ykp123-signed.webp'])
 def test_bad_roster_prevents_all_writes(self):
  p={'id':'ykp123','team':'Stars','division':'MEN'}
  with self.assertRaises(ValueError):batch([p,p],{},None,None,None)
 def test_provenance_conflict_prevents_render(self):
  p={'id':'ykp123','team':'Stars','division':'MEN'}
  a={('ykp123','Stars','MEN'):{'scope':'review-2d','digest':'0'*64}}
  r=batch([p],a,lambda d:b'wrong',None,None)
  self.assertEqual(r[0]['status'],'reference_hash_mismatch')
if __name__=='__main__': unittest.main()

