"""Compare single-offer and one-copy batch instructions on synthetic inputs.
Use python3 -B one_copy.py with Playwright Chromium. Pass a historical packing.html
as an optional argument to measure earlier disagreements. OpenAI Codex assisted.
"""
from fractions import Fraction
from pathlib import Path
from itertools import product
from playwright.sync_api import sync_playwright
import random
import sys

# Reuse the deterministic 60 small inventories from box_check.py.
rng=random.Random(47720)
cases=[]
for _ in range(60):
 rooms=[]
 for i in range(rng.randint(2,4)):
  low=rng.randint(1,6)
  rooms.append(dict(name='Room'+str(i),langs=rng.choice([['en'],['es'],['en','es']]),low=low,high=rng.randint(low,8),requested=rng.randint(1,4)))
 books=[dict(name='Lot'+str(i),lang=rng.choice(['en','es']),level=rng.randint(1,8),copies=rng.randint(1,2)) for i in range(3)]
 cases.append(dict(rooms=rooms,books=books))

def assign(states, rooms, ceilings, book, home):
    # A future placement depends only on counts. Keep the cheapest route
    # to each vector. New donations cost zero wherever they are assigned.
    out = {}
    for j,r in enumerate(rooms):
        if book['lang'] not in r['langs'] or not r['low']<=book['level']<=r['high']:
            continue
        for vector,cost in states.items():
            if vector[j]>=ceilings[j]:
                continue
            key=vector[:j]+(vector[j]+1,)+vector[j+1:]
            out[key]=min(out.get(key,999),cost+int(home is not None and j!=home))
    return out

goals=[[2,3],[67,100],[3,4],[4,5],[9,10],[1,1]]
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page()
    page.goto((Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).with_name('packing.html')).resolve().as_uri())
    page.context.set_offline(True)
    cases.append(page.evaluate('sampleData'))
    result=page.evaluate("""([cases, goals])=>{
      let tested=0, possible=0, recipient=0, instructions=0, sample=[]
      for(const data of cases){
        const c=CrateFair.allocate(data)
        for(const [n,d] of goals)for(const lang of ['en','es'])for(let level=1;level<=8;level++){
          const offer={lang,level}, {gain}=batchLimit(data,c,n,d,offer)
          const path=offerRoute(data,c,n,d,offer)
          tested++
          if(Boolean(gain)!==Boolean(path.length))throw Error('Feasibility mismatch')
          if(!gain)continue
          possible++
          const plan=boxPlan(data,c,n,d,offer,1)
          const delta=plan.donations.slice()
          for(const t of plan.transfers){delta[t.from]-=t.copies;delta[t.to]+=t.copies}
          if(plan.moved!==path.length-1)throw Error('Move count mismatch')
          const winner=delta.indexOf(1), last=path[path.length-1].room
          if(winner!==last){
            recipient++
            if(data===cases[cases.length-1]) sample.push([n,d,lang,level,data.rooms[last].name,data.rooms[winner].name])
          }
          const matches=plan.donations[path[0].room]===1 && path.slice(1).every((step,i)=>
            plan.transfers.some(t=>t.from===path[i].room && t.to===step.room && t.lot===step.lot && t.copies===1))
          if(!matches)instructions++
        }
      }
      return {tested,possible,recipient,instructions,sample}
    }""",[cases,goals])
    browser.close()
    print(result)
    if len(sys.argv)==1:
        assert result['tested']==5856 and result['possible']>0
        assert result['recipient']==result['instructions']==0
