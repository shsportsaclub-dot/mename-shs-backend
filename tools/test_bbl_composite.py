import unittest
from PIL import Image
from bbl_review_composite import render
class TestComposite(unittest.TestCase):
 def test_requires_manual_outline_and_team(self):
  with self.assertRaises(ValueError): render(Image.new('RGB',(100,100)),[],('#000000','#ffffff'),'BH')
 def test_renders_square_and_no_shape_or_brand_input_guess(self):
  im=Image.new('RGB',(100,100),'#c89365')
  out=render(im,[(25,12),(57,13),(68,35),(54,70),(27,65),(14,40)],('#008cb0','#97dff2'),'BH')
  self.assertEqual(out.size,(480,480))
