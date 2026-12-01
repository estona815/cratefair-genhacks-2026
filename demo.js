const sampleInventory = [
  ['lot','language','level','copies'],
  ['Atlas of Tides','en',3,3],['Cuentos del Sol','es',2,2],
  ['Little Comet','en',1,3],['Night Index','en',7,2],['Paper Planet','en',2,2],
].map(r=>r.join('\t')).join('\n');
const sampleRequests = [
  ['room','languages','low','high','requested'],
  ['Alder','en',1,4,5],['Birch','en',1,1,3],['Cedar','es',1,3,3],['Willow','en|es',2,4,4],
].map(r=>r.join('\t')).join('\n');
if(typeof module!=='undefined') module.exports={sampleInventory,sampleRequests};
