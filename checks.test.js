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
test('canonically equivalent room or lot labels are duplicates within their own sheet', () => {
  const inventoryHeader = 'lot\tlanguage\tlevel\tcopies';
  const requestHeader = 'room\tlanguages\tlow\thigh\trequested';
  const lot = 'École\tfr\t2\t4';
  const classroom = 'École\tfr\t2\t2\t2';
  const inventory = [inventoryHeader, lot].join('\n');
  const requests = [requestHeader, classroom, 'Zinnia\tfr\t2\t2\t2'].join('\n');

  assert.throws(() => parse(inventory, requests + '\n' + classroom.normalize('NFD')),
    /Duplicate name on row 4: École/);
  assert.throws(() => parse(inventory + '\n' + lot.normalize('NFD'), requests),
    /Duplicate name on row 3: École/);

  // A classroom and a lot may share a name. Different accents remain distinct.
  const distinctRequests = requests.replace('Zinnia', 'Ecole');
  const result = allocate(parse(inventory.normalize('NFD'), distinctRequests.normalize('NFD')));
  assert.deepEqual(result.boxes.map(box => [box.room, box.filled, box.lines[0].lot]),
    [['Ecole', 2, 'École'], ['École', 2, 'École']]);
});
test('packing labels need a visible character and preserve valid joined names', () => {
  const inventory = name => 'lot,language,level,copies\n' + name + ',en,2,1';
  const requests = name => 'room,languages,low,high,requested\n' + name + ',en,2,2,1';
  for (const hidden of ['\u200B', '\uFE0F', '\u200D\u0301']) {
    assert.throws(() => parse(inventory(hidden), requests('Room A')), {
      sheet: 'inventory', message: 'Use a visible name on row 2.',
    });
    assert.throws(() => parse(inventory('Lot A'), requests(hidden)), {
      sheet: 'requests', message: 'Use a visible name on row 2.',
    });
  }
  const lot = '👩‍🏫 Donation';
  const room = 'École 한글';
  const plan = allocate(parse(inventory(lot), requests(room)));
  assert.equal(plan.boxes[0].room, room);
  assert.deepEqual(plan.boxes[0].lines, [{lot, count: 1}]);
});
function order(a,b) {
  for(let i=0;i<a.length;i++) {if(a[i]!==b[i]) return a[i]>b[i]?1:-1;}
  return 0;
}
test('names differing only by invisible break markers cannot share a sheet', () => {
  const inventory = 'lot,language,level,copies\nAtlas,en,2,2';
  const requests = 'room,languages,low,high,requested\nOak,en,2,2,1';
  for (const marker of ['\u200B', '\u2060', '\uFEFF']) {
    assert.throws(() => parse(inventory, requests + '\nO' + marker + 'ak,en,2,2,1'), {
      sheet: 'requests', message: 'Names look identical on row 3: Oak',
    });
    assert.throws(() => parse(inventory + '\nAt' + marker + 'las,en,2,1', requests), {
      sheet: 'inventory', message: 'Names look identical on row 3: Atlas',
    });
  }
  // A distinct label keeps its marker rather than rewriting the supplied text.
  const plan = allocate(parse(inventory, requests + '\nB\u200Birch,en,2,2,1'));
  assert.deepEqual(plan.boxes.map(box => box.room), ['B\u200Birch', 'Oak']);
  const glyphVariants = allocate(parse(inventory, requests + '\n👩‍🏫,en,2,2,1\n👩🏫,en,2,2,1'));
  assert.equal(glyphVariants.boxes.length, 3);
});
test('ordinary and no-break spaces cannot create indistinguishable packing labels', () => {
  const inventory = 'lot,language,level,copies\nAtlas A,en,2,2';
  const requests = 'room,languages,low,high,requested\nOak A,en,2,2,1';
  assert.throws(() => parse(inventory, requests + '\nOak\u00a0A,en,2,2,1'), {
    sheet: 'requests', message: 'Names look identical on row 3: Oak A',
  });
  assert.throws(() => parse(inventory + '\nAtlas\u00a0A,en,2,1', requests), {
    sheet: 'inventory', message: 'Names look identical on row 3: Atlas A',
  });
  const plan = allocate(parse(inventory.replace('Atlas A', 'Atlas\u00a0A'),
    requests.replace('Oak A', 'Oak\u00a0A')));
  assert.equal(plan.boxes[0].room, 'Oak\u00a0A');
  assert.equal(plan.boxes[0].lines[0].lot, 'Atlas\u00a0A');
});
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

