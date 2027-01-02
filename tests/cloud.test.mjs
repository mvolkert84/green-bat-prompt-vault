import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/src/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function fakeR2() {
  const files = new Map();
  return {
    files,
    async put(key, source, options = {}) {
      const bytes = typeof source === 'string' ? encoder.encode(source) :
        new Uint8Array(await new Response(source).arrayBuffer());
      files.set(key, {bytes, customMetadata:options.customMetadata, type:options.httpMetadata?.contentType || 'application/octet-stream'});
      return {etag:'test-etag'};
    },
    async get(key, options = {}) {
      const entry = files.get(key);
      if (!entry) return null;
      const size = entry.bytes.length;
      const rangeHeader = options.range?.get('Range');
      const match = rangeHeader?.match(/^bytes=(\d+)-(\d*)$/);
      const start = match ? Number(match[1]) : 0;
      const stop = match && match[2] ? Number(match[2]) + 1 : size;
      const bytes = entry.bytes.slice(start, stop);
      return {
        size, customMetadata:entry.customMetadata, etag:'test-etag', range:match ? {offset:start,length:bytes.length} : undefined,
        body:new Blob([bytes]).stream(),
        httpMetadata:{contentType:entry.type},
        httpEtag:'"test-etag"',
        writeHttpMetadata(headers) { headers.set('Content-Type', entry.type); },
        json:async () => JSON.parse(decoder.decode(entry.bytes))
      };
    },
    async delete(key) { files.delete(key); }
  };
}
const token = 'test-admin-secret-is-more-than-thirty-two-characters';
const auth = {'Authorization':'Bearer ' + token};
function call(path, env, method = 'GET', body, headers = {}) {
  return worker.fetch(new Request('https://music.example.test' + path, {
    method, headers, ...(body === undefined ? {} : {body})
  }), env);
}
test('public catalog, private write, stream range and synchronized edits', async () => {
  const bucket = fakeR2();
  const env = {MUSIC_BUCKET:bucket, ADMIN_TOKEN:token};
  let response = await call('/library', env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).tracks, []);

  response = await call('/admin/session', env);
  assert.equal(response.status, 401);
  response = await call('/admin/session', env, 'GET', undefined, auth);
  assert.equal(response.status, 200);

  const album = {groupId:'vertigo',title:'Live at Midnight',artwork:''};
  response = await call('/admin/albums', env, 'POST', JSON.stringify(album), {
    ...auth,'Content-Type':'application/json'
  });
  assert.equal(response.status, 200);
  const albumId = (await response.json()).album.id;
  const form = new FormData();
  form.append('file', new Blob([encoder.encode('ID3fake-streaming-audio')], {
    type:'audio/mpeg'
  }), 'sample.mp3');
  for (const [key,value] of Object.entries({
    groupId:'vertigo', albumId, title:'Test Track',artist:'Vertigo',duration:123,lyrics:'Test lyric'
  })) form.append(key, String(value));
  response = await call('/admin/tracks', env, 'POST', form, auth);
  assert.equal(response.status, 201);
  const id = (await response.json()).track.id;

  response = await call('/library', env);
  const lib = await response.json();
  assert.equal(lib.tracks.length, 1);
  assert.equal(lib.tracks[0].albumId, albumId);
  assert.equal(lib.tracks[0].lyrics, 'Test lyric');

  response = await call('/audio/' + id, env, 'GET', undefined, {Range:'bytes=0-2'});
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-2/23');
  assert.equal(await response.text(), 'ID3');

  response = await call('/admin/tracks/' + id, env, 'PATCH', JSON.stringify({
    title:'Remastered',artist:'Vertigo',albumId,number:1
  }), {...auth, 'Content-Type':'application/json'});
  assert.equal(response.status, 200);

  const artwork = 'data:image/png;base64,iVBORw0KGgo=';
  const patchTrack = (patch, headers = auth) => call('/admin/tracks/' + id, env, 'PATCH',
    JSON.stringify({title:'Remastered', artist:'Vertigo', albumId, number:1, ...patch}),
    {...headers, 'Content-Type':'application/json'});
  assert.equal((await patchTrack({artwork}, {})).status, 401);
  assert.equal((await patchTrack({artwork:'data:image/svg+xml;base64,AAAA'})).status, 400);
  assert.equal((await patchTrack({artwork:'data:image/png;base64,' + 'A'.repeat(250000)})).status, 400);
  assert.equal((await patchTrack({artwork, lyrics:'New lyric'})).status, 200);
  assert.equal((await patchTrack({})).status, 200);
  const updated = await (await call('/library', env)).json();
  assert.equal(updated.tracks[0].artwork, artwork);
  assert.equal(updated.tracks[0].lyrics, 'New lyric');
  assert.equal(updated.albums[0].artwork, '');
  assert.equal((await patchTrack({artwork:''})).status, 200);
  const reverted = await (await call('/library', env)).json();
  assert.equal(reverted.tracks[0].artwork, '');
  assert.equal(reverted.tracks[0].lyrics, 'New lyric');

  response = await call('/admin/albums/' + albumId, env, 'DELETE', undefined, auth);
  assert.equal(response.status, 200);
  response = await call('/library', env);
  assert.equal((await response.json()).tracks[0].albumId, '');

  response = await call('/admin/tracks/' + id, env, 'DELETE', undefined, auth);
  assert.equal(response.status, 200);
  response = await call('/audio/' + id, env);
  assert.equal(response.status, 404);
});

