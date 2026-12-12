import {validateCloudDrafts, MAX_DRAFT_SYNC_BYTES} from '../../draft-cloud.js';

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

const SESSION_LIFETIME = 30 * 24 * 60 * 60 * 1000;
const SESSION_PREFIX = 'owner-private/admin-sessions-v1/';
const sessionPattern = /^gbms1_[a-f0-9]{64}$/;
const namedOrigins = new Map([
  ['https://mvolkert84.github.io', 'vault'],
  ['https://localhost', 'vault'], // Installed Vault Android app
  ['https://routeready-audio.bancheedesigns.chatgpt.site', 'export']
]);
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
const hash = async value => hex(await digest(value));
const adminHeader = request => {
  const header = request.headers.get('Authorization') || '';
  return header.startsWith('Bearer ') && header.length <= 4096 ? header.slice(7) : '';
};

async function matchesAdminKey(provided, env) {
  if (!provided || !env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return false;
  const [a,b] = await Promise.all([env.ADMIN_TOKEN, provided].map(digest));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}
async function keyGeneration(env) {
  // An existing admin key change invalidates older sessions. The key itself
  // is not stored with the session, and encryption is not changed here.
  return hash('gbm-admin-session-generation-v1:' + env.ADMIN_TOKEN);
}
async function authorize(request, env, key) {
  if (!sessionPattern.test(key)) return await matchesAdminKey(key, env) ? {scope:'vault'} : null;
  const origin = request.headers.get('Origin') || '';
  const scope = namedOrigins.get(origin);
  if (!scope || !env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return null;
  const path = SESSION_PREFIX + await hash(key);
  const object = await env.MUSIC_BUCKET.get(path);
  if (!object) return null;
  const session = await object.json();
  if (!Number.isSafeInteger(session.expiresAt) || session.expiresAt <= Date.now() || session.generation !== await keyGeneration(env)) {
    await env.MUSIC_BUCKET.delete(path);
    return null;
  }
  if (session.origin !== origin || session.scope !== scope) return null;
  return {scope, path};
}
async function createDeviceSession(request, env, key) {
  if (sessionPattern.test(key) || !await matchesAdminKey(key, env)) {
    return fail('Administrator authorization required', 401);
  }
  const origin = request.headers.get('Origin') || '';
  const scope = namedOrigins.get(origin);
  if (!scope) return fail('Remembering sign-in is not supported in this app', 403);
  const token = 'gbms1_' + hex(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = Date.now() + SESSION_LIFETIME;
  await env.MUSIC_BUCKET.put(SESSION_PREFIX + await hash(token),
    JSON.stringify({expiresAt, scope, origin, generation:await keyGeneration(env)}),
    {httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
  return json({token, expiresAt}, 201);
}
async function catalog(env) {
  const object = await env.MUSIC_BUCKET.get(CATALOG);
  if (!object) return blank();
  const data = await object.json();
  return {
    version: 1, updatedAt: safe(data.updatedAt, 50),
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    albums: Array.isArray(data.albums) ? data.albums : []
  };
}
async function save(env, library) {
  library.updatedAt = new Date().toISOString();
  await env.MUSIC_BUCKET.put(CATALOG, JSON.stringify(library), {
    httpMetadata: {contentType:'application/json'}
  });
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
  if (path === '/health' && request.method === 'GET') return json({ok:true,rememberDevice:true});
  if (path === '/library' && request.method === 'GET') {
    const library = await catalog(env);
    library.tracks = library.tracks.map(({exportSession:_, ...track}) => track);
    return json(library);
  }
  if (path.startsWith('/audio/') && request.method === 'GET') {
    return stream(request, env, decodeURIComponent(path.slice(7)));
  }
  if (!path.startsWith('/admin/')) return fail('Not found', 404);
  const key = adminHeader(request);
  if (path === '/admin/session' && request.method === 'POST') return createDeviceSession(request, env, key);
  const authorization = await authorize(request, env, key);
  if (!authorization) return fail('Administrator authorization required', 401);
  if (path === '/admin/session' && request.method === 'DELETE') {
    if (authorization.path) await env.MUSIC_BUCKET.delete(authorization.path);
    return json({signedOut:true});
  }
  if (authorization.scope === 'export' &&
      !(path === '/admin/session' && request.method === 'GET') &&
      !(path === '/admin/tracks' && request.method === 'POST') &&
      !(request.method === 'PATCH' && /^\/admin\/tracks\/[a-zA-Z0-9_-]+$/.test(path))) {
    return fail('This sign-in can only export tracks', 403);
  }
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
    if (authorization.scope === 'export') track.exportSession = authorization.path.slice(SESSION_PREFIX.length);
    if (!validId(track.groupId)) return fail('Invalid group');
    const library = await catalog(env);
    if (track.albumId && !library.albums.some(a => a.id === track.albumId && a.groupId === track.groupId)) {
      return fail('Album not found in group');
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
    const {exportSession:_, ...publicTrack} = track;
    return json({track:publicTrack}, 201);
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
    if (authorization.scope === 'export' &&
        track.exportSession !== authorization.path.slice(SESSION_PREFIX.length)) {
      return fail('This sign-in can only finalize its own uploads', 403);
    }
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
      const {exportSession:_, ...publicTrack} = track;
      return json({track:publicTrack});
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
