import {retired, published} from './retired.js';
// Three-way merge of owner-only writing drafts. Never use the listening catalog.
const DRAFT_SYNC_STATE = 'greenbat-private-draft-sync-v1';
const MAX_DRAFT_SYNC_BYTES = 1_200_000;
const normalize = row => ({
  groupId:row.groupId, source:'original', id:row.id, title:row.title, lyrics:row.lyrics,
  promptIdeas:[...(row.promptIdeas || [])]
});
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const bounded = (v, size) => typeof v === 'string' && v.length <= size;
const cloudDraftKey = row => JSON.stringify([row.groupId, 'original', row.id]);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function validateCloudDrafts(rows) {
  if (!Array.isArray(rows) || rows.length > 500) throw new Error('Invalid draft sync data');
  const result = new Map();
  for (const row of rows) {
    if (!row || !id(row.groupId) || !id(row.id) || row.source !== 'original' ||
      !bounded(row.title, 180) || !bounded(row.lyrics, 50000) ||
      !Array.isArray(row.promptIdeas) || row.promptIdeas.length > 12 ||
      !row.promptIdeas.every(idea => bounded(idea, 5000))) throw new Error('Invalid draft sync entry');
    const key = cloudDraftKey(row);
    if (result.has(key)) throw new Error('Duplicate draft sync entry');
    result.set(key, normalize(row));
  }
  return result;
}

const items = map => [...map.keys()].sort().map(key => map.get(key));
const conflictTitle = title => (title || 'Untitled song').slice(0, 157) + ' (conflict copy)';

function mergeDrafts(base, local, remote, uid = () => crypto.randomUUID()) {
  const merged = new Map();
  let conflicts = 0;
  for (const key of new Set([...base.keys(), ...local.keys(), ...remote.keys()])) {
    const previous = base.get(key), a = local.get(key), b = remote.get(key);
    let value;
    if (equal(a, b)) value = a;
    else if (equal(a, previous)) value = b;
    else if (equal(b, previous)) value = a;
    else if (!a || !b) {
      // Concurrent edit versus removal: preserve the writing rather than dropping it.
      value = a || b;
    } else {
      // Both sides edited. Preserve both versions of the entire draft, including ideas.
      value = b;
      const copy = {...a, id:String(uid()), title:conflictTitle(a.title)};
      merged.set(cloudDraftKey(copy), copy);
      conflicts += 1;
    }
    if (value) merged.set(key, value);
  }
  return {merged, conflicts};
}

async function syncDrafts({cloud, store, canApply = () => true, uid}) {
  if (!cloud?.admin || !store.isSyncEnabled() || !canApply()) return {paused:true};
  const base = validateCloudDrafts(store.readSyncBase());
  for (let n = 0; n < 3; n++) {
    if (!cloud.admin || !store.isSyncEnabled() || !canApply()) return {paused:true};
    const response = await cloud.readDrafts();
    if (!cloud.admin || !store.isSyncEnabled() || !canApply()) return {paused:true};
    const remote = validateCloudDrafts(response.drafts);
    const local = validateCloudDrafts(store.listOriginals());
    const {merged, conflicts} = mergeDrafts(base, local, remote, uid);
    const desired = items(merged);
    if (!equal(desired, items(remote))) {
      try { await cloud.writeDrafts(desired, response.etag); }
      catch (err) { if (err.status === 412) continue; throw err; }
    }
    // Do not touch an open editor that appeared or local data that changed during an upload.
    // The already-synced remote version is safe; a later pass reconciles without blind overwrite.
    if (!cloud.admin || !store.isSyncEnabled() || !canApply() ||
        !equal(items(local), items(validateCloudDrafts(store.listOriginals())))) return {paused:true};
    store.applySyncResult(local, desired);
    return {conflicts};
  }
  throw new Error('Could not sync yet: another device is saving.');
}

const PRIVATE_DRAFTS = 'owner-private/lyrics-drafts-v1.json';
const CATALOG = 'library.json';
const AUDIO_PREFIX = 'audio/';
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
const contentTypes = new Set(['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a',
  'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/flac', 'audio/ogg', 'audio/webm']);
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range, If-Match, If-None-Match',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag'
};
const safe = (value, maximum = 180) => String(value ?? '').trim().slice(0, maximum);
const fail = (error, status = 400) => json({error}, status);
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: {...cors, 'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store', ...headers}
});
const blank = () => ({version:1, updatedAt:'', albums:[], tracks:[]});
const validId = value => /^[a-zA-Z0-9_-]{1,100}$/.test(value || '');
const positive = value => Math.max(0, Math.min(99999, Number(value) || 0));

