const fs = require('node:fs');
const A = require('../../docs/assets/analysis-records.js');
const cases = require('./cases.json');
const posts = fs.readdirSync('evidence/corpus').sort().map(id => ({
  id, caption:fs.readFileSync('evidence/corpus/' + id,'utf8')
}));
const docs = A.buildDocuments(posts, ['captions']);
function analyze(sensitive=false, excluded=new Set(), profile='unicode') {
  const streams = Object.fromEntries(docs.map(d => [d.id,
    A.tokenize(d.text,!sensitive,profile,true).map(t=>[t.key,t.start,t.end,t.original])]));
  const rows = Object.values(streams).map(row => row.map(t=>t[0]));
  const stats = A.wordStats(rows,excluded);
  return {
    records:stats.records,total:stats.total,retained:stats.retained,streams,
    words:Object.fromEntries(stats.rows.map(r=>[r.term,[r.count,r.records,r.perMillion,r.rangePercent]])),
    bigrams:Object.fromEntries(A.ngrams(rows,2,t=>excluded.has(t))),
    hits:Object.fromEntries(require('./queries.json').map(q=>[q,A.kwic(docs,q,6,sensitive,Infinity,profile)
      .map(h=>[h.doc.id,h.position,h.start,h.end])]))
  };
}
fs.writeFileSync('evidence/archive.json',JSON.stringify({
  antconc:analyze(false,new Set(),'antconc443'),
  antconcCase:analyze(true,new Set(),'antconc443'),
  antconcFiltered:analyze(false,new Set(cases.exclude),'antconc443'),
  baseline:analyze(), case:analyze(true), filtered:analyze(false,new Set(cases.exclude))
},null,2));
