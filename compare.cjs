// Run: node compare.cjs [--json]. No dependencies or network.
// Synthetic sensitivity study. The four usable lots each vary by -1, 0, +1.
// Night Index is incompatible, so varying it would repeat identical cases.
// Keep the same rooms and alphabetical tie order in all 81 comparisons.
// Code and analysis assisted by OpenAI Codex.
const {parse, eligible, allocate, firstFit} = require('./allocation.js')
const {sampleInventory, sampleRequests} = require('./demo.js')
const assert = require('node:assert/strict')
const sample = parse(sampleInventory, sampleRequests)

function pack({books,rooms}, priority) {
  const left = books.map(b=>b.copies)
  const filled = rooms.map(()=>0)
  const accepts = rooms.map(r=>books.map(b=>eligible(b,r)))
  const available = i=>filled[i]<rooms[i].requested &&
    left.some((n,j)=>n>0 && accepts[i][j])
  const ids = rooms.map((_,i)=>i)
  for (;;) {
    const open = ids.filter(available)
    if (!open.length) return filled
    if (priority) {
      // Lowest current fraction, then fewest remaining eligible copies.
      const supply = i=>left.reduce((s,n,j)=>s+(accepts[i][j]?n:0),0)
      open.sort((i,j)=>filled[i]*rooms[j].requested-filled[j]*rooms[i].requested ||
        supply(i)-supply(j) || i-j)
      open.length=1
    }
    for (const i of open) {
      if (!available(i)) continue
      const options = left.map((_,j)=>j).filter(j=>left[j]>0 && accepts[i][j])
      if (priority) {
        // Prefer the lot needed by the fewest still-unfilled rooms.
        const uses = j=>ids.filter(k=>filled[k]<rooms[k].requested && accepts[k][j]).length
        options.sort((x,y)=>uses(x)-uses(y) || x-y)
      }
      left[options[0]]--
      filled[i]++
    }
  }
}
const rows=[]
const counts = result=>result.boxes.map(b=>b.filled)
// All four request sizes divide 60, so this comparison is exact.
const floor = counts=>Math.min(...counts.map((n,i)=>n*60/sample.rooms[i].requested))
for(let x=0;x<81;x++){
  let code=x
  const books=sample.books.map(b=>{
    if(!sample.rooms.some(r=>eligible(b,r)))return {...b}
    const change=code%3-1
    code=Math.floor(code/3)
    return {...b,copies:b.copies+change}
  })
  const data={books,rooms:sample.rooms}
  const row={stock:books.map(b=>b.copies),first:counts(firstFit(data)),
    cycle:pack(data,false),priority:pack(data,true),solver:counts(allocate(data))}
  rows.push(row)
}
assert.equal(new Set(rows.map(r=>r.stock.join(','))).size,81)
if(process.argv.includes('--json')) console.log(JSON.stringify(rows))
else {
  console.log('Synthetic sample variants. Strict gains in the lowest filled share:')
  for(const policy of ['first','cycle','priority']){
    const wins=rows.filter(r=>floor(r.solver)>floor(r[policy])).length
    const ties=rows.filter(r=>floor(r.solver)===floor(r[policy])).length
    assert.equal(wins+ties,81)
    console.log(policy,{wins,ties})
  }
  console.log('Lot order:',sample.books.map(b=>b.name))
  console.log('Room order:',sample.rooms.map(r=>r.name))
  console.log('Original sample:',rows[40])
  console.log('One extra Little Comet:',rows[49])
  console.log('Use --json for all counts. These are related examples, not school outcomes.')
}
