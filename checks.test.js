'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parse,allocate,firstFit,eligible}=require('./allocation');
const {sampleInventory,sampleRequests}=require('./demo');
const demo=()=>parse(sampleInventory,sampleRequests);
function verify(data,result) {
  const used=new Map();
  for(const box of result.boxes) {
    const room=data.rooms.find(r=>r.name===box.room);
    assert.ok(box.filled<=room.requested);assert.equal(box.filled,box.lines.reduce((a,x)=>a+x.count,0));
    box.lines.forEach(({lot,count})=>{
      const b=data.books.find(b=>b.name===lot);
      assert.ok(count>0 && Number.isInteger(count) && eligible(b,room));used.set(lot,(used.get(lot)||0)+count);
    });
  }
  for(const b of data.books) assert.equal((used.get(b.name)||0)+(result.remaining.find(x=>x.lot===b.name)?.count||0),b.copies);
}
test('demo raises the lowest share with equal total packing',()=>{
  const d=demo(),p=allocate(d),b=firstFit(d);
  assert.equal(p.packed,10);assert.equal(b.packed,10);assert.equal(p.minimum,0.6);assert.equal(b.minimum,1/3);
  assert.deepEqual(p.remaining,[{lot:'Night Index',count:2}]);verify(d,p);
});
test('one flexible lot is rerouted to preserve a restricted language request',()=>{
  const d={books:[{name:'A',lang:'en',level:2,copies:1},{name:'B',lang:'es',level:2,copies:1}],
    rooms:[{name:'Broad',langs:['en','es'],low:1,high:2,requested:1},{name:'English',langs:['en'],low:2,high:2,requested:1}]};
  assert.equal(firstFit(d).packed,1);const r=allocate(d);assert.equal(r.packed,2);verify(d,r);
});
test('absence of all compatible inventory yields explicit zero coverage',()=>{
  const d=demo();d.books.forEach(b=>b.lang='ko');const p=allocate(d);assert.equal(p.packed,0);assert.equal(p.minimum,0);verify(d,p);
});
test('file row permutation does not prioritize entry order',()=>{
  const reorder=text=>{const [head,...rows]=text.split('\n');return [head,...rows.reverse()].join('\n');};
  assert.deepEqual(allocate(demo()),allocate(parse(reorder(sampleInventory),reorder(sampleRequests))));
});
test('reject duplicate labels, invalid bands and unsupported units',()=>{
  for(const s of [sampleInventory+'\nNight Index\ten\t2\t1',sampleInventory.replace('en\t3\t3','en\t0\t3'),sampleInventory.replace('en\t3\t3','en\t3\t1.3')])assert.throws(()=>parse(s,sampleRequests));
  assert.throws(()=>parse(sampleInventory,sampleRequests.replace('en|es','en|en')));assert.throws(()=>parse(sampleInventory,sampleRequests.replace('en\t1\t4','en\t6\t4')));
});
function order(a,b) {
  for(let i=0;i<a.length;i++) {if(a[i]!==b[i]) return a[i]>b[i]?1:-1;}
  return 0;
}
// Enumerate every placement, including the choice to leave a copy unused.
// This oracle shares no graph, frequency threshold, or optimization code.
function oracle(d) {
  const list=d.books.flatMap(b=>Array(b.copies).fill(b));
  const counts=d.rooms.map(()=>0);let best=null;
  function visit(k) {
    if(k===list.length){
      const ratios=counts.map((n,i)=>n/d.rooms[i].requested).sort((a,b)=>a-b);
      if(!best||order(ratios,best)>0)best=ratios;return;
    }
    visit(k+1);const b=list[k];d.rooms.forEach((r,i)=>{
      if(counts[i]>=r.requested || !r.langs.includes(b.lang) || b.level<r.low || b.level>r.high)return;
      counts[i]++;visit(k+1);counts[i]--;
    });
  }
  visit(0);return best;
}
test('256 seeded small inventories equal independent exhaustive optima',()=>{
  let state=41991;const draw=n=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(state/4294967296*n);};
  for(let i=0;i<256;i++){
    const books=Array.from({length:3},(_,j)=>({name:'L'+j,lang:draw(2)?'en':'es',level:1+draw(2),copies:draw(3)}));
    const rooms=Array.from({length:3},(_,j)=>({name:'R'+j,langs:[['en'],['es'],['en','es']][draw(3)],low:1,high:1+draw(2),requested:1+draw(4)}));
    const d={books,rooms},p=allocate(d);verify(d,p);assert.deepEqual(p.boxes.map(b=>b.filled/b.requested).sort((a,b)=>a-b),oracle(d),'fixture '+i);
  }
});
test('largest permitted sheets preserve inventory and finish',()=>{
  const books=Array.from({length:12},(_,i)=>({name:'L'+i,lang:'en',level:i%8+1,copies:24}));
  const rooms=Array.from({length:12},(_,i)=>({name:'R'+i,langs:['en'],low:1,high:8,requested:16}));
  const d={books,rooms},p=allocate(d);assert.equal(p.packed,192);assert.equal(p.minimum,1);verify(d,p);
});
