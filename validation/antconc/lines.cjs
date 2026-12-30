// Export the production lines privately, before paging or sampling.
const A = require('../../docs/assets/analysis-records.js');
const fs = require('node:fs');
const docs = fs.readdirSync('evidence/corpus').sort().map(id=>({
  id,recordId:id,text:fs.readFileSync('evidence/corpus/'+id,'utf8')
}));
const plan = JSON.parse(fs.readFileSync('evidence/plan.json','utf8'));
for (const mode of ['symmetric','antconc443']) {
const results = plan.map(({q,w,exact,sort})=>{
  const lines=A.kwic(docs,q,w,exact,Infinity,'antconc443',mode);
  return A.kwicView(lines,sort).map(({doc,left,hit,right,start,end,position,leftKey,rightKey,number})=>
    [doc.id,left,hit,right,start,end,position,leftKey,rightKey,number]);
});
fs.writeFileSync('evidence/'+mode+'.json',JSON.stringify(results));
}