async function authenticated(request, env) {
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return false;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([env.ADMIN_TOKEN, header.slice(7)].map(value =>
    crypto.subtle.digest('SHA-256', encoder.encode(value))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}
// Keep the legacy installation's embedded art intact. Only the authenticated
// write path changes the catalog. Listeners stream the published JSON from R2.
const LIVE_FORMAT = 'active-sot-20270102';
async function readCatalog(object) {
  if(!object) return blank();
  const data = await object.json();
  return published({
    version: 1, updatedAt: safe(data.updatedAt, 50),
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    albums: Array.isArray(data.albums) ? data.albums : []
  });
}
async function listen(env) {
  const object = await env.MUSIC_BUCKET.get(CATALOG);
  if (!object) return json(blank());
  if (object.customMetadata?.format === LIVE_FORMAT) {
    return new Response(object.body, {headers:{...cors,
      'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }
  return json(await readCatalog(object));
}
const revision = Symbol('catalogRevision');
async function catalog(env) {
  const object=await env.MUSIC_BUCKET.get(CATALOG);
  const library=await readCatalog(object);
  library[revision]={etag:object?.etag, backup:object && object.customMetadata?.format!==LIVE_FORMAT};
  return library;
}
async function save(env, library) {
  const {etag,backup}=library[revision];
  if (backup) {
    const old=await env.MUSIC_BUCKET.get(CATALOG);
    if (!old || old.etag!==etag) throw Error('Catalog changed');
    await env.MUSIC_BUCKET.put('owner-private/catalog-backups/'+etag+'.json',old.body,
      {httpMetadata:{contentType:'application/json'}});
  }
  library.updatedAt = new Date().toISOString();
  const saved=await env.MUSIC_BUCKET.put(CATALOG, JSON.stringify(library), {
    httpMetadata:{contentType:'application/json'},customMetadata:{format:LIVE_FORMAT},
    onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}
  });
  if(!saved) throw Error('Catalog changed during save');
}
function trackData(form, id) {
  return {
    id, groupId: safe(form.get('groupId'), 100),
    albumId: safe(form.get('albumId'), 100),
    title: safe(form.get('title')) || 'Untitled', artist: safe(form.get('artist')),
    lyrics: safe(form.get('lyrics'), 50000), duration: positive(form.get('duration')),
    number: positive(form.get('number')), added: Date.now()
  };
}
async function stream(request, env, id) {
  if (!validId(id)) return fail('Invalid track ID', 404);
  if (retired.has(id)) return fail('Track not found', 404);
  const range = request.headers.get('Range');
  const obj = await env.MUSIC_BUCKET.get(AUDIO_PREFIX + id, range ? {range: request.headers} : {});
  if (!obj) return fail('Track not found', 404);
  const headers = new Headers(cors);
  obj.writeHttpMetadata(headers);
  headers.set('ETag', obj.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=3600');
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'audio/mpeg');
  const total = obj.size;
  if (range && obj.range && Number.isFinite(obj.range.offset)) {
    const start = obj.range.offset;
    const length = obj.range.length || (total - start);
    headers.set('Content-Range', 'bytes ' + start + '-' + (start + length - 1) + '/' + total);
    headers.set('Content-Length', String(length));
    return new Response(obj.body, {status:206, headers});
  }
  headers.set('Content-Length', String(total));
  return new Response(obj.body, {status:200, headers});
}
// Draft content is encrypted before storage even if bucket visibility changes.
const enc = new TextEncoder();
const envelopeTag = enc.encode('gbm-owner-draft-archive:v1');
async function draftStorageKey(env) {
  const value = env.DRAFT_ENCRYPTION_KEY || env.ADMIN_TOKEN;
  if (!value || value.length < 32) throw new Error('Draft storage key unavailable');
  const material = await crypto.subtle.importKey('raw', enc.encode(value), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name:'HKDF', hash:'SHA-256', salt:enc.encode('green-bat-vault'), info:envelopeTag
  }, material, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function sealDrafts(env, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:envelopeTag},
    await draftStorageKey(env), enc.encode(JSON.stringify(payload))));
  const wire = new Uint8Array(13 + ciphertext.byteLength);
  wire[0] = 1;
  wire.set(iv, 1);
  wire.set(ciphertext, 13);
  return wire;
}
async function unsealDrafts(env, object) {
  const wire = new Uint8Array(await object.arrayBuffer());
  if (wire[0] !== 1 || wire.length < 29) throw new Error('Unreadable draft archive');
  const plaintext = await crypto.subtle.decrypt({name:'AES-GCM', iv:wire.subarray(1, 13), additionalData:envelopeTag},
    await draftStorageKey(env), wire.subarray(13));
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(plaintext));
}

async function privateDrafts(request, env) {
  const bucket = env.MUSIC_BUCKET;
  if (request.method === 'GET') {
    const object = await bucket.get(PRIVATE_DRAFTS);
    if (!object) return json({version:1, drafts:[]});
    const stored = await unsealDrafts(env, object);
    if (stored.version !== 1) return fail('Unsupported draft storage version', 503);
    return json(stored, 200, {'ETag':object.httpEtag});
  }
  if (request.method !== 'PUT') return fail('Not found', 404);
  const ifMatch = request.headers.get('If-Match');
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (!(ifNoneMatch === '*' && !ifMatch) && !(ifMatch && /^"[a-zA-Z0-9_-]{1,100}"$/.test(ifMatch) && !ifNoneMatch)) {
    return fail('Current draft version required', 428);
  }
  let payload;
  try {
    const reader = request.body?.getReader();
    if (!reader) return fail('Draft data required');
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_DRAFT_SYNC_BYTES) {
        await reader.cancel();
        return fail('Draft collection exceeds the sync limit. Local copies are unchanged.', 413);
      }
      chunks.push(value);
    }
    payload = JSON.parse(await new Blob(chunks).text());
    if (payload.version !== 1) return fail('Unsupported draft format');
    payload = {version:1, drafts:[...validateCloudDrafts(payload.drafts).values()]};
  } catch { return fail('Invalid draft data'); }
  const condition = new Headers(ifMatch ? {'If-Match':ifMatch} : {'If-None-Match':'*'});
  const object = await bucket.put(PRIVATE_DRAFTS, await sealDrafts(env, payload), {
    onlyIf:condition, httpMetadata:{contentType:'application/octet-stream', cacheControl:'private, no-store'}
  });
  if (!object) return fail('Drafts changed on another device', 412);
  return json({saved:true}, 200, {'ETag':object.httpEtag});
}

