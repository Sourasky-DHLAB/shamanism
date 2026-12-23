// Exercise the complete production maps before the UI's top-50 cutoff.
const fs = require('node:fs');
const A = require('../../docs/assets/analysis-records.js');
const rows = fs.readdirSync('evidence/corpus').sort().map(file =>
  A.tokenize(fs.readFileSync('evidence/corpus/'+file,'utf8'), true, 'antconc443', true).map(t=>t.key));
const grams = Object.fromEntries([2,3,4,5].map(n=>[n,Object.fromEntries(A.ngrams(rows,n))]));
const pairs = {};
for (const span of [4,5]) {
  const {pairMap, freq, totalTokens} = A.collocations(rows,span);
  pairs[span] = {counts:Object.fromEntries(pairMap), freq:Object.fromEntries(freq), totalTokens};
}
fs.writeFileSync('evidence/sequences.json',JSON.stringify({grams,pairs}));
