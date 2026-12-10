import assert from 'node:assert/strict';
import test from 'node:test';
import {createDraftStore} from '../lyrics-workspace.js';
import {syncDrafts} from '../draft-cloud.js';
import worker from '../worker/src/index.js';

const key = 'test-only-owner-key-at-least-32-characters';
const track = (id, lyrics, ideas = []) => ({
  id, groupId:'loose-change', source:'original', title:id, lyrics, promptIdeas:ideas
});
function memory() {
  const map = new Map();
  return {get length(){return map.size}, key:i=>[...map.keys()][i],
    getItem:k=>map.get(k) ?? null, setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k)};
}
function setup() {
  let object, generation = 0;
  const bucket = {
    async get(k) {
      if (k !== 'owner-private/lyrics-drafts-v1.json') return null;
      return object ? {httpEtag:object.etag, arrayBuffer:async () => object.body.slice().buffer} : null;
    },
    async put(k, body, {onlyIf}) {
      assert.equal(k,'owner-private/lyrics-drafts-v1.json');
      if (object ? onlyIf.get('If-Match') !== object.etag : onlyIf.get('If-None-Match') !== '*') return null;
      object = {body, etag:'"' + ++generation + '"'};
      return {httpEtag:object.etag};
    }
  };
  const env = {MUSIC_BUCKET:bucket, ADMIN_TOKEN:key};
  const request = (path, init) => worker.fetch(new Request('https://test.invalid' + path, init), env);
  const cloud = {
    admin:true,
    async readDrafts() {
      const r = await request('/admin/drafts',{headers:{Authorization:'Bearer '+key}});
      if (!r.ok) throw new Error('Test GET failed');
      return {...await r.json(),etag:r.headers.get('ETag')};
    },
    async writeDrafts(drafts, etag) {
      const r = await request('/admin/drafts',{method:'PUT',headers:{Authorization:'Bearer '+key,
        'Content-Type':'application/json', ...(etag ? {'If-Match':etag} : {'If-None-Match':'*'})},
        body:JSON.stringify({version:1,drafts})});
      if (!r.ok) throw Object.assign(new Error('Test PUT failed'),{status:r.status});
    }
  };
  return {request, cloud, saved:()=>object};
}
const make = () => createDraftStore(memory());
const list = store => store.list('loose-change').sort((a,b) => a.id.localeCompare(b.id));

test('drafts are private, opt-in, and excluded from the public library', async () => {
  const {request, cloud, saved} = setup();
  const local = make();
  local.save(track('verse','unreleased words',['unreleased idea']));
  assert.deepEqual(await syncDrafts({cloud,store:local}),{paused:true});
  assert.equal(saved(),undefined);
  const auth = {Authorization:'Bearer '+key};
  const payload = JSON.stringify({version:1,drafts:[track('verse','unreleased words')]});
  for (const init of [{}, {headers:{Authorization:'Bearer wrong'}},{method:'PUT',body:payload}]) {
    assert.equal((await request('/admin/drafts',init)).status,401);
  }
  assert.equal((await request('/admin/drafts',{method:'PUT',headers:auth,body:payload})).status,428);
  assert.equal((await request('/admin/drafts',{method:'PUT',headers:{...auth,'If-Match':'*'},body:payload})).status,428);
  local.setSyncEnabled(true);
  await syncDrafts({cloud,store:local});
  assert.equal(saved().body[0],1);
  assert.ok(!new TextDecoder().decode(saved().body).includes('unreleased'));
  assert.equal((await cloud.readDrafts()).drafts[0].promptIdeas[0], 'unreleased idea');
  assert.equal((await request('/admin/drafts',{headers:auth})).headers.get('Cache-Control'),'no-store');
  assert.equal(await (await request('/library')).text(),'{"version":1,"updatedAt":"","albums":[],"tracks":[]}');
  assert.equal((await request('/owner-private/lyrics-drafts-v1.json')).status,404);
  assert.equal((await request('/audio/owner-private%2Flyrics-drafts-v1.json')).status,404);
});
test('existing drafts migrate both ways; updates and intentional deletions converge', async () => {
  const {cloud} = setup();
  const a = make(), b = make();
  a.save(track('android','first draft',['bass']));
  b.save(track('chromebook','different local draft',['horns']));
  for (const store of [a,b,a]) { store.setSyncEnabled(true); await syncDrafts({cloud,store}); }
  assert.deepEqual(list(a).map(x=>x.id),['android','chromebook']);
  assert.deepEqual(list(b).map(x=>x.promptIdeas),[['bass'],['horns']]);
  b.save({...b.load(track('android')),lyrics:'edit from chromebook'});
  for (const store of [b,a]) await syncDrafts({cloud,store});
  assert.equal(a.load(track('android')).lyrics,'edit from chromebook');
  a.remove(a.load(track('chromebook')));
  for (const store of [a,b]) await syncDrafts({cloud,store});
  assert.deepEqual(list(b).map(x=>x.id),['android']);
});
test('edits on both devices preserve both lyric and prompt versions', async () => {
  const {cloud} = setup();
  const a = make(), b = make();
  a.save(track('original','base',['base idea']));
  for (const store of [a,b]) { store.setSyncEnabled(true); await syncDrafts({cloud,store}); }
  a.save({...a.load(track('original')),lyrics:'phone edit',promptIdeas:['phone idea']});
  b.save({...b.load(track('original')),lyrics:'computer edit',promptIdeas:['computer idea']});
  await syncDrafts({cloud,store:a});
  assert.deepEqual(await syncDrafts({cloud,store:b,uid:()=>'copy'}),{conflicts:1});
  await syncDrafts({cloud,store:a});
  assert.equal(list(a)[0].lyrics,'computer edit');
  assert.deepEqual(list(a)[0].promptIdeas,['computer idea']);
  assert.equal(list(a)[1].lyrics,'phone edit');
  assert.deepEqual(list(a)[1].promptIdeas,['phone idea']);
});
test('declined, unavailable, or failed sync cannot replace a local draft', async () => {
  const a = make();
  a.save(track('offline','working safely online or offline'));
  a.setSyncEnabled(true);
  const cloud = {admin:true,readDrafts() { throw new Error('Network unavailable'); }};
  assert.deepEqual(await syncDrafts({cloud,store:a,canApply:()=>false}),{paused:true});
  await assert.rejects(syncDrafts({cloud,store:a}),/Network unavailable/);
  assert.equal(a.load(track('offline')).lyrics,'working safely online or offline');
  assert.deepEqual(a.readSyncBase(),[]);
});
test('stale writes rejected, simultaneous first writes merge without loss', async () => {
  const {cloud} = setup();
  const a = make(), b = make();
  a.save(track('first','a'));
  b.save(track('second','b'));
  for (const store of [a,b]) store.setSyncEnabled(true);
  await Promise.all([a,b].map(store=>syncDrafts({cloud,store})));
  const remote=await cloud.readDrafts();
  assert.deepEqual(remote.drafts.map(row=>row.id),['first','second']);
  await assert.rejects(cloud.writeDrafts([track('missing','not allowed')],null),{status:412});
  assert.deepEqual((await cloud.readDrafts()).drafts.map(row=>row.id),['first','second']);
});
