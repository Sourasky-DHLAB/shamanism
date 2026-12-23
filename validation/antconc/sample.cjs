// Offline snapshot. Read the same checked-in batches as a fully loaded archive.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const hash = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
const A = require('../../docs/assets/analysis-records.js');
const read = path => fs.readFileSync(__dirname+'/../../docs/'+path,'utf8');
const ctx = vm.createContext({setTimeout,clearTimeout,Image:class {
  set src(_) { this.naturalWidth=this.naturalHeight=1; this.onload(); }
},fetch:async path=>({ok:true,json:async()=>JSON.parse(read(path))})});
ctx.window=ctx;
for(const name of ['media-url','archive-loader']) vm.runInContext(read('assets/'+name+'.js'),ctx);
const seed='shamanism-3e3-sample-1';
const order=(a,b)=>a<b?-1:a>b?1:0;
(async()=>{
  const posts=ctx.ArchiveLoader.flatten(await ctx.ArchiveLoader.load());
  assert.equal(posts.length,2186);
  assert.equal(new Set(posts.map(p=>p.id)).size,posts.length);
  const docs=A.buildDocuments(posts,'both');
  assert.equal(docs.length,19496);
  const groups=new Map(), keys=new Set();
  for(const d of docs) {
    const account=d.collectionIds[0]; // shared entries stay with their storage collection
    const key=JSON.stringify([account,d.id,d.sourceType,d.recordId]);
    assert(!keys.has(key)); keys.add(key);
    const stratum=account+'/'+d.sourceType;
    if(!groups.has(stratum)) groups.set(stratum,[]);
    groups.get(stratum).push({score:hash(seed+key),text:d.text});
  }
  // Allocate proportionally by largest remainder, ensuring each populated cell is present.
  const plan=[...groups].map(([cell,rows])=>{
    const target=500*rows.length/docs.length;
    return {cell,rows,target,n:Math.max(1,Math.floor(target))};
  }).sort((a,b)=>order(a.cell,b.cell));
  assert.equal(new Set(plan.map(g=>g.cell.split('/')[0])).size,4);
  for(let remaining=500-plan.reduce((n,g)=>n+g.n,0);remaining!==0;remaining-=Math.sign(remaining)){
    const step=Math.sign(remaining);
    const eligible=plan.filter(g=>step>0?g.n<g.rows.length:g.n>1);
    eligible.sort((a,b)=>step*((b.target-b.n)-(a.target-a.n)));
    eligible[0].n+=step;
  }
  const sample=plan.flatMap(g=>g.rows.sort((a,b)=>order(a.score,b.score)).slice(0,g.n))
    .sort((a,b)=>order(a.score,b.score));
  assert.equal(sample.length,500);
  fs.mkdirSync('evidence/corpus',{recursive:true});
  assert.equal(fs.readdirSync('evidence/corpus').length,0);
  sample.forEach(({text},i)=>fs.writeFileSync('evidence/corpus/'+String(i+1).padStart(3,'0')+'.txt',text));
  const strata=Object.fromEntries(plan.map(g=>[g.cell,[g.rows.length,g.n]]));
  const summary={seed,strata,sha256:hash(JSON.stringify(sample)),posts:posts.length,records:docs.length,
    selected:sample.length,zeroTokens:sample.filter(r=>!A.tokenize(r.text,true,'antconc443').length).length,
    hangul:sample.filter(r=>/\p{Script=Hangul}/u.test(r.text)).length,
    mixed:sample.filter(r=>/\p{Script=Hangul}/u.test(r.text)&&/\p{Script=Latin}/u.test(r.text)).length};
  fs.writeFileSync('evidence/sample.json',JSON.stringify(summary,null,2));
  console.log(summary);
})();
