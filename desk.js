'use strict';
const get=id=>document.getElementById(id);
function node(tag,txt,cls) {
  const el=document.createElement(tag);
  if(txt!==null) el.textContent=txt;
  if(cls) el.className=cls;
  return el;
}
let sheets={inventory:sampleInventory,requests:sampleRequests}, plan;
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
function render(data,isSample) {
  plan=CrateFair.allocate(data);
  const baseline=CrateFair.firstFit(data);
  get('sheet').textContent=isSample?'Sample donation':'Your donation';
  const percent=v=>Math.round(100*v)+'%';
  get('packed').textContent=plan.packed+' / '+plan.demand;
  get('floor').textContent=percent(plan.minimum);
  get('unused').textContent=plan.remaining.reduce((n,x)=>n+x.count,0);
  get('coverage').replaceChildren(); get('boxes').replaceChildren();
  for(const b of plan.boxes) {
    const row=node('div',null,'row'),head=node('div',null,'row-head'),track=node('div',null,'track'),bar=node('div',null,'bar');
    head.append(node('span',b.room,'room-name'),node('span',b.filled+' / '+b.requested,'ratio'));
    bar.style.width=(b.filled/b.requested*100)+'%';track.append(bar);row.append(head,track);get('coverage').append(row);
    const box=node('div',null,'slip'),title=node('div',null,'slip-head');
    title.append(node('strong',b.room),node('span',b.filled+(b.filled===1?' copy':' copies')));box.append(title);
    box.append(node('p',b.lines.map(l=>l.count+' × '+l.lot).join('  ·  ') || 'No books assigned.'));
    if(b.filled<b.requested)box.append(node('small',shortage(b)));
    get('boxes').append(box);
  }
  get('comparison').textContent='Filling rooms alphabetically, with lots in alphabetical order, leaves the lowest room at '+percent(baseline.minimum)+'. This plan reaches '+percent(plan.minimum)+'.';
  get('left').textContent=plan.remaining.map(b=>b.count+' × '+b.lot).join(' · ') || 'Every donated copy is assigned.';
  get('notice').textContent='Plan updated. '+plan.packed+' copies allocated.';
}
get('edit').onclick=()=>{get('error').textContent='';get('inventory').value=sheets.inventory;get('requests').value=sheets.requests;get('editor').showModal();};
get('cancel').onclick=()=>get('editor').close();
get('reset').onclick=()=>{get('inventory').value=sampleInventory;get('requests').value=sampleRequests;get('error').textContent='';};
get('editForm').onsubmit=e=>{
  e.preventDefault();const inventory=get('inventory').value,requests=get('requests').value;
  try{const data=CrateFair.parse(inventory,requests);render(data,inventory===sampleInventory&&requests===sampleRequests);sheets={inventory,requests};get('editor').close();}
  catch(error){get('error').textContent=error.message;}
};
get('print').onclick=()=>window.print();
get('download').onclick=()=>{
  // Avoid spreadsheet formula execution when a pasted label is later opened in a sheet app.
  const tsvCell=value=>{
    // Prefix formula-like text before adding TSV quotes.
    const text=String(value);
    const safe=/^[=+@-]/.test(text)?"'"+text:text;
    return /["\t\r\n]/.test(safe)?'"'+safe.replace(/"/g,'""')+'"':safe;
  };
  const rows=[['room','lot','copies','requested','missing','note']];
  for(const b of plan.boxes) {
    const lines=b.lines.length?b.lines:[{lot:'',count:0}];
    lines.forEach((line,i)=>rows.push([b.room,line.lot,line.count,i?'':b.requested,i?'':b.requested-b.filled,i?'':shortage(b)]));
  }
  plan.remaining.forEach(b=>rows.push(['',b.lot,b.count,'','','unassigned']));
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(tsvCell).join('\t')).join('\n')+'\n'],{type:'text/tab-separated-values;charset=utf-8'}));
  const a=node('a',null);a.href=url;a.download='cratefair-packing.tsv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
render(CrateFair.parse(sampleInventory,sampleRequests),true);
