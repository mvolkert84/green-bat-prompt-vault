const CACHE = 'green-bat-prompt-vault-twilight-v2';
const ASSETS = [
  './assets/twilight/vault.js?v=2',
  './assets/twilight/vault.css?v=2',
  './assets/twilight/stage.js?v=1',
  './assets/twilight/4th-movement.webp',
  './assets/twilight/after-dark.webp',
  './assets/twilight/alan-walker-band.webp',
  './assets/twilight/arm.webp',
  './assets/twilight/enter-the-end.webp',
  './assets/twilight/ever-after.webp',
  './assets/twilight/loose-change.webp',
  './assets/twilight/oblivion.webp',
  './assets/twilight/pillars.webp',
  './assets/twilight/pivot.webp',
  './assets/twilight/plinth.webp',
  './assets/twilight/state-of-tension.webp',
  './assets/twilight/vault.webp',
  './assets/twilight/vertigo.webp',
  './',
  './index.html',
  './styles.css?v=underground-photo-v1',
  './record-vault.css?v=prompt-cards-1',
  './music-library.css?v=lyrics-ideas-1',
  './vault-after-hours.css?v=4',
  './audio-tags.js?v=final-design-1',
  './cloud-config.js?v=1',
  './cloud-client.js?v=remember-device-1',
  './music-library.js?v=twilight1',
  './lyrics-sync.js?v=1',
  './lyrics-workspace.js?v=draft-sync-1',
  './draft-cloud.js?v=1',
  './prompt-vibe.js?v=vertigo-upbeat-2026-12',
  './app.js?v=twilight2',
  './starter-data.js?v=vertigo-upbeat-2026-12',
  './prompt-sync.js?v=loose-change-recovery-1',
  './manifest.webmanifest',
  './icons/vault-vinyl-192.png',
  './icons/vault-vinyl-512.png',
  './icons/vault-vinyl-maskable-512.png',
  './assets/vault/4th-movement.webp',
  './assets/vault/after-dark.webp',
  './assets/vault/alan-walker-band-faded.webp',
  './assets/vault/groove-surface.webp',
  './assets/vault/blank-sleeve.webp',
  './assets/vault/brand-lockup.webp',
  './assets/vault/gbm-master-header.webp',
  './assets/vault/crate-back.webp',
  './assets/vault/crate-front.webp',
  './assets/vault/enter-the-end.webp',
  './assets/vault/ever-after.webp',
  './assets/vault/green-finish.webp',
  './assets/vault/loose-change.webp',
  './assets/vault/oblivion.webp',
  './assets/vault/pillars.webp',
  './assets/vault/room.webp',
  './assets/vault/state-of-tension.webp',
  './assets/vault/store-wall-mural.webp',
  './assets/vault/turntable.webp',
  './assets/vault/track-finish.webp',
  './assets/vault/vertigo-crate.webp',
  './assets/vault/vertigo.webp',
  './assets/vault/vinyl.webp',
  './assets/vault/walnut.webp',
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('green-bat-prompt-vault-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url),scope=new URL(self.registration.scope);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const isAppAsset=request.mode==='navigate'||/\.(?:html|css|js|json|webmanifest)$/.test(url.pathname);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(isAppAsset){
      try{
        const response=await fetch(request,{cache:'no-store'});
        if(response.ok)await cache.put(request,response.clone());
        return response;
      }catch(err){
        return await cache.match(request) ||
          (request.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
      }
    }
    const old=await cache.match(request);
    if(old)return old;
    const response=await fetch(request);
    if(response.ok)await cache.put(request,response.clone());
    return response;
  })());
});