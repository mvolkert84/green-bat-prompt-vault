import {arrange, scenery, distance, swipe, deck} from './stage.js?v=1';
import {parseLyrics, activeLyric} from '../../lyrics-sync.js?v=1';

const glyphs = {
  note:'M9 18V5l12-3v13M9 9l12-3M9 18a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0M21 15a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0',
  sliders:'M2 6h4m5 0h11M2 12h11m5 0h4M2 18h4m5 0h11M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  grid:'M2 2h7v7H2zM15 2h7v7h-7zM2 15h7v7H2zM15 15h7v7h-7z',
  heart:'M12 21L3 12C-3 4 7-1 12 6C17-1 27 4 21 12Z',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.2',
  lyrics:'M4 2h16v20H4zM8 7h8M8 12h8M8 17h5'
};
const svg = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[key]}"/></svg>`;
const pad = number => String(number).padStart(2,'0');
const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
const storeKey = 'greenbat-vault-collection-v1';

export function createVault({main,music,groups,cover,navigate,esc,toast,modalFrame,closeModal,uid}) {
  const {audio,icon,time} = music;
  const $ = selector => main.querySelector(selector);
  const ordered = () => arrange(groups());
  const byGroup = id => groups().find(g => g.id === id);
  let prefs;
  try { prefs = JSON.parse(localStorage.getItem(storeKey)); } catch {}
  prefs ||= {liked:[], lists:[], links:{}};
  function save() {
    try { localStorage.setItem(storeKey,JSON.stringify(prefs)); }
    catch { toast('Cannot save on this device. Check available storage.'); }
  }
  let page, selected = prefs.group, browsing, panel, list, version = 0;
  let catalog = {tracks:[],albums:[],loading:true};
  let shown, lyrics, activeLine = -1, lastId, cuePending = false;
  const songs = id => catalog.tracks.filter(track => track.groupId === id);
  const song = id => catalog.tracks.find(track => track.id === id);
  const album = track => catalog.albums.find(a => a.id === track?.albumId);
  const art = track => music.playerCover(track,album(track),byGroup(track.groupId));
  const groupArt = g => `<img src="${esc(cover(g))}" draggable="false" alt="${esc(g.name)}">`;
  const empty = msg => `<p class="gb-empty">${esc(msg)}</p>`;
  const choose = id => { selected = prefs.group = id; save(); };
  const link = (action,text,id='') => `<button class="gb-link" data-v="${action}" data-key="${esc(id)}">${text}</button>`;
  function reveal(rail,el,behavior='instant') {
    if (!el || !rail) return;
    const x = el.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (x<2 || x+el.offsetWidth>rail.clientWidth-2)
      rail.scrollTo({left:rail.scrollLeft+x-(rail.clientWidth-el.offsetWidth)/2,behavior});
  }
  function groupHeader(g) {
    return `<section class="gb-profile">${groupArt(g)}<div><h1>${esc(g.name)}</h1>
      <p>${esc(g.genre)}</p><button data-edit-group="${esc(g.id)}">Edit sleeve</button></div></section>`;
  }
  function home() {
    const all = ordered();
    let at = Math.max(0,all.findIndex(g=>g.id===selected));
    selected = all[at].id;
    main.innerHTML = `<section class="gb-home">
      <div class="gb-heading"><h1>Groups</h1><span id="ordinal"></span></div>
      <div class="gb-carousel" aria-label="Browse group sleeves" role="region">
      ${all.map((g,i)=>`<button data-v="sleeve" data-key="${i}" class="gb-sleeve">${groupArt(g)}</button>`).join('')}</div>
      <div class="gb-caption" aria-live="polite"></div>
      <div class="gb-actions"><button data-v="songs">${svg('note')} Songs</button><button data-v="prompts">${svg('sliders')} Prompts</button></div>
      <div class="gb-sub"><h2>All groups</h2><button data-go="groups" aria-label="View all groups">${svg('grid')}</button></div>
      <div class="gb-rail">${all.map((g,i)=>`<button data-v="pick" data-key="${i}">${groupArt(g)}</button>`).join('')}</div>
    </section>`;
    const row = $('.gb-carousel'),rail = $('.gb-rail');
    function position(delta=0) {
      row.classList.toggle('dragging',!!delta);
      Array.from(row.children).forEach((card,i)=>{
        const d = distance(i,at,all.length) + delta;
        const a = Math.min(1,Math.abs(d));
        card.style.zIndex = String(20-Math.round(10*a));
        card.style.transform = `translateX(${d*81}%) perspective(860px) rotateY(${-Math.sign(d)*a*50}deg) scale(${1-.22*a})`;
        card.style.filter = `brightness(${1-.36*a})`;
        card.style.opacity = Math.abs(d)>1.54 ? '0':'1';
        card.style.visibility = Math.abs(d)>2 ? 'hidden':'visible';
        card.tabIndex = i===at ? 0 : -1;
      });
    }
    function show(i,initial=false) {
      at=(i+all.length)%all.length;
      const g = all[at];
      if (!initial) choose(g.id);
      scenery(g.id);
      position();
      $('#ordinal').textContent=pad(at+1)+' / '+pad(all.length);
      $('.gb-caption').innerHTML=`<h2>${esc(g.name)}</h2><p>${esc(g.genre)}</p>`;
      Array.from(rail.children).forEach((item,n)=>item.setAttribute('aria-pressed',String(n===at)));
      reveal(rail,rail.children[at],initial?'instant':motion());
    }
    show(at,true);
    swipe(row,dir=>show(at+dir),position);
    $('.gb-home').addEventListener('click',e=>{
      const b=e.target.closest('[data-v]');
      if (!b) return;
      const i=Number(b.dataset.key);
      if (b.dataset.v==='pick' || (b.dataset.v==='sleeve' && i!==at)) show(i);
      else if (b.dataset.v==='sleeve' || b.dataset.v==='songs') navigate('group',selected);
      else if (b.dataset.v==='prompts') navigate('group',selected,'prompts');
    });
  }
  function grid() {
    main.innerHTML = `<section class="gb-page"><div class="gb-sub"><h1>All groups</h1>
      <button data-action="add-group">+ Add group</button></div><div class="gb-grid">
      ${ordered().map(g=>`<button data-v="select" data-key="${esc(g.id)}">${groupArt(g)}<strong>${esc(g.name)}</strong></button>`).join('')}
      </div></section>`;
  }
  function rows(tracks,edit=false) {
    return tracks.map(t=>`<div class="gb-row">
      <button data-v="play" data-key="${esc(t.id)}"><img alt="" loading="lazy" src="${esc(art(t))}">
      <span>${esc(t.title)}<small>${esc(byGroup(t.groupId)?.name || t.artist)}</small></span>${icon('play')}</button>
      ${edit?link('remove','Remove',t.id):link('add','+ List',t.id)}</div>`).join('');
  }
  function search() {
    main.innerHTML=`<section class="gb-page"><h1>Search</h1>
      <input class="gb-query" type="search" aria-label="Search" placeholder="Groups, songs or prompts"><div id="gb-results"></div></section>`;
    const input=$('.gb-query');
    input.oninput=()=>{
      const q=input.value.trim().toLowerCase();
      const matches = value=>String(value||'').toLowerCase().includes(q);
      const gs=ordered().filter(g=>matches(g.name+' '+g.genre));
      const ps=groups().flatMap(g=>g.prompts.filter(p=>matches(p.title+' '+p.text)).map(p=>[g,p]));
      const ts=catalog.tracks.filter(t=>matches(t.title+' '+t.artist));
      $('#gb-results').innerHTML=(gs.length?'<h2>Groups</h2><div class="gb-grid">'+gs.map(g=>
        `<button data-group="${esc(g.id)}">${groupArt(g)}${esc(g.name)}</button>`).join('')+'</div>':'')+
        (ts.length?'<h2>Songs</h2>'+rows(ts):'')+
        (q && ps.length?'<h2>Prompts</h2>'+ps.map(([g,p])=>link('preset',esc(g.name+' · '+p.title),p.id)).join(''):'')||
        empty(catalog.loading?'Loading library…':'No matches');
    };
    input.oninput();input.focus();
  }
  const playlist = () => list==='likes'? {name:'Liked songs',ids:prefs.liked}:prefs.lists.find(l=>l.id===list);
  function playlists() {
    const currentList=playlist();
    if (currentList) {
      const tracks=currentList.ids.map(song).filter(Boolean);
      main.innerHTML=`<section class="gb-page">${link('lists','‹ Playlists')}<h1>${esc(currentList.name)}</h1>
        ${tracks.length?link('play','▶ Play all',tracks[0].id)+rows(tracks,true):empty(catalog.loading?'Loading…':'No available songs. Add a song from the player or search.')}
        <button class="btn" data-go="search">Find songs</button>
        ${list==='likes'?'':link('delete-list','Delete playlist')}</section>`;
      return;
    }
    main.innerHTML=`<section class="gb-page"><div class="gb-sub"><h1>Playlists</h1>${link('new','+ Create')}</div>
      ${link('list',svg('heart')+' Liked songs · '+prefs.liked.length,'likes')}
      ${prefs.lists.map(l=>link('list',esc(l.name)+' · '+l.ids.length,l.id)).join('')}
      <h2>Group collections</h2><div class="gb-grid">${ordered().map(g=>`<button data-group="${esc(g.id)}">${groupArt(g)}${esc(g.name)}</button>`).join('')}</div>
      </section>`;
  }
  function openPlayer(id) {
    const {current}=music.state();
    browsing=id || current?.groupId || selected;
    panel=null;
  }
  function changeGroup(step) {
    const all=ordered(),i=all.findIndex(g=>g.id===browsing);
    browsing=all[(i+step+all.length)%all.length].id;
    choose(browsing);
    player();
  }
  function player(load=false) {
    const {current}=music.state();
    const g = byGroup(browsing)||byGroup(selected)||ordered()[0];
    if (!g) return;
    browsing=g.id;
    const tracks=songs(g.id);
    shown=current || tracks[0];
    const owner=byGroup(shown?.groupId)||g;
    const image=shown?art(shown):cover(g);
    scenery(owner.id);
    const oldStage=$('.gb-stage');
    const same=oldStage && oldStage.dataset.track===shown?.id && oldStage.querySelector('img').getAttribute('src')===image;
    const oldLeft=$('.gb-songs')?.dataset.group===g.id ? $('.gb-songs').scrollLeft : 0;
    main.innerHTML=`<section class="gb-player">
      <div class="gb-switch"><button data-v="back" aria-label="Previous group">${svg('left')}</button>
        <button data-v="chooser">${groupArt(g)}<b>${esc(g.name)}</b>${svg('down')}</button>
        <button data-v="forward" aria-label="Next group">${svg('right')}</button></div>
      <div class="gb-scene">${same?'':deck(esc(image))}</div>
      <div class="gb-info"><div><h1>${esc(shown?.title||g.name)}</h1><span>${esc(shown?owner.name:'Select a song')}</span></div>
        ${shown?`<button data-v="like" aria-label="Like song" aria-pressed="${prefs.liked.includes(shown.id)}">${svg('heart')}</button>`:''}</div>
      <div class="gb-transport">
        <input type="range" id="gb-seek" aria-label="Playback position" value="0" min="0" step=".1" disabled>
        <div class="gb-times"><span>0:00</span><span>0:00</span></div>
        <div class="gb-keys">
        <button data-music="shuffle" aria-label="Shuffle">${icon('shuffle')}</button>
        <button data-music="previous" aria-label="Previous song">${icon('prev')}</button>
        <button id="gb-toggle" data-v="toggle" aria-label="Play">${icon('play')}</button>
        <button data-music="next" aria-label="Next song">${icon('next')}</button>
        <button data-music="repeat" aria-label="Repeat">${icon('repeat')}</button>
        </div>
      </div>
      <div class="gb-collection"><div class="gb-sub"><button data-group="${esc(g.id)}">${esc(g.name)} songs ›</button>
        ${shown?link('add','+ List',shown.id):''}</div>
        <div class="gb-songs" data-group="${esc(g.id)}">${tracks.map(t=>`<button data-v="track" data-key="${esc(t.id)}" aria-pressed="${t.id===shown?.id}">
          <img loading="lazy" alt="" src="${esc(art(t))}"><span>${esc(t.title)}</span></button>`).join('')||
        empty(catalog.loading?'Loading songs…':catalog.error?'Cloud unavailable. Open the group to retry.':'No songs yet. Open the group to add music.')}</div></div>
      <div class="gb-tabs">${[['info','Song info'],['lyrics','Lyrics'],['sliders','Prompt']].map(([key,name])=>
        `<button data-v="detail" data-key="${key}" aria-expanded="${panel===key}">${svg(key)}${name}</button>`).join('')}</div>
      <section id="gb-detail"></section>
    </section>`;
    if (same) $('.gb-scene').append(oldStage);
    const scene=$('.gb-stage');
    scene.dataset.track=shown?.id||'';
    if (!same) scene.addEventListener('animationend',e=>{
      if (e.animationName==='cue' || (e.animationName==='land' && !scene.classList.contains('running')))
        scene.classList.remove('loading');
    });
    if (load && current && !prefs.still && motion() === 'smooth') {
      scene.classList.remove('loading');
      void scene.offsetWidth;
      scene.classList.add('loading');
    }
    swipe($('.gb-switch'),changeGroup);
    const rail=$('.gb-songs');
    rail.scrollLeft=oldLeft;
    reveal(rail,rail.querySelector('[aria-pressed=true]'));
    $('#gb-seek').oninput=e=>{ if (current) audio.currentTime=Number(e.target.value); };
    details();transport();tick();
  }
  function details() {
    const area=$('#gb-detail');
    activeLine=-1;
    lyrics=null;
    if (!panel) { area.innerHTML='';return; }
    if (!shown) {area.innerHTML=empty('Choose a track first.');return;}
    const g=byGroup(shown.groupId);
    const pick=prefs.links[shown.id] || shown.promptId;
    const preset=g?.prompts.find(p=>p.id===pick);
    const promptText=preset?.text||shown.stylePrompt||shown.prompt;
    if (panel==='info') {
      const record=album(shown);
      area.innerHTML=`<div class="gb-detail-info"><img src="${esc(art(shown))}" alt=""><div>
        <h2>${esc(shown.title)}</h2><p>${esc([shown.artist||g?.name,record?.title,shown.duration?time(shown.duration):''].filter(Boolean).join(' · '))}</p>
        <small>${shown.remote?'Streaming library':'On this device'}</small></div></div>
        ${link('add','Add to playlist',shown.id)}${link('library','Open group library',shown.groupId)}`;
    } else if (panel==='lyrics') {
      lyrics=parseLyrics(shown.lyrics);
      area.innerHTML=lyrics.lines.length?`<div class="gb-lyrics">${lyrics.lines.map(l=>
        l.time===null?`<p>${esc(l.line)}</p>`:`<button data-v="cue" data-key="${l.time}">${esc(l.line)}</button>`).join('')}</div>`:
        `<div class="gb-lyrics">${esc(lyrics.text||'No lyrics saved for this track.')}</div>`;
    } else {
      area.innerHTML=`<h2>${esc(preset?.title||'Style prompt')}</h2>
        <p class="gb-text">${esc(promptText||'No prompt linked to this song.')}</p>
        ${promptText?link('copy','Copy prompt'):''}
        <label class="field"><span>Linked preset · this device</span>
        <select id="gb-preset"><option value="">No linked preset</option>
        ${(g?.prompts||[]).map(p=>`<option value="${esc(p.id)}" ${p.id===pick?'selected':''}>${esc(p.category+' · '+p.title)}</option>`).join('')}</select></label>
        ${link('all-presets','All '+esc(g?.name)+' prompts ›',shown.groupId)}`;
      $('#gb-preset').onchange=e=>{prefs.links[shown.id]=e.target.value;save();details();};
    }
  }
  function transport() {
    if (page!=='player'||!$('.gb-stage')) return;
    const state=music.state(), playing=!!state.current&&!audio.paused;
    $('.gb-stage').classList.toggle('running',playing);
    $('#gb-toggle').disabled=!shown;
    $('#gb-toggle').innerHTML=icon(playing?'pause':'play');
    $('#gb-toggle').setAttribute('aria-label',playing?'Pause':'Play');
    for(const mode of ['shuffle','repeat','next','previous']){
      const btn=$(`[data-music="${mode}"]`);
      btn.disabled=!state.current;
      if (mode==='shuffle') btn.setAttribute('aria-pressed',state.shuffle);
      if (mode==='repeat') {
        btn.setAttribute('aria-pressed',state.repeatMode!=='off');
        btn.setAttribute('aria-label','Repeat '+state.repeatMode);
        btn.innerHTML=icon(state.repeatMode==='one'?'repeatOne':'repeat');
      }
      if (mode==='next') btn.disabled=!state.next;
    }
    tick();
  }
  function tick(){
    if(page!=='player'||!$('#gb-seek'))return;
    const state=music.state();
    const duration=state.current&&Number.isFinite(audio.duration)?audio.duration:shown?.duration||0;
    const elapsed=state.current?audio.currentTime||0:0;
    const amount=duration?Math.min(elapsed/duration,1):0;
    const slider=$('#gb-seek');
    slider.disabled=!state.current||!duration;
    slider.max=duration;
    slider.value=elapsed;
    slider.style.setProperty('--progress',amount*100+'%');
    $('.gb-times').firstChild.textContent=time(elapsed);
    $('.gb-times').lastChild.textContent=time(duration);
    $('.gb-arm').style.setProperty('--tracking',amount*18+'deg');
    $('[data-music="previous"]').disabled=!state.previous&&elapsed<3;
    if (panel!=='lyrics'||!lyrics?.cues.length) return;
    const index=activeLyric(lyrics.cues,elapsed);
    if (index===activeLine) return;
    activeLine=index;
    const box=$('.gb-lyrics');
    box.querySelector('.active')?.classList.remove('active');
    const line=box.children[index];
    if (line) {
      line.classList.add('active');
      box.scrollTo({top:box.scrollTop+line.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight*.36,behavior:motion()});
    }
  }
  function settings() {
    main.innerHTML=`<section class="gb-page"><h1>Settings</h1>
      <h2>Vault</h2>
      <button class="gb-link" data-go="groups">Manage groups</button>
      <button class="gb-link" data-action="add-group">Add group</button>
      <button class="gb-link" data-action="write-lyrics">Write lyrics</button>
      <button class="gb-link" data-action="add-prompt">Add prompt</button>
      <button class="gb-link" data-go="favorites">Favorite prompts</button>
      <button class="gb-link" data-action="open-settings">Library, updates &amp; backups</button>
      <h2>Playback</h2>
      <label class="gb-link"><input type="checkbox" id="gb-motion" ${prefs.still?'':'checked'}> Animate records and sleeves</label>
      <p>System reduced motion takes priority. Playlists, likes and song links stay on this device.</p></section>`;
    $('#gb-motion').onchange=e=>{prefs.still=!e.target.checked;applyMotion();save();};
  }
  function applyMotion(){document.body.classList.toggle('gb-still',!!prefs.still);}
  function newList(trackId) {
    modalFrame('New playlist',`<form id="gb-list-form"><label class="field"><span>Playlist name</span>
      <input name="title" maxlength="80" required></label><button class="btn primary">Create playlist</button></form>`);
    const form=document.getElementById('gb-list-form');
    form.elements.title.focus();
    form.onsubmit=e=>{
      e.preventDefault();
      const name=form.elements.title.value.trim();
      if(!name)return;
      const item={name,id:uid(),ids:trackId?[trackId]:[]};
      prefs.lists.push(item);
      save();closeModal();
      if (page==='playlists') playlists();
      toast('Playlist created');
    };
  }
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-v]');
    if(!btn)return;
    const {v,key}=btn.dataset;

    switch(v){
      case 'select': choose(key);navigate('home');break;
      case 'back':changeGroup(-1);break;
      case 'forward':changeGroup(1);break;
      case 'chooser':
        modalFrame('Browse groups',`<div class="gb-grid">${ordered().map(a=>`<button data-v="browse" data-key="${esc(a.id)}">${groupArt(a)}${esc(a.name)}</button>`).join('')}</div>`);break;
      case 'browse': closeModal();choose(key);browsing=key;player();break;
      case 'track':
        if (key===music.state().current?.id) music.toggle();
        else music.play(song(key),songs(browsing));
        break;
      case 'play': {
        const t=song(key);
        if(!t)break;
        const queue=page==='playlists'&&playlist()?playlist().ids.map(song).filter(Boolean):songs(t.groupId);
        navigate('player',t.groupId);
        music.play(t,queue);break;
      }
      case 'toggle':
        if (music.state().current) music.toggle();
        else if(shown) music.play(shown,songs(shown.groupId));
        break;
      case 'detail':
        panel=panel===key?null:key;
        main.querySelectorAll('.gb-tabs button').forEach(b=>b.setAttribute('aria-expanded',b.dataset.key===panel));
        details();tick();
        if(panel) $('.gb-tabs').scrollIntoView({block:'start',behavior:motion()});
        else window.scrollTo({top:0,behavior:motion()});
        break;
      case 'cue':if (music.state().current) audio.currentTime=Number(key);break;
      case 'library':navigate('group',key);break;
      case 'all-presets':navigate('group',key,'prompts');break;
      case 'preset': {
        const owner=groups().find(a=>a.prompts.some(p=>p.id===key));
        if(!owner)break;
        navigate('group',owner.id,'prompts');
        const card=Array.from(main.querySelectorAll('[data-expand]')).find(b=>b.dataset.expand===key);
        card?.click();main.querySelector('[aria-expanded=true][data-expand]')?.scrollIntoView({block:'center'});
        break;
      }
      case 'copy':
        try {await navigator.clipboard.writeText($('.gb-text').textContent); toast('Prompt copied');}
        catch {toast('Select the prompt to copy it manually.');}break;
      case 'like':
        if(!shown)break;
        if(prefs.liked.includes(shown.id))prefs.liked=prefs.liked.filter(id=>id!==shown.id);
        else prefs.liked.push(shown.id);
        save();btn.setAttribute('aria-pressed',prefs.liked.includes(shown.id));break;
      case 'lists':list=null;playlists();break;
      case 'list':list=key;playlists();break;
      case 'new':newList(key);break;
      case 'add':
        modalFrame('Add to playlist',link('new','+ New playlist',key)+prefs.lists.map(l=>
          `<button class="gb-link" data-v="append" data-key="${esc(key)}" data-list="${esc(l.id)}">${esc(l.name)}</button>`).join(''));break;
      case 'append': {
        const dest=prefs.lists.find(l=>l.id===btn.dataset.list);
        if(!dest)break;
        if(!dest.ids.includes(key))dest.ids.push(key);
        save();closeModal();toast('Saved to '+dest.name);
        if(page==='playlists')playlists();break;
      }
      case 'remove':{
        const ids=playlist().ids;
        if(ids.includes(key))ids.splice(ids.indexOf(key),1);
        save();playlists();break;
      }
      case 'delete-list':
        if(confirm('Delete this playlist? Your songs will stay in the library.')){
          prefs.lists=prefs.lists.filter(l=>l.id!==list);list=null;save();playlists();
        }break;
    }
  });
  function redraw() {
    if (!groups().length) return;
    if (page==='player') player();
    if (page==='playlists') playlists();
    if (page==='search') $('.gb-query')?.oninput();
  }
  async function refresh() {
    const request=++version;
    const data=await music.catalog();
    if(request!==version)return;
    catalog=data;redraw();
  }
  music.events.addEventListener('catalog',()=>{
    if (['player','search','playlists'].includes(page)) refresh();
  });
  music.events.addEventListener('track',()=>{
    const current=music.state().current;
    const changed=lastId!==current?.id;
    lastId=current?.id;
    if (page==='group' && changed && current) cuePending=true;
    if (page==='player'&&groups().length) {
      if (changed&&current) browsing=current.groupId;
      player(changed);
    }
  });
  music.events.addEventListener('transport',transport);
  for(const type of ['timeupdate','durationchange','seeked'])audio.addEventListener(type,tick);
  // Start streaming immediately on the originating tap, including on mobile.
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-music="track"],[data-music="play-list"]');
    if(page==='group'&&control)navigate('player',selected);
  });
  function render(next,id){
    version++;
    page=next;
    applyMotion();
    if (page!=='player')panel=null;
    if (!byGroup(selected))selected=ordered()[0]?.id;
    if (page==='group'&&byGroup(id))choose(id);
    if (page!=='home'&&page!=='player')scenery(selected);
    if (!groups().length&&page!=='settings'){
      main.innerHTML='<section class="gb-page"><h1>Your vault</h1><button class="btn" data-action="add-group">Add a group</button></section>';
      return;
    }
    if(page==='home')home();
    if(page==='groups')grid();
    if(page==='settings')settings();
    if(page==='search')search();
    if(page==='playlists'){list=null;playlists();}
    if(page==='player')player(cuePending);
    cuePending=false;
    if(['player','search','playlists'].includes(page))refresh();
  }
  return {render,openPlayer,groupHeader};
}
