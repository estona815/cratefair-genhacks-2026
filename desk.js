'use strict';
const get=id=>document.getElementById(id);
function node(tag,txt,cls) {
  const el=document.createElement(tag);
  if(txt!==null) el.textContent=txt;
  if(cls) el.className=cls;
  return el;
}
const sampleData=CrateFair.parse(sampleInventory,sampleRequests);
function sheetKey(data) {
  return JSON.stringify({
    books:data.books,
    rooms:data.rooms.map(room=>({...room,langs:[...room.langs].sort()})),
  });
}
const sampleKey=sheetKey(sampleData);
let sheets={inventory:sampleInventory,requests:sampleRequests}, plan, samplePlan;
const labelMarkers=/[\t\r\n\u200C\u200D]| {2}/;
function packingName(name) {
  if(!labelMarkers.test(name)) return document.createTextNode(name);
  const label=node('span',null,'packing-name');
  label.append(node('span',name,'name-value'));
  const notes=[];
  for(const match of name.matchAll(/\r\n|\r|\n|\t|\u200C|\u200D| {2,}/g)) {
    const gap=match[0];
    const endings={'\n':'LF','\r':'CR','\r\n':'CRLF'};
    let kind;
    if(gap==='\t') kind='Tab';
    else if(endings[gap]) kind='Line break ('+endings[gap]+')';
    else if(gap==='\u200C') kind='Zero-width non-joiner';
    else if(gap==='\u200D') kind='Zero-width joiner';
    else kind=gap.length+' spaces';
    const position=Array.from(name.slice(0,match.index)).length+1;
    notes.push(kind+' at character '+position);
  }
  if(notes.length) label.append(node('span',notes.join(' · '),'name-spacing'));
  return label;
}
function showLots(container,lines,empty) {
  container.replaceChildren();
  if(!lines.some(line=>line.lot.includes('·') || labelMarkers.test(line.lot))) {
    container.textContent=lines.map(line=>line.count+' × '+line.lot).join(' · ') || empty;
    return;
  }
  for(const line of lines) {
    const item=node('span',null,'packing-line');
    const label=packingName(line.lot);
    const title=label.nodeType===Node.TEXT_NODE ? node('span',line.lot,'packing-name') : label;
    item.append(node('span',line.count+' ×'),title);
    container.append(item);
  }
}
function shortage(box) {
  const missing=box.requested-box.filled;
  if(!missing)return '';
  if(!box.compatible)return missing+' missing · no compatible stock.';
  const shortage=Math.min(missing,Math.max(0,box.requested-box.compatible));
  const shared=missing-shortage;
  const parts=[];
  if(shortage)parts.push(shortage+' beyond compatible supply');
  if(shared)parts.push(shared+' shared with other classrooms');
  return missing+' missing · '+parts.join(', ')+'.';
}
// Stable across row permutations. A mix-up check, not a security identifier.
function packingCode(result) {
  const payload=JSON.stringify([result.boxes,result.remaining]);
  let hash=0xcbf29ce484222325n;
  for(const byte of new TextEncoder().encode(payload)) {
    hash=BigInt.asUintN(64,(hash ^ BigInt(byte))*0x100000001b3n);
  }
  return hash.toString(16).padStart(16,'0').toUpperCase().match(/.{4}/g).join('-');
}
// Strictly improving the minimum a/b requires floor(a * demand / b) + 1.
// A single subset with too few distinct copies rules out every rearrangement.
function floorProof(data,result) {
  const lowest=result.boxes.reduce((p,q)=>p.filled*q.requested<=q.filled*p.requested?p:q);
  const a=lowest.filled,b=lowest.requested;
  if(a===b)return {full:true};
  const rooms=data.rooms.map(room=>({
    name:room.name,
    need:Math.floor(a*room.requested/b)+1,
    lots:data.books.reduce((mask,book,i)=>CrateFair.eligible(book,room)?mask|(1<<i):mask,0)
  }));
  let best=null;
  for(let mask=1;mask<1<<rooms.length;mask++){
    const group=rooms.filter((_,i)=>mask&(1<<i));
    if(best && group.length>=best.group.length)continue;
    const union=group.reduce((m,r)=>m|r.lots,0);
    const lots=data.books.filter((book,i)=>book.copies && (union&(1<<i)));
    const need=group.reduce((n,r)=>n+r.need,0);
    const supply=lots.reduce((n,l)=>n+l.copies,0);
    if(need>supply)best={a,b,group,lots,need,supply};
  }
  return best;
}

function explainFloor(data,result) {
  const proof=floorProof(data,result);
  const section=get('floor-proof');
  section.replaceChildren();
  if(!proof){section.hidden=true;return;}
  section.hidden=false;
  if(proof.full){
    section.append(node('h2','Every request is filled'),node('p','Each classroom already has its full requested quantity.'));
    return;
  }
  const {a,b,group,lots,need,supply}=proof;
  section.append(node('h2','Why the minimum stops at '+a+'/'+b),
    node('p','To give every room more than '+a+'/'+b+' of its request, even the group below would need at least '+need+' '+(need===1?'copy':'copies')+'.'));
  const list=node('ul',null);
  for(const r of group){
    const li=node('li',null);
    li.append(packingName(r.name),node('strong',' · '+r.need+' of '+data.rooms.find(x=>x.name===r.name).requested));
    list.append(li);
  }
  const stock=node('p',null);
  showLots(stock,lots.map(l=>({lot:l.name,count:l.copies})),'No compatible copies.');
  section.append(list,node('p','Matching stock, counted once across these rooms'),stock,
    node('p','Available '+supply+' · Required '+need+' · Short by '+(need-supply)+'. Repacking alone cannot raise the minimum.'));
}

