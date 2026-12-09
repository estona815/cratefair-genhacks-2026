'use strict';
const CrateFair = (() => {
  const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  function sheetRows(text) {
    const source = text.replace(/^\uFEFF/, '').replace(/^[\r\n]+|[\r\n]+$/g, '');
    const header = source.split(/[\r\n]/, 1)[0];
    const separator = header.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', quoted = false, closed = false;
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (quoted) {
        if (ch !== '"') cell += ch;
        else if (source[i + 1] === '"') { cell += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === separator || ch === '\n' || ch === '\r') {
        row.push(closed ? cell : cell.trim());
        cell = ''; closed = false;
        if (ch !== separator) {
          rows.push(row); row = [];
          if (ch === '\r' && source[i + 1] === '\n') i++;
        }
      } else if (closed) {
        throw Error('Unexpected text after a closing quote in record ' + (rows.length + 1) + '.');
      } else if (ch === '"' && !cell) {
        quoted = true;
      } else {
        // Hand-entered names can contain a literal quote after the first character.
        cell += ch;
      }
    }
    if (quoted) throw Error('Missing closing quote in record ' + (rows.length + 1) + '.');
    row.push(closed ? cell : cell.trim());
    rows.push(row);
    return rows;
  }

  function parseRows(text, headers, make) {
    const rows = sheetRows(text);
    const header = rows.shift();
    if (header.length !== headers.length || headers.some((key,i)=>key!==header[i]))
      throw Error('Expected header: ' + headers.join(' | '));
    // Spreadsheet selections may include empty rows after the entered records.
    while (rows.length && rows[rows.length - 1].every(cell => !cell.trim())) {
      rows.pop();
    }
    if (!rows.length || rows.length > 12) throw Error('Enter 1 to 12 data rows per sheet.');
    const ids = new Map();
    const result = rows.map((cells,index) => {
      cells[0] = cells[0].trim().normalize('NFC');
      if (cells.length !== headers.length || cells.some(v => !v.trim() || v.length > 64 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)))
        throw Error('Check the spreadsheet cells on row ' + (index+2) + '.');
      // A label needs a visible base character, but may also include joiners or accents.
      if (!/[^\s\p{Default_Ignorable_Code_Point}\p{Mark}]/u.test(cells[0]))
        throw Error('Use a visible name on row ' + (index+2) + '.');
      // Break controls and no-break spaces can leave printed labels indistinguishable.
      const labelKey = cells[0].replace(/[\u200B\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ');
      if (ids.has(labelKey)) {
        const kind = ids.get(labelKey) === cells[0] ? 'Duplicate name' : 'Names look identical';
        throw Error(kind + ' on row ' + (index+2) + ': ' + labelKey);
      }
      ids.set(labelKey, cells[0]);
      try {
        return make(cells);
      } catch (error) {
        throw Error('Row ' + (index+2) + ' · ' + error.message, {cause:error});
      }
    });
    return result.sort((a,b) => compare(a.name,b.name));
  }
  function integer(s,min,max,field) {
    const n = Number(s);
    if (!/^([1-9][0-9]*|0)$/.test(s) || n < min || n > max)
      throw Error(field + ': expected a whole number from ' + min + ' to ' + max + '.');
    return n;
  }
  function language(s,field) {
    if (!/^[a-z]{2,3}$/.test(s)) throw Error(field + ': use a lowercase code, for example en, es or ko.');
    return s;
  }
  function identifiedSheet(name, text, headers, make) {
    try {
      return parseRows(text, headers, make);
    } catch (error) {
      error.sheet = name;
      throw error;
    }
  }
  function parse(inventory, requests) {
    const books = identifiedSheet('inventory',inventory,['lot','language','level','copies'], ([name,lang,level,copies]) =>
      ({name,lang:language(lang,'Language'),level:integer(level,1,8,'Reading level'),copies:integer(copies,0,24,'Copies')}));
    const rooms = identifiedSheet('requests',requests,['room','languages','low','high','requested'], ([name,langs,low,high,requested]) => {
      const accepted = langs.split('|').map(code => language(code,'Languages'));
      low=integer(low,1,8,'Lowest reading level'); high=integer(high,1,8,'Highest reading level');
      if (low > high) throw Error('Reading range: the lowest level cannot exceed the highest level.');
      if (new Set(accepted).size !== accepted.length) throw Error('Languages: remove repeated codes.');
      return {name,langs:accepted,low,high,requested:integer(requested,1,16,'Requested copies')};
    });
    return {books,rooms};
  }
  const eligible = (b,r) => r.langs.includes(b.lang) && r.low <= b.level && b.level <= r.high;

  // Successive shortest augmenting paths. Reverse edges let a later placement move
  // a flexible lot out of a box when a more restricted request needs it.
  function allocate(data) {
    const {books,rooms}=data, firstRoom=1+books.length, sink=firstRoom+rooms.length;
    const graph=Array.from({length:sink+1},()=>[]);
    function edge(from,to,capacity,cost) {
      const forward={to,cap:capacity,cost,rev:graph[to].length,initial:capacity};
      graph[to].push({to:from,cap:0,cost:-cost,rev:graph[from].length,initial:0});
      graph[from].push(forward); return forward;
    }
    // Ratios are compared by integer cross-products. Each threshold digit counts
    // rooms reaching it; lower thresholds get more significant, carry-free digits.
    const levels = rooms.flatMap(r=>Array.from({length:r.requested},(_,i)=>[i+1,r.requested]))
      .sort(([a,b],[c,d])=>a*d-c*b)
      .filter(([a,b],i,list)=>i===0 || a*list[i-1][1] !== list[i-1][0]*b);
    const base=BigInt(rooms.length+1);
    const weights=levels.map((_,i)=>base**BigInt(levels.length-1-i));
    const routes=[];
    books.forEach((b,i)=>{
      edge(0,i+1,b.copies,0n);
      rooms.forEach((r,j)=>{if(eligible(b,r)) routes.push({i,j,arc:edge(i+1,firstRoom+j,b.copies,0n)});});
    });
    rooms.forEach((r,j)=>{
      for(let unit=1;unit<=r.requested;unit++) {
        let reward=0n;
        levels.forEach(([a,b],i)=>{
          if ((unit-1)*b<a*r.requested && a*r.requested<=unit*b) reward+=weights[i];
        });
        edge(firstRoom+j,sink,1,-reward);
      }
    });
    while(true) {
      const dist=Array(graph.length).fill(null), prev=Array(graph.length);
      dist[0]=0n;
      for(let pass=1;pass<graph.length;pass++) {
        let changed=false;
        graph.forEach((list,u)=>{
          if(dist[u]===null || u===sink) return;
          list.forEach((arc,k)=>{
            if(arc.cap===0 || arc.to===0) return;
            const next=dist[u]+arc.cost;
            if(dist[arc.to]===null || next<dist[arc.to]){
              dist[arc.to]=next; prev[arc.to]=[u,k]; changed=true;
            }
          });
        });
        if(!changed)break;
      }
      if(dist[sink]===null) break;
      for(let v=sink;v!==0;) {
        const [u,k]=prev[v],arc=graph[u][k];arc.cap--;graph[v][arc.rev].cap++;v=u;
      }
    }
    const matrix=rooms.map(()=>books.map(()=>0));
    routes.forEach(({i,j,arc})=>{matrix[j][i]=arc.initial-arc.cap;});
    return summarize(data,matrix);
  }
  function summarize(data,matrix) {
    const {rooms,books}=data;
    const boxes=rooms.map((r,j)=>{
      const filled=matrix[j].reduce((a,b)=>a+b,0);
      const compatible=books.filter(b=>eligible(b,r)).reduce((s,b)=>s+b.copies,0);
      const lines=books.flatMap((b,i)=>matrix[j][i] ? [{lot:b.name,count:matrix[j][i]}] : []);
      return {room:r.name,requested:r.requested,filled,compatible,lines};
    });
    const remaining=books.map((b,i)=>({lot:b.name,count:b.copies-matrix.reduce((s,row)=>s+row[i],0)})).filter(b=>b.count);
    return {boxes,remaining,packed:boxes.reduce((s,b)=>s+b.filled,0),demand:rooms.reduce((s,r)=>s+r.requested,0),
      minimum:Math.min(...boxes.map(b=>b.filled/b.requested))};
  }
  function firstFit(data) {
    const left=data.books.map(b=>b.copies);
    return summarize(data,data.rooms.map(r=>{
      let need=r.requested;
      return data.books.map((b,i)=>{
        const count=eligible(b,r)?Math.min(need,left[i]):0;left[i]-=count;need-=count;return count;
      });
    }));
  }
  return {parse,eligible,allocate,firstFit};
})();
if(typeof module!=='undefined') module.exports=CrateFair;
