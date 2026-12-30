const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../docs/assets/audio-provenance.js');

test('imported credits join existing search, CSV metadata and reuse groups', () => {
  const id = '1234567890123456789';
  const audioLookup = A.imported({musicInfo:{song_name:'Tree', artist_name:'Artist', audio_id:id},
    retrievedAt:'2026-12-30T12:00:00Z', audioUrl:'secret'});
  assert.deepEqual(audioLookup,{status:'Named song',title:'Tree',credit:'Artist',id,date:'2026-12-30'});
  const posts = [{id:'a',audioLookup},{id:'b'},{id:'c'}];
  const index = A.create(posts,{a:{status:'No response'},b:audioLookup});
  assert.equal(index.info('a').audio,id);
  assert.equal(index.info('c').status,'Not checked');
  assert.equal(index.filter({title:'tree',reuse:'repeat'})('a'),true);
  assert.deepEqual(index.info('b').others,['a']);
  assert.match(index.render('a'),/Imported metadata/);
  assert.equal(A.create(posts,null).info('a').audio,id);
  assert.equal(A.imported({}),undefined);
  assert.deepEqual(A.imported({audioUrl:'secret'}),{status:'Stream only'});
  assert.equal(A.imported({musicInfo:{uses_original_audio:true,audio_id:'0'}}).id,undefined);
});
