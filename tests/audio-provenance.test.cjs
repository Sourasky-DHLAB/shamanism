const {test}=require('node:test');
const assert=require('node:assert/strict');
const A=require('../docs/assets/audio-provenance.js');
const d=require('../docs/data/audio-provenance.json');
const posts=Object.keys(d).map(id=>({id,shortcode:id}));
const index=A.create(posts,d);
test('all shortcodes, categories, and every reciprocal same-audio link',()=>{
  assert.equal(posts.length,2186);
  const counts={};
  let linked=0,links=0;
  for(const {id} of posts){
    const e=d[id], list=index.related(id).map(x=>x.id);
    counts[e.status]=(counts[e.status]||0)+1;
    assert.ok(index.render(id).includes(e.status));
    if(e.id) assert.match(e.id,/^[1-9][0-9]*$/);
    if(list.length) linked++;
    links+=list.length;
    assert.deepEqual(list.sort(),posts.filter(p=>e.id && p.id!==id && d[p.id].id===e.id).map(p=>p.id).sort());
    assert.equal((index.render(id).match(/data-audio-post=/g)||[]).length,list.length);
  }
  assert.equal(linked,70);
  assert.equal(links,82);
  assert.deepEqual(counts,{'Named song':380,'Original audio':152,Unavailable:48,'Stream only':78,'No credit returned':1512,Restricted:1,'Not found':14,'No response':1});
});
test('Dragon Tree, unresolved lookup and invalid metadata',()=>{
  const song=index.render('DhBt0wZE6vg');
  for(const s of ['Blood Quartet, DongYang Gozupa','Dragon Tree','1177893271026070','2026-12-30']) assert.ok(song.includes(s));
  assert.match(index.render('C9SVrUZJ1gi'),/did not finish/);
  const x={status:'Named song',id:'0',title:'<img onerror="bad()">'};
  const bad=A.create([{id:'x'},{id:'y'}],{x,y:x});
  assert.deepEqual(bad.related('x'),[]);
  assert.doesNotMatch(bad.render('x'),/<img|audio ID/);
  assert.match(A.create([],null).render('a'),/could not be loaded/);
  assert.match(A.create([],d).render('a'),/no audio lookup/);
  assert.deepEqual(A.create([{id:'DL6SQrLS2ic'}],d).related('DL6SQrLS2ic'),[]);
});

test('music filters distinguish missing records, IDs, repeats and cross-account audio',()=>{
  const select=options=>{ const matches=index.filter(options);return posts.filter(p=>matches(p.id)); };
  assert.equal(select({status:'Named song'}).length,380);
  assert.equal(select({reuse:'repeat'}).length,70);
  assert.equal(select({reuse:'single'}).length,462);
  assert.equal(select({audio:'0'}).length,0);
  assert.equal(select({audio:'117789327102607'}).length,0);
  assert.deepEqual(select({title:' DRAGON tree ',credit:'gozupa',audio:'1177893271026070'}),[{id:'DhBt0wZE6vg',shortcode:'DhBt0wZE6vg'}]);
  const test=A.create([{id:'x',collectionIds:['a','b']},{id:'y',collectionIds:['a']},{id:'z',collectionIds:['b']}],
     {x:{status:'Named song',id:'1'},y:{status:'Named song',id:'1'},z:{status:'Named song',id:'2'}});
  assert.equal(test.filter({reuse:'cross'})('x'),false);
  assert.equal(test.filter({reuse:'repeat'})('x'),true);
});
