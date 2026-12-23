const fs = require('node:fs');
const assert = require('node:assert/strict');
const A = require('../../docs/assets/analysis-records.js');
const rows = fs.readdirSync('evidence/corpus').sort().map(file =>
  A.tokenize(fs.readFileSync('evidence/corpus/'+file,'utf8'), true, 'antconc443'));
const fixture = [['a','x','b','c'],['a','b']];
const skip = w=>w==='x';
const available = A.collocations(fixture,2,skip);
assert.deepEqual(available,A.collocations(fixture,2,skip,'available'));
assert.equal(available.pairMap.get('a|||b'),2);
const complete = A.collocations(fixture,2,skip,'complete');
assert.deepEqual(Object.fromEntries(complete.pairMap),{'a|||b':1,'b|||a':1,'c|||b':1});
assert.throws(()=>A.collocations(fixture,2,skip,'invalid'));
const result = {};
for (const boundary of ['available','complete']) {
  const stats=A.collocations(rows,4,undefined,boundary);
  result[boundary]=Array.from(stats.pairMap,([key,count])=>{
    const [a,b]=key.split('|||');
    return [a,b,count,A.pmi(stats,a,b,count),boundary==='complete'?A.antconcMI(stats,a,b,count):null];
  });
}
fs.writeFileSync('evidence/scores.json',JSON.stringify(result));