import {retired} from '../worker/src/retired.js';
test('withdrawn masters stay backed up and cannot be played, replacements stay visible', async () => {
  const bucket = fakeR2();
  const env = {MUSIC_BUCKET:bucket, ADMIN_TOKEN:token};
  assert.equal(retired.size, 9);
  const old = [...retired].map(id => ({id,groupId:'state-of-tension',title:'Gravity Addict'}));
  const live = [{...old[0],id:'new-version'},{id:'another',groupId:'vertigo'}];
  const catalog = {tracks:[...old,...live], albums:[], updatedAt:'original'};
  await bucket.put('library.json',JSON.stringify(catalog));
  for (const track of catalog.tracks) await bucket.put('audio/'+track.id,'test audio');
  const result = await (await call('/library',env)).json();
  assert.deepEqual(result.tracks,live);
  assert.notEqual(result.updatedAt,catalog.updatedAt);
  for (const {id} of old) {
    assert.equal((await call('/audio/'+id,env)).status,404);
    assert.equal((await call('/audio/'+id,env,'GET',undefined,{Range:'bytes=0-2'})).status,404);
    assert.ok(bucket.files.has('audio/'+id));
  }
  assert.equal((await call('/audio/new-version',env)).status,200);
  assert.deepEqual(await (await bucket.get('library.json')).json(),catalog);
});

test('Drive MP3 refresh retains track identity, original audio backup, cover and lyrics', async () => {
  const bucket = fakeR2();
  const env = {MUSIC_BUCKET:bucket, ADMIN_TOKEN:token};
  const old = {id:'original',groupId:'vertigo',title:'Beach Shack Dream',lyrics:'words',artwork:'cover'};
  await bucket.put('library.json',JSON.stringify({tracks:[old],albums:[]}));
  await bucket.put('audio/original','old');
  const submit=(existingId,headers=auth,groupId='vertigo')=>{
    const form=new FormData();
    const values={driveImport:'1',existingId,title:'Beach Shack Dreams',groupId,artist:'Vertigo',duration:'120'};
    for(const [k,v] of Object.entries(values))form.append(k,v);
    form.append('file',new File(['new'],'song.mp3',{type:'audio/mpeg'}));
    return call('/admin/tracks',env,'POST',form,headers);
  };
  assert.equal((await submit('original',{})).status,401);
  assert.equal((await submit('original',auth,'state-of-tension')).status,400);
  assert.equal((await submit('wrong')).status,409);
  assert.equal((await submit('')).status,409);
  assert.equal((await submit('original')).status,200);
  assert.equal(await (await call('/audio/original',env)).text(),'new');
  const backup=[...bucket.files.keys()].find(k=>k.startsWith('owner-private/previous-audio/'));
  assert.equal(decoder.decode(bucket.files.get(backup).bytes),'old');
  const lib=await (await call('/library',env)).json();
  assert.deepEqual(lib.tracks,[{...old,title:'Beach Shack Dreams',duration:120,artist:'Vertigo'}]);
  assert.equal((await submit('',auth,'loose-change')).status,201);
  assert.equal((await submit('',auth,'loose-change')).status,409);
});

test('authenticated writes preserve the old catalog and make listener reads streamable',async()=>{
  const bucket=fakeR2(),env={MUSIC_BUCKET:bucket,ADMIN_TOKEN:token};
  const previous={tracks:[{id:[...retired][0]},{id:'keep',groupId:'vertigo',title:'Kept',artwork:'image'}],albums:[]};
  await bucket.put('library.json', JSON.stringify(previous));
  const res=await call('/admin/tracks/keep',env,'PATCH',JSON.stringify({title:'Kept'}),auth);
  assert.equal(res.status,200);
  const key=[...bucket.files.keys()].find(s=>s.startsWith('owner-private/catalog-backups/'));
  assert.deepEqual(await (await bucket.get(key)).json(),previous);
  const read=bucket.get.bind(bucket);
  bucket.get=async path=>({...await read(path),json:()=>{throw Error('A listener should never reparse the catalog')}});
  const list=await (await call('/library',env)).json();
  assert.equal(list.tracks.length,1);
  assert.equal(list.tracks[0].artwork,'image');
});
