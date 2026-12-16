// Synthetic room and lot order sensitivity. Run node order.cjs or add --json.
// No real classroom data. Code and checks generated with OpenAI Codex.
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const {parse,eligible}=require('./allocation.js')
const {sampleInventory,sampleRequests}=require('./demo.js')
const {books,rooms}=parse(sampleInventory,sampleRequests)
const source=JSON.parse(execFileSync(process.execPath,[require.resolve('./compare.cjs'),'--json']))
const permutations=a=>a.length===0?[[]]:a.flatMap(i=>permutations(a.filter(x=>x!==i)).map(t=>[i,...t]))
const turns=permutations(rooms.map((_,i)=>i))
const lots=permutations(books.map((_,j)=>j).filter(j=>rooms.some(r=>eligible(books[j],r))))
const scores=counts=>counts.map((v,i)=>60*v/rooms[i].requested).sort((a,b)=>a-b)
const sum=a=>a.reduce((x,y)=>x+y,0)
const cases=source.map(({stock,solver,cycle})=>{
 const target=scores(solver)
 const runs=turns.flatMap(order=>lots.map(priority=>{
  const available=stock.slice(),filled=rooms.map(()=>0)
  let changed
  do {
   changed=false
   for(const i of order){
    if(filled[i]>=rooms[i].requested)continue
    const j=priority.find(k=>available[k] && eligible(books[k],rooms[i]))
    if(j!==undefined){available[j]--;filled[i]++;changed=true}
   }
  }while(changed)
  const vector=scores(filled)
  const first=vector.findIndex((v,k)=>v!==target[k])
  assert.ok(first<0 || vector[first]<target[first])
  return {filled,minimum:vector[0],sameProfile:first<0,packed:sum(filled)}
 }))
 assert.deepEqual(runs[0].filled,cycle)
 return {stock,solver,cycle,target,runs}
})
const fixed=cases[0].runs.map((_,i)=>({
 rooms:turns[Math.floor(i/lots.length)].map(j=>rooms[j].name),
 lots:lots[i%lots.length].map(j=>books[j].name),
 matches:cases.filter(c=>c.runs[i].minimum===c.target[0]).length,
 profiles:cases.filter(c=>c.runs[i].sameProfile).length,
 fewer:cases.filter(c=>c.runs[i].packed<sum(c.solver)).length
}))
assert.equal(fixed.length,576)
assert.equal(fixed[0].matches,66)
const best=Math.max(...fixed.map(f=>f.matches))
const result={fixed,variants:cases.map(c=>({stock:c.stock,solver:c.solver,cycle:c.cycle,
 matches:c.runs.filter(r=>r.minimum===c.target[0]).length,
 profiles:c.runs.filter(r=>r.sameProfile).length,
 roomOnly:c.runs.filter((r,i)=>i%24===0&&r.minimum===c.target[0]).length,
 fewer:c.runs.filter(r=>r.packed<sum(c.solver)).length}))}
if(process.argv.includes('--json'))console.log(JSON.stringify(result))
else console.log({standard:fixed[0],best:fixed.find(f=>f.matches===best),worst:Math.min(...fixed.map(f=>f.matches)),bestCount:fixed.filter(f=>f.matches===best).length,
 original:result.variants[40],noMatch:result.variants.filter(v=>!v.matches).length,
 noProfile:result.variants.filter(v=>!v.profiles).length,roomNotEnough:result.variants.filter(v=>!v.roomOnly).length})