function render(data) {
  plan=CrateFair.allocate(data);
  const isSample=sheetKey(data)===sampleKey;
  samplePlan=isSample;
  if(get('floor-proof'))explainFloor(data,plan);
  const baseline=CrateFair.firstFit(data);
  const code=packingCode(plan);
  get('sheet').textContent=(isSample?'Sample donation':'Your donation')+' · Plan '+code;
  const percent=v=>Math.round(100*v)+'%';
  get('packed').textContent=plan.packed+' / '+plan.demand;
  get('floor').textContent=percent(plan.minimum);
  get('unused').textContent=plan.remaining.reduce((n,x)=>n+x.count,0);
  get('coverage').replaceChildren(); get('boxes').replaceChildren();
  for(const b of plan.boxes) {
    const row=node('div',null,'row'),head=node('div',null,'row-head'),track=node('div',null,'track'),bar=node('div',null,'bar');
    const room=node('span',null,'room-name');
    room.append(packingName(b.room));
    head.append(room,node('span',b.filled+' / '+b.requested,'ratio'));
    bar.style.width=(b.filled/b.requested*100)+'%';track.append(bar);row.append(head,track);get('coverage').append(row);
    const box=node('div',null,'slip'),title=node('div',null,'slip-head');
    const roomTitle=node('strong',null);
    roomTitle.append(packingName(b.room));
    box.append(node('p',(isSample?'Sample only · ':'')+'Plan '+code,'sample-print-marker'));
    title.append(roomTitle,node('span',b.filled+(b.filled===1?' copy':' copies')));box.append(title);
    const contents=node('p',null);
    showLots(contents,b.lines,'No books assigned.');box.append(contents);
    if(b.filled<b.requested)box.append(node('small',shortage(b)));
    get('boxes').append(box);
  }
  const roundedTie=baseline.minimum!==plan.minimum && percent(baseline.minimum)===percent(plan.minimum);
  function comparisonShare(result) {
    if(!roundedTie) return percent(result.minimum);
    const room=result.boxes.find(box=>box.filled/box.requested===result.minimum);
    return room.filled+'/'+room.requested+' ('+(100*result.minimum).toFixed(2)+'%)';
  }
  get('comparison').textContent='Filling rooms alphabetically, with lots in alphabetical order, leaves the lowest room at '+comparisonShare(baseline)+'. This plan reaches '+comparisonShare(plan)+'.';
  showLots(get('left'),plan.remaining,'Every donated copy is assigned.');
  get('notice').textContent='Plan updated. '+plan.packed+' copies allocated.';
}
function clearSheetError() {
  get('error').textContent='';
  for (const id of ['inventory','requests']) {
    get(id).removeAttribute('aria-invalid');
    get(id).removeAttribute('aria-errormessage');
  }
}
get('edit').onclick=()=>{clearSheetError();get('inventory').value=sheets.inventory;get('requests').value=sheets.requests;get('editor').showModal();};
get('cancel').onclick=()=>get('editor').close();
get('reset').onclick=()=>{get('inventory').value=sampleInventory;get('requests').value=sampleRequests;clearSheetError();};
get('editForm').addEventListener('input',event=>{
  if (event.target.hasAttribute('aria-invalid')) clearSheetError();
});
get('editForm').onsubmit=e=>{
  e.preventDefault();const inventory=get('inventory').value,requests=get('requests').value;
  clearSheetError();
  try{const data=CrateFair.parse(inventory,requests);render(data);sheets={inventory,requests};get('editor').close();}
  catch(error){
    const sheetLabels={inventory:'Donated lots',requests:'Classroom requests'};
    const label=sheetLabels[error.sheet];
    get('error').textContent=label?label+' · '+error.message:error.message;
    if (label) {
      const field=get(error.sheet);
      field.setAttribute('aria-invalid','true');
      field.setAttribute('aria-errormessage','error');
      field.focus();
    }
  }
};
get('print').onclick=()=>window.print();
get('download').onclick=()=>{
  // Avoid spreadsheet formula execution when a pasted label is later opened in a sheet app.
  const tsvCell=value=>{
    // Escape formula prefixes and literal leading apostrophes before TSV quoting.
    const text=String(value);
    const safe=/^['=+@-]/.test(text)?"'"+text:text;
    return /["\t\r\n]/.test(safe)?'"'+safe.replace(/"/g,'""')+'"':safe;
  };
  const rows=[['room','lot','copies','requested','missing','note']];
  for(const b of plan.boxes) {
    const lines=b.lines.length?b.lines:[{lot:'',count:0}];
    lines.forEach((line,i)=>rows.push([b.room,line.lot,line.count,i?'':b.requested,i?'':b.requested-b.filled,i?'':shortage(b)]));
  }
  plan.remaining.forEach(b=>rows.push(['',b.lot,b.count,'','','unassigned']));
  if(samplePlan) {
    for(const row of rows.slice(1)) {
      row[5]=row[5]?'Sample only · '+row[5]:'Sample only';
    }
  }
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(tsvCell).join('\t')).join('\n')+'\n'],{type:'text/tab-separated-values;charset=utf-8'}));
  const a=node('a',null);a.href=url;
  a.download=(samplePlan?'cratefair-sample-packing-':'cratefair-packing-')+packingCode(plan)+'.tsv';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
render(sampleData);