async function handler(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, {status:204, headers:cors});
  if (!env.MUSIC_BUCKET) return fail('MUSIC_BUCKET binding missing', 503);
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/health' && request.method === 'GET') return json({ok:true});
  if (path === '/library' && request.method === 'GET') return listen(env);
  if (path.startsWith('/audio/') && request.method === 'GET') {
    return stream(request, env, decodeURIComponent(path.slice(7)));
  }
  if (!path.startsWith('/admin/')) return fail('Not found', 404);
  if (!await authenticated(request, env)) return fail('Administrator authorization required', 401);
  if (path === '/admin/drafts') return privateDrafts(request, env);
  if (path === '/admin/session' && request.method === 'GET') return json({admin:true});

  if (path === '/admin/tracks' && request.method === 'POST') {
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file.stream !== 'function' || !file.size) return fail('Audio file required');
    if (file.size > MAX_AUDIO_BYTES) return fail('Audio files must be 50 MB or smaller', 413);
    const extension = safe(file.name || '', 120).toLowerCase().split('.').pop();
    const fallbackTypes = {mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',
      flac:'audio/flac',ogg:'audio/ogg',opus:'audio/ogg',webm:'audio/webm'};
    const type = safe(file.type || fallbackTypes[extension] || '', 80).toLowerCase();
    if (!contentTypes.has(type)) return fail('Use MP3, M4A, AAC, WAV, FLAC, OGG or WebM audio');
    const id = crypto.randomUUID();
    const track = trackData(form, id);
    if (!validId(track.groupId)) return fail('Invalid group');
    const library = await catalog(env);
    if (track.albumId && !library.albums.some(a => a.id === track.albumId && a.groupId === track.groupId)) {
      return fail('Album not found in group');
    }
    if (form.get('driveImport') === '1') {
      const requested = safe(form.get('existingId'),100);
      if (!['vertigo','loose-change'].includes(track.groupId) || type !== 'audio/mpeg')
        return fail('Expected a Vertigo or Loose Change MP3');
      const canonical = title => safe(title).toLowerCase().replace(/^beach shack dream$/, 'beach shack dreams');
      const matches = library.tracks.filter(item => item.groupId === track.groupId &&
        canonical(item.title) === canonical(track.title) && !retired.has(item.id));
      if (matches.length !== (requested ? 1 : 0) || (requested && matches[0].id !== requested))
        return fail('Catalog changed. Review the batch again.',409);
      if (requested) {
        const target = matches[0];
        const key = AUDIO_PREFIX + requested;
        const old = await env.MUSIC_BUCKET.get(key);
        if (!old) return fail('Missing original audio',409);
        // Keep the previous recording recoverable under a private key outside /audio.
        await env.MUSIC_BUCKET.put('owner-private/previous-audio/' + requested + '/' + crypto.randomUUID(),
          old.body, {httpMetadata:old.httpMetadata});
        const saved = await env.MUSIC_BUCKET.put(key, file.stream(), {
          onlyIf:{etagMatches:old.etag}, httpMetadata:{contentType:'audio/mpeg'}
        });
        if (!saved) return fail('Recording changed during import',409);
        Object.assign(target, {title:track.title, duration:track.duration, artist:track.artist});
        await save(env, library);
        return json({track:target});
      }
    }
    await env.MUSIC_BUCKET.put(AUDIO_PREFIX + id, file.stream(), {
      httpMetadata:{contentType: type === 'audio/mp3' ? 'audio/mpeg' : type}
    });
    try {
      library.tracks.push(track);
      await save(env, library);
    } catch (error) {
      await env.MUSIC_BUCKET.delete(AUDIO_PREFIX + id);
      throw error;
    }
    return json({track}, 201);
  }
  if (path === '/admin/albums' && request.method === 'POST') {
    const body = await request.json();
    const library = await catalog(env);
    const id = safe(body.id, 100) || crypto.randomUUID();
    const groupId = safe(body.groupId, 100);
    if (!validId(groupId) || !validId(id)) return fail('Invalid album or group');
    const existing = library.albums.find(a => a.id === id);
    if (existing && existing.groupId !== groupId) return fail('Album group cannot change');
    const artwork = safe(body.artwork, 250000);
    if (artwork && !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(artwork)) {
      return fail('Invalid cover image');
    }
    const album = {id, groupId, title:safe(body.title, 100) || 'Untitled Album',
      artwork, added:existing?.added || Date.now()};
    if (existing) Object.assign(existing, album); else library.albums.push(album);
    await save(env, library);
    return json({album});
  }
  const trackMatch = path.match(/^\/admin\/tracks\/([a-zA-Z0-9_-]+)$/);
  if (trackMatch && (request.method === 'PATCH' || request.method === 'DELETE')) {
    const library = await catalog(env);
    const track = library.tracks.find(t => t.id === trackMatch[1]);
    if (!track) return fail('Track not found', 404);
    if (request.method === 'PATCH') {
      const body = await request.json();
      const albumId = safe(body.albumId, 100);
      if (albumId && !library.albums.some(a => a.id === albumId && a.groupId === track.groupId)) {
        return fail('Album not found in group');
      }
      const artwork = body.artwork;
      if (artwork !== undefined && (typeof artwork !== 'string' || artwork.length > 250000 ||
        (artwork && !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(artwork)))) {
        return fail('Invalid song cover image');
      }
      Object.assign(track, {albumId, title:safe(body.title) || track.title,
        artist:safe(body.artist), number:positive(body.number)});
      if (body.lyrics !== undefined) track.lyrics = safe(body.lyrics, 50000);
      if (artwork !== undefined) track.artwork = artwork;
      await save(env, library);
      return json({track});
    }
    library.tracks = library.tracks.filter(t => t.id !== track.id);
    await save(env, library);
    await env.MUSIC_BUCKET.delete(AUDIO_PREFIX + track.id);
    return json({removed:true});
  }
  const albumMatch = path.match(/^\/admin\/albums\/([a-zA-Z0-9_-]+)$/);
  if (albumMatch && request.method === 'DELETE') {
    const library = await catalog(env);
    if (!library.albums.some(a => a.id === albumMatch[1])) return fail('Album not found', 404);
    library.albums = library.albums.filter(a => a.id !== albumMatch[1]);
    for (const track of library.tracks) if (track.albumId === albumMatch[1]) track.albumId = '';
    await save(env, library);
    return json({removed:true});
  }
  return fail('Not found', 404);
}
export default {
  async fetch(request, env) {
    try { return await handler(request, env); }
    catch (error) { return fail('Cloud library error. Try again.', 500); }
  }
};
