import sys,unittest,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from auto_review import review_drafts,FIELDS,owner_preference_counters
from PIL import Image
class AutoReviewTests(unittest.TestCase):
 def setUp(self):
  self.draft={'id':'d','title':'Coast','caption':'A coast.','hashtags':'#Coast','photos':[{'id':'p','alt':'Coast'}]}
  self.screen={'id':'p','decision':'allow','flags':[],'landscape':True,'aesthetic':9,
               'light':'day','scene':'architecture','place':{'city':'Macau','landmark':'The Parisian Macao','evidence':'public landmark','confidence':'high'}}
  self.source={'reviewMode':'strict_auto','strictAutoEnabled':True}
 def test_manual_and_low_score_use_no_extra_inference(self):
  def forbidden(*args):self.fail('extra AI must not run')
  self.assertEqual(review_drafts([self.draft],[self.screen],{},Path('/tmp'),forbidden),[])
  self.assertEqual(review_drafts([self.draft],[{**self.screen,'aesthetic':8}],self.source,Path('/tmp'),forbidden),[])
 def test_owner_preferences_are_soft_quality_only(self):
  review={k:True for k in FIELDS};review['needsHumanReview']=False
  self.assertEqual(owner_preference_counters({'review':review}), {'coherent':0,'compositionGood':0,'noDuplicateFrames':0})
  review['coherent']=False;review['privacySafe']=False
  self.assertEqual(owner_preference_counters({'review':review}), {'coherent':1,'compositionGood':0,'noDuplicateFrames':0})
 def test_final_canvas_and_content_are_reviewed_and_temp_is_removed(self):
  with tempfile.TemporaryDirectory() as tmp:
   cwd=Path(tmp);Image.new('RGB',(800,400),'blue').save(cwd/'p.jpg')
   def gateway(prompt,records,paths,schema,path):
    self.assertIn('A coast.',prompt);self.assertEqual(records,[{'id':'p'}])
    self.assertIn('The Parisian Macao',prompt);self.assertIn('"light": "day"',prompt)
    with Image.open(paths[0]) as image:
     self.assertEqual(image.size,(600,750));self.assertEqual(image.getpixel((0,0)),(255,255,255))
    return {k:k!='needsHumanReview' for k in FIELDS}
   result=review_drafts([self.draft],[self.screen],self.source,cwd,gateway)
   self.assertEqual(result[0]['reviewedPost']['caption'],'A coast.')
   self.assertEqual(result[0]['photoIds'],['p']);self.assertEqual(list(cwd.glob('review-*')),[])
 def test_partial_result_leaves_manual_review_and_gateway_errors_propagate(self):
  with tempfile.TemporaryDirectory() as tmp:
   cwd=Path(tmp);Image.new('RGB',(30,20)).save(cwd/'p.jpg')
   for result in [{}, {'needsHumanReview':False},None]:
    self.assertEqual(review_drafts([self.draft],[self.screen],self.source,cwd,lambda *args:result),[])
   def failure(*args):raise RuntimeError('private message must not be logged')
   with self.assertRaises(RuntimeError):review_drafts([self.draft],[self.screen],self.source,cwd,failure)
   self.assertEqual(list(cwd.glob('review-*')),[])

class CroppedReviewTests(unittest.TestCase):
 def test_crop_preview_and_evidence_match_final_post(self):
  with tempfile.TemporaryDirectory() as tmp:
   cwd=Path(tmp);Image.new('RGB',(800,600),'blue').save(cwd/'p.jpg')
   draft={'id':'d','title':'Coast','caption':'Coast.','hashtags':'#Coast','aspect':'3:2','photos':[{'id':'p','alt':'Coast','frame':{'mode':'crop','x':50,'y':20}}]}
   screen={'id':'p','decision':'allow','flags':[],'landscape':True,'aesthetic':9}
   def gateway(prompt,records,paths,schema,path):
    with Image.open(paths[0]) as image:
     self.assertEqual(image.size,(600,400))
     self.assertLess(image.getpixel((0,0))[0],10)
    return {k:k!='needsHumanReview' for k in FIELDS}
   result=review_drafts([draft],[screen],{'reviewMode':'strict_auto','strictAutoEnabled':True},cwd,gateway)
   self.assertEqual(len(result),1)
   self.assertEqual(result[0]['policy'],'strict-v2')
   self.assertEqual(result[0]['reviewedPost']['aspect'],'3:2')
   self.assertEqual(result[0]['reviewedPost']['photos'],draft['photos'])
