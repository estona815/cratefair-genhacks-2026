'use strict';
const CrateFair = (() => {
  const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  function parseRows(text, headers, make) {
    const rows = text.replace(/\r\n?/g, '\n').trim().split('\n');
    if (rows.shift() !== headers.join('\t')) throw Error('Expected header: ' + headers.join(' | '));
    if (!rows.length || rows.length > 12) throw Error('Enter 1 to 12 data rows per sheet.');
    const ids = new Set();
    const result = rows.map((line,index) => {
      const cells = line.split('\t').map(cell => cell.trim());
      if (cells.length !== headers.length || cells.some(v => !v || v.length > 64 || /[\x00-\x1f\x7f]/.test(v)))
        throw Error('Check the tab-separated cells on row ' + (index+2) + '.');
      if (ids.has(cells[0])) throw Error('Duplicate name on row ' + (index+2) + ': ' + cells[0]);
      ids.add(cells[0]);
      return make(cells);
    });
    return result.sort((a,b) => compare(a.name,b.name));
  }
  function integer(s,min,max) {
    const n = Number(s);
    if (!/^([1-9][0-9]*|0)$/.test(s) || n < min || n > max) throw Error('Expected a whole number from ' + min + ' to ' + max + '.');
    return n;
  }
  function language(s) {
    if (!/^[a-z]{2,3}$/.test(s)) throw Error('Use a lowercase language code, for example en, es or ko.');
    return s;
  }
  function parse(inventory, requests) {
    const books = parseRows(inventory,['lot','language','level','copies'], ([name,lang,level,copies]) =>
      ({name,lang:language(lang),level:integer(level,1,8),copies:integer(copies,0,24)}));
    const rooms = parseRows(requests,['room','languages','low','high','requested'], ([name,langs,low,high,requested]) => {
      const accepted = langs.split('|').map(language); low=integer(low,1,8); high=integer(high,1,8);
      if (low > high || new Set(accepted).size !== accepted.length) throw Error('Check the reading range or repeated languages for ' + name + '.');
      return {name,langs:accepted,low,high,requested:integer(requested,1,16)};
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
