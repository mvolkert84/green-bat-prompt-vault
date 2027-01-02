import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {arrange, distance, deck} from '../assets/twilight/stage.js';
const file = path => fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const groups = JSON.parse(file('starter-data.json')).groups;
test('carousel order matches artwork, wraps both ways and never mutates presets',()=>{
  const saved = structuredClone(groups);
  const all = arrange([...groups,{id:'custom'}]);
  assert.deepEqual(all.slice(0,3).map(g=>g.id),['vertigo','loose-change','pillars']);
  assert.equal(all.at(-1).id,'custom');
  assert.deepEqual(groups,saved);
  for(let i=0;i<10;i++){
    assert.equal(distance((i+1)%10,i,10),1);
    assert.equal(distance((i+9)%10,i,10),-1);
    assert.equal(distance(i,i,10),0);
  }
});
test('player and themes ship with the offline app',()=>{
  const sw=file('service-worker.js');
  for(const g of groups)assert.ok(sw.includes('twilight/'+g.id+'.webp'));
  for(const path of sw.matchAll(/'\.\/([^']+)'/g)){
    if(!path[1].includes('..'))assert.ok(fs.existsSync(new URL('../'+path[1].split('?')[0],import.meta.url)),path[1]);
  }
  assert.equal(deck('demo.webp').split('demo.webp').length,3);
  assert.match(deck('demo.webp'),/gb-arm/);
  assert.match(file('index.html'),/data-go="playlists"/);
});
