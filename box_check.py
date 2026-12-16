"""Reproduce the synthetic donation and transfer checks. Requires Python, Playwright, Chromium, WebKit and PyMuPDF.
Run python3 -B box_check.py packing.html in the extracted repository.
"""
import os
from pathlib import Path
import random,itertools,sys,fitz
from playwright.sync_api import sync_playwright
rng=random.Random(47720)
cases=[]
for _ in range(60):
 rooms=[]
 for i in range(rng.randint(2,4)):
  low=rng.randint(1,6)
  rooms.append(dict(name='Room'+str(i),langs=rng.choice([['en'],['es'],['en','es']]),low=low,high=rng.randint(low,8),requested=rng.randint(1,4)))
 books=[dict(name='Lot'+str(i),lang=rng.choice(['en','es']),level=rng.randint(1,8),copies=rng.randint(1,2)) for i in range(3)]
 cases.append(dict(rooms=rooms,books=books))

def oracle(d,boxes,n,den):
 rooms=d['rooms']
 lo=tuple(b['filled'] for b in boxes)
 hi=tuple(max(a,(u['requested']*n+den-1)//den) for a,u in zip(lo,rooms))
 lots={b['name']:b for b in d['books']}
 def accepts(lang,level):return [i for i,u in enumerate(rooms) if lang in u['langs'] and u['low']<=level<=u['high']]
 states={(0,)*len(rooms):0}
 stock={}
 for home,box in enumerate(boxes):
  for line in box['lines']:
   b=lots[line['lot']]
   stock[home,line['lot']]=line['count']
   for _ in range(line['count']):
    more={}
    for s,cost in states.items():
     for i in accepts(b['lang'],b['level']):
      if s[i]>=hi[i]:continue
      t=s[:i]+(s[i]+1,)+s[i+1:]
      more[t]=min(more.get(t,999),cost+int(i!=home))
    states=more
 for language in ['en','es']:
  for level in range(1,9):
   dest=accepts(language,level)
   costs={}
   for s,cost in states.items():
    if any(s[i]<lo[i] and i not in dest for i in range(len(s))):continue
    for k in range(sum(max(0,lo[i]-s[i]) for i in dest),1+sum(hi[i]-s[i] for i in dest)):
     costs[k]=min(costs.get(k,999),cost)
   yield costs,dest,stock,lo,hi,lots,accepts
with sync_playwright() as w:
 for e,width in [(w.chromium,320),(w.webkit,1180)]:
  b=e.launch(**({} if width==320 else dict(executable_path=os.getenv('PLAYWRIGHT_WEBKIT_PATH'))))
  p=b.new_page(viewport=dict(width=width,height=850));p.set_default_timeout(5500)
  errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
  file=Path(sys.argv[1]).resolve()
  res=p.goto('https://estona815.github.io/cratefair-genhacks-2026/packing.html' if 'live' in sys.argv else file.as_uri())
  assert res.body()==file.read_bytes()
  p.route('http://**',lambda r:r.abort())
  p.route('https://**',lambda r:r.abort())
  if not p.is_visible('#goalShare'):p.click('#appeal>summary')
  p.select_option('#goalShare','67/100');p.select_option('#offerLang','es');p.select_option('#offerLevel','4')
  p.click('#batch>summary')
  t=p.inner_text('#batchResult')
  assert '0 of 3' in t and '2 of 3' in t and 'Cedar' in t and 'other kinds: 1' in t,t
  assert 'Still needed: 2' in p.inner_text('#exchange')
  assert 'move: 3.' in p.inner_text('#boxPlan') and 'Little Comet' in p.inner_text('#boxPlan')
  p.select_option('#acceptCount','1')
  assert 'move: 1.' in p.inner_text('#boxPlan')
  if 'live' not in sys.argv:
   p.reload()
   p.wait_for_timeout(200)
   if not p.is_visible('#goalShare'):p.click('#appeal>summary')
   if not p.is_visible('#acceptCount'):p.click('#batch>summary')
   assert p.input_value('#acceptCount')=='1' and 'move: 1.' in p.inner_text('#boxPlan')
  p.select_option('#acceptCount','2')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width==320:
   with fitz.open(stream=p.pdf(format='A4'),filetype='pdf') as f:
    text=' '.join(page.get_text() for page in f)
    assert 'Alder' in text and 'Why stop' not in text
  p.select_option('#offerLevel','1')
  assert '1 of 3' in p.inner_text('#batchResult') and '3 of 3' in p.inner_text('#batchResult')
  p.select_option('#offerLevel','8')
  assert 'Allowing exchanges: 0 of 3' in p.inner_text('#batchResult')
  sample=p.evaluate('sampleData')
  tests=cases+[sample]
  goals=[[2,3],[67,100],[3,4],[4,5],[9,10],[1,1]]
  assert not p.is_visible('#acceptCount')
  output=p.evaluate("""([tests,goals])=>tests.map(d=>{
   const c=CrateFair.allocate(d),out=[]
   for(const [n,k] of goals)for(const lang of ['en','es'])for(let level=1;level<=8;level++){
    const offer={lang,level}, {gain}=batchLimit(d,c,n,k,offer)
    out.push(Array.from({length:gain},(_,j)=>boxPlan(d,c,n,k,offer,j+1)))
   }
   return [c.boxes,out]
  })""",[tests,goals])
  checks=0
  for d,(boxes,out) in zip(tests,output):
   expected=(row for n,k in goals for row in oracle(d,boxes,n,k))
   for plans,(costs,dest,stock,lo,hi,lots,accepts) in zip(out,expected):
    assert len(plans)==max(costs)
    for k,plan in enumerate(plans,1):
     assert plan['moved']==costs[k],(d,k,plan,costs)
     incoming=plan['donations']
     assert sum(incoming)==k and all(x>=0 and (not x or j in dest) for j,x in enumerate(incoming))
     totals=[a+b for a,b in zip(lo,incoming)]
     left=stock.copy()
     assert sum(t['copies'] for t in plan['transfers'])==costs[k]
     for t in plan['transfers']:
      name,i,j,num=t['lot'],t['from'],t['to'],t['copies']
      left[i,name]-=num
      assert num>0 and left[i,name]>=0 and i!=j and j in accepts(lots[name]['lang'],lots[name]['level'])
      totals[i]-=num
      totals[j]+=num
     assert all(a<=x<=b for a,x,b in zip(lo,totals,hi))
     checks+=1
  assert len(output)==len(tests) and all(len(out)==96 for _,out in output)
  assert not errors,errors
  print(e.name,len(tests)*96,'offer-target combinations',checks,'positive counts')
  b.close()
