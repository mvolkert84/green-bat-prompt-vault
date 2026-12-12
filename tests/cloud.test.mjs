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
      files.set(key, {bytes, type:options.httpMetadata?.contentType || 'application/octet-stream'});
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
        size, range:match ? {offset:start,length:bytes.length} : undefined,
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

const vaultOrigin = 'https://mvolkert84.github.io';
const exportOrigin = 'https://routeready-audio.bancheedesigns.chatgpt.site';
const withSession = (token, origin) => ({Authorization:'Bearer ' + token, Origin:origin});
const freshVault = () => ({MUSIC_BUCKET:fakeR2(),ADMIN_TOKEN:token});

test('only a valid admin key can enroll a supported app; four digit keys never work', async () => {
  const env = freshVault();
  for (const headers of [{Origin:vaultOrigin},withSession('1234',vaultOrigin)]) {
    assert.equal((await call('/admin/session',env,'POST',undefined,headers)).status,401);
  }
  assert.equal((await call('/admin/session',env,'POST',undefined,withSession(token,'https://unrelated.example'))).status,403);
  const result = await call('/admin/session',env,'POST',undefined,withSession(token,vaultOrigin));
  assert.equal(result.status,201);
  assert.equal(result.headers.get('Cache-Control'),'no-store');
  const session = await result.json();
  assert.match(session.token,/^gbms1_[a-f0-9]{64}$/);
  assert.ok(session.expiresAt > Date.now() + 29*24*60*60*1000);
  const [file,record] = [...env.MUSIC_BUCKET.files][0];
  assert.ok(!file.includes(session.token));
  assert.ok(!decoder.decode(record.bytes).includes(token));
  const headers = withSession(session.token,vaultOrigin);
  assert.equal((await call('/admin/session',env,'GET',undefined,headers)).status,200);
  assert.equal((await call('/admin/session',env,'POST',undefined,headers)).status,401);
  assert.equal((await call('/admin/drafts',env,'GET',undefined,headers)).status,200);
  assert.equal((await call('/admin/drafts',env,'GET',undefined,withSession(session.token,exportOrigin))).status,401);
  assert.equal((await call('/admin/session',env,'DELETE',undefined,headers)).status,200);
  assert.equal((await call('/admin/session',env,'GET',undefined,headers)).status,401);
});
test('expiry invalidates a remembered sign-in and leaves the old admin sign-in working', async () => {
  const env = freshVault();
  const create = await call('/admin/session',env,'POST',undefined,withSession(token,vaultOrigin));
  const session = await create.json();
  const [file,record] = [...env.MUSIC_BUCKET.files][0];
  const contents = JSON.parse(decoder.decode(record.bytes));
  await env.MUSIC_BUCKET.put(file,JSON.stringify({...contents,expiresAt:Date.now()-1}));
  assert.equal((await call('/admin/session',env,'GET',undefined,withSession(session.token,vaultOrigin))).status,401);
  assert.equal((await call('/admin/session',env,'GET',undefined,auth)).status,200);
});
test('TrackReady remembered sign-in can add songs but not read drafts, edit other uploads, or delete', async () => {
  const env = freshVault();
  const get = async () => {
    const r = await call('/admin/session',env,'POST',undefined,withSession(token,exportOrigin));
    return withSession((await r.json()).token,exportOrigin);
  };
  const headers = await get();
  assert.equal((await call('/admin/drafts',env,'GET',undefined,headers)).status,403);
  const form = new FormData();
  form.append('groupId','vertigo');
  form.append('title','Safe Test');
  form.append('file',new Blob(['test'],{type:'audio/mpeg'}),'test.mp3');
  const created = await call('/admin/tracks',env,'POST',form,headers);
  assert.equal(created.status,201);
  const {track} = await created.json();
  assert.equal(track.exportSession,undefined);
  const path = '/admin/tracks/' + track.id;
  assert.equal((await call(path,env,'DELETE',undefined,headers)).status,403);
  assert.equal((await call(path,env,'PATCH','{}',await get())).status,403);
  assert.equal((await call(path,env,'PATCH',JSON.stringify({artwork:'data:image/png;base64,AAAA'}),headers)).status,200);
  assert.equal((await (await call('/library',env)).json()).tracks[0].exportSession,undefined);
});