test('quoted spreadsheet records preserve names and logical rows across CSV and TSV', () => {
  for (const separator of [',', '\t']) {
    const field = text => '"' + String(text).replace(/"/g, '""') + '"';
    const sheet = records => '\uFEFF' + records.map(row => row.map(field).join(separator)).join('\r\n') + '\r\n';
    const expectedLot = 'Atlas, "A"\tShelf\r\nBlue';
    const expectedRoom = '"Birch"';
    const inventory = sheet([['lot','language','level','copies'],[expectedLot,'en',2,1]]);
    const requests = sheet([['room','languages','low','high','requested'],[expectedRoom,'en',2,2,1]]);
    const result = allocate(parse(inventory, requests));
    assert.equal(result.packed, 1);
    assert.equal(result.boxes[0].room, expectedRoom);
    assert.deepEqual(result.boxes[0].lines, [{lot:expectedLot,count:1}]);
  }
  // A plain comma sheet does not change quantities, fairness, deterministic ordering or leftovers.
  assert.deepEqual(allocate(parse(sampleInventory.replaceAll('\t',','), sampleRequests)), allocate(demo()));
});

test('spreadsheet and manually typed forms of the same classroom share an identity', () => {
  const inventory = 'lot,language,level,copies\nBook,en,1,2';
  const rows = ['room\tlanguages\tlow\thigh\trequested', '"Room ""B"""\ten\t1\t1\t1',
                'Room "B"\ten\t1\t1\t1', 'Zinnia\ten\t1\t1\t1'];
  assert.throws(() => parse(inventory, rows.join('\n')), /Duplicate name on row 3: Room "B"/);
});

test('malformed quotes, extra trailing columns and forbidden control characters are rejected', () => {
  const header = 'lot\tlanguage\tlevel\tcopies\n';
  for (const name of ['"Book', '"Book"x', '"B""C', '"Book" "other"']) {
    assert.throws(() => parse(header + name + '\ten\t1\t1', sampleRequests), /quot/i);
  }
  assert.throws(() => parse(header + 'Book\ten\t1\t1\t\n', sampleRequests), /cells on row 2/);
  assert.throws(() => parse(header + '"Book\u0001A"\ten\t1\t1', sampleRequests), /cells on row 2/);
  assert.throws(() => parse(header + '"Book\nShelf"\te\tn\t1\t1', sampleRequests), /cells on row 2/);
});

test('empty trailing spreadsheet rows do not count toward the row limit', () => {
  const inventory = 'lot\tlanguage\tlevel\tcopies\n' +
    Array.from({length:12}, (_, i) => 'Lot '+i+'\ten\t3\t1').join('\n');
  const requests = 'room,languages,low,high,requested\nLibrary,en,2,5,2';
  assert.deepEqual(
    parse(inventory+'\n\t\t\t\r\n\t\t\t', requests+'\n,,,,\n   '),
    parse(inventory, requests)
  );
});

test('interior empty rows and incomplete trailing records still fail validation', () => {
  const header = 'lot\tlanguage\tlevel\tcopies\n';
  const book = 'A\ten\t3\t1';
  assert.throws(() => parse(header+'\t\t\t', sampleRequests), /1 to 12 data rows/);
  assert.throws(() => parse(header+book+'\n\t\t\t\nB\ten\t3\t2', sampleRequests), /row 3/);
  assert.throws(() => parse(header+book+'\nB\ten\t3\t', sampleRequests), /row 3/);
});

test('sheet errors locate the logical input row and the field to correct', () => {
  const inventory = 'lot,language,level,copies\n"First\nShelf",en,2,4\nSecond,en,9,5';
  const requests = 'room,languages,low,high,requested\nA,en,1,8,3\nB,en|en,1,8,3';
  assert.throws(() => parse(inventory, sampleRequests), {
    sheet: 'inventory',
    message: 'Row 3 · Reading level: expected a whole number from 1 to 8.',
  });
  assert.throws(() => parse(sampleInventory, requests), {
    sheet: 'requests',
    message: 'Row 3 · Languages: remove repeated codes.',
  });
});
