"""Run python3 -B equal_moves.py in the extracted folder with Playwright Chromium.
Find every room-count vector with minimum movement for small synthetic cases.
Generated with OpenAI Codex under participant direction. No school data.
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
    actual=page.evaluate("""([cases,goals])=>cases.map(data=>{
      const c=CrateFair.allocate(data), offers=[]
      for(const [n,d] of goals)for(const lang of ['en','es'])for(let level=1;level<=8;level++){
        const offer={lang,level}, {gain}=batchLimit(data,c,n,d,offer)
        offers.push(Array.from({length:gain},(_,i)=>boxPlan(data,c,n,d,offer,i+1)))
      }
      return [c.boxes,offers]
    })""",[cases,goals])
    browser.close()

tested=ties=different_floor=lower_floor=suboptimal=0
for case,(data,(boxes,offers)) in enumerate(zip(cases,actual)):
    rooms=data['rooms']
    books={b['name']:b for b in data['books']}
    lo=tuple(b['filled'] for b in boxes)
    def floor(v):
        return min(Fraction(a,r['requested']) for a,r in zip(v,rooms))
    for g,(num,den) in enumerate(goals):
        hi=[max(x,(r['requested']*num+den-1)//den) for x,r in zip(lo,rooms)]
        packed={(0,)*len(rooms):0}
        for home,box in enumerate(boxes):
            for line in box['lines']:
                for _ in range(line['count']):
                    packed=assign(packed,rooms,hi,books[line['lot']],home)
        for j,(lang,level) in enumerate(product(['en','es'],range(1,9))):
            states=packed
            for k,plan in enumerate(offers[g*16+j],1):
                states=assign(states,rooms,hi,dict(lang=lang,level=level),None)
                feasible={v:c for v,c in states.items() if all(x>=y for x,y in zip(v,lo))}
                moves=min(feasible.values())
                winners=sorted(v for v,c in feasible.items() if c==moves)
                chosen=[x+y for x,y in zip(lo,plan['donations'])]
                for t in plan['transfers']:
                    chosen[t['from']]-=t['copies']
                    chosen[t['to']]+=t['copies']
                assert plan['moved']==moves and tuple(chosen) in winners
                floors=list(map(floor,winners))
                def shares(v):
                    return sorted(Fraction(a,r['requested']) for a,r in zip(v,rooms))
                suboptimal+=shares(chosen)<max(map(shares,winners))
                tested+=1
                ties+=len(winners)>1
                different_floor+=max(floors)>min(floors)
                lower_floor+=floor(chosen)<max(floors)
                if case==60 and len(winners)>1:
                    print('Sample',goals[g],lang,level,k,'moves',moves,'chosen',chosen,'options',winners,'floors',list(map(str,floors)))
assert tested==6832
print('Tested, multiple vectors, different floors, displayed below best tied floor')
print(tested,ties,different_floor,lower_floor)

print('Below best sorted shares among minimum-move vectors',suboptimal)
