import {describePrompt} from './prompt-vibe.js?v=vertigo-upbeat-2026-12';

(() => {
  'use strict';
  const STORE = 'greenbat-prompt-vault-v2';
  const seed = window.GREEN_BAT_STARTER || {version:2,groups:[]};
  const clone = obj => JSON.parse(JSON.stringify(obj));
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const color = c => /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#97e7b6';
  const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const main = document.getElementById('mainContent');
  const modal = document.getElementById('modalScrim');
  const modalBody = document.getElementById('modalBody');
  const toastEl = document.getElementById('toast');
  const importInput = document.getElementById('importFile');
  let toastTimer;
  let deferredInstall;
  let data = getSaved();
  // Built-in presets are an offline fallback; approved changes refresh remotely.
  const promptCloud = window.GreenBatPromptSync?.create({
    bundled: seed,
    getLibrary: () => data,
    applyLibrary: library => {
      const updated = normalizeLibrary(library);
      // A failed write must not advance the published snapshot.
      localStorage.setItem(STORE, JSON.stringify(updated));
      data = updated;
      render();
    }
  });
  let page = 'home';
  let activeGroup = null;
  let query = '';
  let category = 'All';
  let groupSearchOpen = false;
  let homeSearchOpen = false;
  let groupSection = 'music';
  const expanded = new Set();

  function normalizePrompt(p) {
    return {
      id: String(p?.id || uid()).slice(0,100),
      title: String(p?.title || 'Untitled Prompt').slice(0,80),
      category: String(p?.category || 'Core').slice(0,30),
      text: String(p?.text || '').slice(0,1000),
      favorite: !!p?.favorite,
      origin: p?.origin === 'reconstructed' ? 'reconstructed' : 'user'
    };
  }

  function normalizeGroup(g) {
    const name = String(g?.name || 'Untitled Group').slice(0,60);
    const artwork = typeof g?.artwork === 'string' && g.artwork.startsWith('data:image/') && g.artwork.length < 3_500_000 ? g.artwork : '';
    return {
      id: String(g?.id || uid()).slice(0,100),
      name,
      genre: String(g?.genre || '').slice(0,90),
      description: String(g?.description || '').slice(0,160),
      monogram: String(g?.monogram || name[0] || 'G').slice(0,2).toUpperCase(),
      color: color(g?.color),
      artwork,
      prompts: Array.isArray(g?.prompts) ? g.prompts.map(normalizePrompt) : []
    };
  }

  function normalizeLibrary(raw) {
    return {
      version: 2,
      groups: Array.isArray(raw?.groups) ? raw.groups.map(normalizeGroup) : []
    };
  }

  // Bring the approved Vertigo pack into an existing device library once.
  // Other prompts, user edits, favorites, and removed groups are left alone.
  function addApprovedVertigoPack(library) {
    const marker = 'greenbat-vertigo-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'vertigo');
      const original = seed.groups.find(group => group.id === 'vertigo');
      if (!target || !original) return library; // Never recreate a deleted group.
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const newPrompts = original.prompts.filter(prompt =>
        /^vertigo-(?:5|6|7|8|9|10)$/.test(prompt.id) && !existingIds.has(prompt.id));
      if (newPrompts.length) {
        target.prompts.push(...newPrompts.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      // The marker prevents deleted pack prompts reappearing on subsequent launches.
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* best-effort upgrade; keep the in-memory library usable */ }
    return library;
  }

  // Existing offline libraries may have no sync snapshot. Respect removals
  // if this device already received the upbeat styles through online sync.
  function addVertigoUpbeatPack(library) {
    const marker = 'greenbat-vertigo-upbeat-2026-12';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const snapshot = JSON.parse(localStorage.getItem('greenbat-published-prompts-snapshot-v1'));
      const target = library.groups.find(group => group.id === 'vertigo');
      const original = seed.groups.find(group => group.id === 'vertigo');
      if (target && original && !(snapshot?.promptsRevision >= 2026123001)) {
        const ids = new Set(target.prompts.map(prompt => prompt.id));
        const additions = original.prompts.filter(prompt =>
          /^vertigo-1[1-6]$/.test(prompt.id) && !ids.has(prompt.id));
        if (additions.length) {
          target.prompts.push(...additions.map(normalizePrompt));
          localStorage.setItem(STORE, JSON.stringify(library));
        }
      }
      localStorage.setItem(marker, 'applied');
    } catch (_) { /* Keep the current library available if storage fails. */ }
    return library;
  }

  // Bring approved Enter The End prompts into an existing device library once.
  // Never recreate deleted groups, overwrite matching IDs, or change saved favorites.
  function addApprovedEtePack(library) {
    const marker = 'greenbat-ete-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'enter-the-end');
      const original = seed.groups.find(group => group.id === 'enter-the-end');
      if (!target || !original) return library;
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const additions = original.prompts.filter(prompt =>
        /^enter-the-end-(?:7|8|9|10|11)$/.test(prompt.id) && !existingIds.has(prompt.id));
      if (additions.length) {
        target.prompts.push(...additions.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      // Respect later local deletions; don't re-add the pack on subsequent launches.
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* best-effort upgrade; retain the user's in-memory library */ }
    return library;
  }

  // Bring approved Loose Change prompts into existing device libraries once.
  // Preserve edits, favorites and deleted groups; never replace an existing ID.
  function addApprovedLooseChangePack(library) {
    const marker = 'greenbat-loose-change-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'loose-change');
      const original = seed.groups.find(group => group.id === 'loose-change');
      if (!target || !original) return library;
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const additions = original.prompts.filter(prompt =>
        /^loose-change-(?:5|6|7|8|9|10)$/.test(prompt.id) && !existingIds.has(prompt.id));
      if (additions.length) {
        target.prompts.push(...additions.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      // Mark once so user-deleted pack prompts do not return later.
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* best-effort upgrade; retain the user's in-memory library */ }
    return library;
  }

  // Bring approved After Dark styles into existing device libraries once.
  // Never recreate deleted groups, overwrite edits/favorites, or duplicate IDs.
  function addApprovedAfterDarkPack(library) {
    const marker = 'greenbat-after-dark-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'after-dark');
      const original = seed.groups.find(group => group.id === 'after-dark');
      if (!target || !original) return library;
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const additions = original.prompts.filter(prompt =>
        /^after-dark-(?:5|6|7|8|9|10)$/.test(prompt.id) && !existingIds.has(prompt.id));
      if (additions.length) {
        target.prompts.push(...additions.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      // Respect subsequent local deletions after the first successful upgrade.
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* best-effort upgrade; preserve the in-memory library */ }
    return library;
  }


  // One-time replacement of the four legacy Ever After presets with the
  // approved gothic pop-metal set. Preserve user-created additional prompts.
  function applyEverAfterRebuild(library) {
    const marker = 'greenbat-ever-after-rebuild-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'ever-after');
      const original = seed.groups.find(group => group.id === 'ever-after');
      if (!target || !original) return library; // Never recreate a deleted group.
      const bundledIds = new Set(original.prompts.map(prompt => prompt.id));
      const personalAdditions = target.prompts.filter(prompt => !bundledIds.has(prompt.id));
      target.prompts = [...original.prompts.map(normalizePrompt), ...personalAdditions];
      target.genre = original.genre;
      target.description = original.description;
      localStorage.setItem(STORE, JSON.stringify(library));
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* best-effort upgrade; preserve in-memory library */ }
    return library;
  }


  // One-time approved Pillars sound replacement. Backup first; retain personal
  // additions, holiday styles, group artwork, local songs and all other groups.
  function replacePillarsStreetRnb(library) {
    const marker = 'greenbat-pillars-street-rnb-rebuild-2026-12';
    const backupKey = 'greenbat-pillars-before-street-rnb-rebuild-2026-12';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'pillars');
      const official = seed.groups.find(group => group.id === 'pillars');
      if (!target || !official) return library; // Never restore a deleted group.
      const replacements = official.prompts.filter(prompt => prompt.category !== 'Holiday');
      if (replacements.length !== 12) return library; // Reject partial bundles.
      // Write a recoverable copy of the complete previous prompt list before changing it.
      if (!localStorage.getItem(backupKey)) {
        localStorage.setItem(backupKey, JSON.stringify(target.prompts));
      }
      const active = new Map(target.prompts.map(prompt => [prompt.id, prompt]));
      const retired = /^pillars-(?:2026-11-(?:[1-9]|1[0-2])|[1-3])$/;
      const personal = target.prompts.filter(prompt =>
        prompt.category !== 'Holiday' && !retired.test(prompt.id));
      const holiday = target.prompts.filter(prompt => prompt.category === 'Holiday');
      target.prompts = [
        ...replacements.map(prompt => normalizePrompt({
          ...prompt, favorite: active.get(prompt.id)?.favorite ?? prompt.favorite
        })),
        ...personal,
        ...holiday
      ];
      target.genre = official.genre;
      target.description = official.description;
      localStorage.setItem(STORE, JSON.stringify(library));
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Retain the original library when device storage fails. */ }
    return library;
  }

  // Replace the retired Pillars presets once on existing devices.
  // Back up the prior local Pillars library before replacement, including custom edits.
  // Never recreate a deliberately deleted group or change any other music group.
  function replacePillarsPack(library) {
    const marker = 'greenbat-pillars-rebuild-2026-11';
    // Newer Pillars rebuild already replaces these presets and preserves additions.
    try { if (localStorage.getItem('greenbat-pillars-street-rnb-rebuild-2026-12') === 'applied') return library; } catch (_) {}
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'pillars');
      const original = seed.groups.find(group => group.id === 'pillars');
      if (!target || !original) return library;
      const backupKey = 'greenbat-pillars-before-rebuild-2026-11';
      if (!localStorage.getItem(backupKey)) {
        localStorage.setItem(backupKey, JSON.stringify(target.prompts));
      }
      target.prompts = original.prompts.map(normalizePrompt);
      target.genre = original.genre;
      target.description = original.description;
      localStorage.setItem(STORE, JSON.stringify(library));
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Keep the existing library if local storage is unavailable */ }
    return library;
  }


  // Add Oblivion's approved debut pack once to existing device libraries.
  // Keep all existing groups, personal edits and favorites intact.
  function addApprovedOblivionPack(library) {
    const marker = 'greenbat-oblivion-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const original = seed.groups.find(group => group.id === 'oblivion');
      if (!original) return library;
      const existing = library.groups.find(group => group.id === 'oblivion');
      if (!existing) {
        library.groups.push(normalizeGroup(original));
      } else {
        const existingIds = new Set(existing.prompts.map(prompt => prompt.id));
        const missing = original.prompts.filter(prompt => !existingIds.has(prompt.id));
        if (missing.length) existing.prompts.push(...missing.map(normalizePrompt));
      }
      localStorage.setItem(STORE, JSON.stringify(library));
      // Respect a later local deletion of the group or individual presets.
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Keep the user's saved library if storage is unavailable */ }
    return library;
  }


  // Import the new approved blues-rock/trap group once on saved devices.
  // Merge into a pre-existing locally created Alan Walker Band if present.
  // Keep all local edits and other groups; do not re-add removed presets later.
  function addApprovedAlanWalkerPack(library) {
    const marker = 'greenbat-alan-walker-band-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const original = seed.groups.find(group => group.id === 'alan-walker-band');
      if (!original) return library;
      const existing = library.groups.find(group => group.id === 'alan-walker-band' || group.name.trim().toLowerCase() === 'alan walker band');
      if (!existing) {
        library.groups.push(normalizeGroup(original));
      } else {
        const existingIds = new Set(existing.prompts.map(prompt => prompt.id));
        const missing = original.prompts.filter(prompt => !existingIds.has(prompt.id));
        if (missing.length) existing.prompts.push(...missing.map(normalizePrompt));
      }
      localStorage.setItem(STORE, JSON.stringify(library));
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Retain saved content when storage is unavailable */ }
    return library;
  }

  // Replace the retired 4th Movement pack once, preserving a local recovery copy.
  // Do not recreate a deleted group or modify other groups.
  function replaceFourthMovementPack(library) {
    const marker = 'greenbat-4th-movement-rebuild-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === '4th-movement');
      const original = seed.groups.find(group => group.id === '4th-movement');
      if (!target || !original) return library;
      // Keep the original rebuild compatible with later seasonal additions.
      const corePack = original.prompts.filter(prompt => /^4th-movement-2026-11-(?:[1-9]|1[0-2])$/.test(prompt.id));
      if (corePack.length !== 12) return library;
      const backupKey = 'greenbat-4th-movement-before-rebuild-2026-11';
      if (!localStorage.getItem(backupKey)) {
        localStorage.setItem(backupKey, JSON.stringify(target.prompts));
      }
      target.prompts = corePack.map(normalizePrompt);
      target.genre = original.genre;
      target.description = original.description;
      localStorage.setItem(STORE, JSON.stringify(library));
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Keep the existing library if local storage is unavailable */ }
    return library;
  }

  // Ship approved Christmas funk styles to existing local Loose Change libraries once.
  // Respect removed groups, saved edits, favorites, and later deletions.
  function addApprovedLooseChangeHolidayPack(library) {
    const marker = 'greenbat-loose-change-holiday-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'loose-change');
      const original = seed.groups.find(group => group.id === 'loose-change');
      if (!target || !original) return library;
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const additions = original.prompts.filter(prompt =>
        /^loose-change-(?:11|12|13|14|15|16)$/.test(prompt.id) && !existingIds.has(prompt.id));
      if (additions.length) {
        target.prompts.push(...additions.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Preserve the loaded library if local storage is unavailable */ }
    return library;
  }

  // Add the approved 4th Movement holiday collection once without changing existing presets.
  function addApprovedFourthMovementHolidayPack(library) {
    const marker = 'greenbat-4th-movement-holiday-pack-2026-11';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === '4th-movement');
      const original = seed.groups.find(group => group.id === '4th-movement');
      if (!target || !original) return library;
      const holidayPack = original.prompts.filter(prompt =>
        /^4th-movement-holiday-2026-11-[1-6]$/.test(prompt.id) && prompt.category === 'Holiday');
      if (holidayPack.length !== 6) return library;
      const existingIds = new Set(target.prompts.map(prompt => prompt.id));
      const additions = holidayPack.filter(prompt => !existingIds.has(prompt.id));
      if (additions.length) {
        target.prompts.push(...additions.map(normalizePrompt));
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Preserve the loaded library if local storage is unavailable */ }
    return library;
  }


  // One-time approved Loose Change funk-rock rebuild for existing device libraries.
  // Update only exact, unedited original presets. Keep local title/text/category
  // customizations, favorites, user-added prompts and all seasonal styles intact.
  function applyLooseChangeFunkRockRebuild(library) {
    const marker = 'greenbat-loose-change-funk-rock-rebuild-2026-12';
    try {
      if (localStorage.getItem(marker) === 'applied') return library;
      const target = library.groups.find(group => group.id === 'loose-change');
      const original = seed.groups.find(group => group.id === 'loose-change');
      if (!target || !original) return library;
      const recoveryCopy = {genre: target.genre, description: target.description, prompts: clone(target.prompts)};
      const previous = {"loose-change-1":["Funk-Pop Core","Core","Modern funk-pop with elastic melodic bass guitar, tight pocket drums, crisp rhythm guitar, playful keyboard stabs and warm retro-soul accents. Charismatic male lead vocals with confident conversational phrasing, bright memorable hooks, layered harmonies and danceable syncopation. Clean, polished and human studio production; energetic without feeling novelty or cartoonish."],"loose-change-2":["Retro Pocket","Retro","Vintage-inspired funk with dry punchy drums, percussive slap and fingerstyle bass, wah guitar, clavinet and sparse brass accents. Tight rhythmic male lead, smooth soulful chorus and little instrumental turnarounds. Analog warmth and authentic band groove with modern low-end control."],"loose-change-3":["Downtown Funk","Upbeat","Up-tempo funk-pop with crisp disco-leaning rhythm guitar, deep bouncing bass, snappy drums and colorful synth stabs. Rhythmic confident vocals, uplifting melodic hooks and an easy head-nod dance floor drive. Bright but tasteful, polished radio-ready mix with real groove and no oversized EDM drop."],"loose-change-4":["After Hours Groove","Slow Burn","Late-night smooth funk-pop. Rounded bass, mellow electric piano, soft muted guitar, restrained drums, subtle analog keys and a relaxed pocket. Soulful expressive male vocal, understated harmonies and a chorus that glides rather than shouts. Warm urban atmosphere and sophisticated minimal production."],"loose-change-5":["Brass Tax","Upbeat","Explosive modern funk-pop fused with classic brass-driven soul and New Orleans-style rhythmic swagger. Thick bouncing electric bass, tight live drums, syncopated rhythm guitar, gritty Hammond organ, punchy trumpet and trombone riffs. Charismatic male lead vocals with confident rhythmic phrasing, soulful melodic choruses and tight backing harmonies. Dynamic horn call-and-response, infectious instrumental breaks and natural live-band energy. Crisp modern production with vintage warmth, relentless pocket and playful sophistication."],"loose-change-6":["Neon Circuit","Electronic","Modern funk-pop fused with 1980s electro-funk and analog synth-boogie. Rubber-band synth bass layered with expressive electric bass, crisp drum-machine grooves, funky muted guitar, shimmering vintage synthesizers, talkbox accents and bright keyboard hooks. Smooth charismatic male vocals alternating between rhythmic verses and soaring soulful choruses. Catchy harmonies, syncopated electronic percussion and addictive melodic bass movement. Glossy neon production with authentic funk swing, danceable momentum and warm human character, never generic EDM."],"loose-change-7":["Sidewalk Swagger","Hip-Hop","Groove-heavy funk-pop blending 1990s West Coast hip-hop production, G-funk textures and classic soul. Deep elastic fingerstyle bass, laid-back punchy hip-hop drums, clipped wah guitar, warm Rhodes keys, smooth synth leads and occasional brass stabs. Confident male vocals with conversational rhythmic delivery, subtle melodic rap inflections and infectious fully sung funk-pop choruses. Soulful background harmonies, relaxed streetwise charisma and spacious bass-driven production. Cool, playful and stylish without becoming aggressive or losing the organic funk groove."],"loose-change-8":["Grease & Gold","Rock","Gritty modern funk-pop fused with blues-rock and Southern soul. Thick fingerstyle electric bass, gritty syncopated guitar riffs, bluesy wah leads, dry punchy drums, Hammond organ and occasional gritty brass accents. Charismatic slightly raspy male vocals with rhythmic swagger, expressive blues inflections and smooth melodic funk-pop choruses. Tight rhythmic breaks, tasteful guitar improvisations, dynamic stop-start grooves and infectious vocal hooks. Warm analog grit with polished modern low end, muscular danceable pocket and no excessive rock distortion."],"loose-change-9":["Velvet Theory","Slow Burn","Sophisticated modern funk-pop fused with jazz-funk and contemporary neo-soul. Fluid melodic electric bass, intricate but relaxed pocket drums, warm Rhodes chords, jazzy guitar voicings, subtle muted trumpet, clavinet accents and tasteful chromatic harmonies. Smooth expressive male lead vocals with confident rhythmic verses, soulful melodic hooks and layered background harmonies. Rich extended chords, unexpected rhythmic accents and restrained instrumental improvisation. Intimate polished production, warm analog textures and irresistible head-nodding groove without sacrificing memorable pop songwriting."],"loose-change-10":["House Money","Dance","High-energy funk-pop fused with soulful funky house and modern nu-disco. Deep bouncing live electric bass layered with a controlled electronic sub, crisp four-on-the-floor drums, syncopated rhythm guitar, bright piano stabs, filtered synth accents and tightly arranged disco strings. Charismatic male vocals with rhythmic funky verses, soaring soulful pop hooks and infectious layered harmonies. Dynamic groove builds, tasteful filtered breaks and hypnotic bass-led instrumental sections. Sleek club-ready production with organic funk musicianship, uplifting momentum and no oversized festival EDM drops."]};
      const updatedById = new Map(original.prompts.map(prompt => [prompt.id, prompt]));
      const newStyles = original.prompts.filter(p => /^(?:loose-change-17|loose-change-18)$/.test(p.id));
      if (newStyles.length !== 2) return library;
      let changed = false;
      for (const current of target.prompts) {
        const old = previous[current.id];
        const approved = updatedById.get(current.id);
        if (!old || !approved) continue;
        if (current.title === old[0] && current.category === old[1] && current.text === old[2]) {
          current.title = approved.title;
          current.category = approved.category;
          current.text = approved.text;
          current.origin = 'user';
          changed = true;
        }
      }
      const currentIds = new Set(target.prompts.map(p => p.id));
      const missing = newStyles.filter(p => !currentIds.has(p.id)).map(normalizePrompt);
      if (missing.length) {
        const seasonalAt = target.prompts.findIndex(p => p.category === 'Holiday');
        target.prompts.splice(seasonalAt < 0 ? target.prompts.length : seasonalAt, 0, ...missing);
        changed = true;
      }
      if (target.genre === 'Funk-pop · Soulful rhythm') {
        target.genre = original.genre; changed = true;
      }
      if (target.description === 'Elastic basslines, charm and catchy pop melodies') {
        target.description = original.description; changed = true;
      }
      if (changed) {
        // Retain a local recovery copy of previous Loose Change presets.
        const backupKey = 'greenbat-loose-change-before-funk-rock-rebuild-2026-12';
        if (!localStorage.getItem(backupKey)) {
          localStorage.setItem(backupKey, JSON.stringify(recoveryCopy));
        }
        localStorage.setItem(STORE, JSON.stringify(library));
      }
      localStorage.setItem(marker, 'applied');
    } catch (e) { /* Keep the existing library if browser storage is unavailable */ }
    return library;
  }

  function getSaved() {
    const migrations = [
      addApprovedVertigoPack,
      addVertigoUpbeatPack,
      addApprovedEtePack,
      addApprovedLooseChangePack,
      addApprovedLooseChangeHolidayPack,
      applyLooseChangeFunkRockRebuild,
      addApprovedAfterDarkPack,
      applyEverAfterRebuild,
      replacePillarsStreetRnb,
      replacePillarsPack,
      addApprovedOblivionPack,
      addApprovedAlanWalkerPack,
      replaceFourthMovementPack,
      addApprovedFourthMovementHolidayPack
    ];
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved && Array.isArray(saved.groups)) {
        return migrations.reduce((library, migrate) => migrate(library), normalizeLibrary(saved));
      }
      const legacy = JSON.parse(localStorage.getItem('greenbat-prompt-vault-v1'));
      if (legacy && Array.isArray(legacy.groups)) {
        return migrations.reduce((library, migrate) => migrate(library), normalizeLibrary(legacy));
      }
    } catch (e) { /* storage unavailable */ }
    // Fresh installs already have all shipped packs. Never reimport deleted presets.
    try {
      [
        'greenbat-vertigo-pack-2026-11',
        'greenbat-vertigo-upbeat-2026-12',
        'greenbat-ete-pack-2026-11',
        'greenbat-loose-change-pack-2026-11',
        'greenbat-loose-change-holiday-pack-2026-11',
        'greenbat-loose-change-funk-rock-rebuild-2026-12',
        'greenbat-after-dark-pack-2026-11',
        'greenbat-ever-after-rebuild-2026-11',
        'greenbat-pillars-rebuild-2026-11',
        'greenbat-pillars-street-rnb-rebuild-2026-12',
        'greenbat-oblivion-pack-2026-11',
        'greenbat-alan-walker-band-pack-2026-11',
        'greenbat-4th-movement-rebuild-2026-11',
        'greenbat-4th-movement-holiday-pack-2026-11'
      ].forEach(marker => localStorage.setItem(marker, 'applied'));
    } catch (e) { /* storage unavailable */ }
    window.GreenBatPromptSync?.checkpointFreshLibrary(seed);
    return normalizeLibrary(seed);
  }

  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(normalizeLibrary(data))); }
    catch (e) { toast('Storage is full or unavailable — export a backup'); }
  }

  function allPrompts() {
    return data.groups.flatMap(g => g.prompts.map(p => ({...p, groupId: g.id, groupName: g.name, groupColor: g.color, groupArtwork: g.artwork || ''})));
  }

  function findGroup(id) { return data.groups.find(g => g.id === id); }
  function findPrompt(id) {
    for (const group of data.groups) {
      const prompt = group.prompts.find(p => p.id === id);
      if (prompt) return {group, prompt};
    }
    return null;
  }

  function statText() {
    const count = allPrompts().length;
    return `<div class="statline"><span class="stat"><strong>${data.groups.length}</strong> music groups</span><span class="stat"><strong>${count}</strong> style prompts</span><span class="stat">Offline ready · Desktop friendly · Local edits</span></div>`;
  }

  function searchMarkup(placeholder) {
    return `<label class="search-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="7"/><path d="m16 16 5 5"/></svg><span class="sr-only">Search</span><input id="searchInput" type="search" value="${escapeHTML(query)}" placeholder="${escapeHTML(placeholder)}" autocomplete="off" aria-label="Search groups and prompts"></label>`;
  }


  const printedSleeves = new Map([
    ['vertigo', 'Vertigo'], ['state-of-tension', 'State of Tension'],
    ['enter-the-end', 'Enter the End'], ['4th-movement', '4th Movement'],
    ['after-dark', 'After Dark'], ['loose-change', 'Loose Change'],
    ['ever-after', 'Ever After Project'], ['pillars', 'Pillars'],
    ['oblivion', 'Oblivion'], ['alan-walker-band', 'Alan Walker Band']
  ]);

  const featuredSleeves = ['vertigo', 'enter-the-end', 'loose-change', 'after-dark', 'ever-after', 'pillars'];
  function sleeveRank(id) {
    const index = featuredSleeves.indexOf(id);
    return index === -1 ? featuredSleeves.length : index;
  }

  function groupSleeve(g) {
    if (printedSleeves.has(g.id)) return g.id;
    const name = g.name.trim().toLowerCase();
    if (name === 'alan walker band') return 'alan-walker-band';
    if (name === 'oblivion') return 'oblivion';
    return 'blank-sleeve';
  }

  function groupCover(g, large = false) {
    const sleeve = groupSleeve(g);
    const image = sleeve === 'alan-walker-band' ? 'alan-walker-band-faded' :
      large && sleeve === 'vertigo' ? 'vertigo-crate' : sleeve;
    return g.artwork || './assets/vault/' + image + '.webp';
  }

  function groupThumbMarkup(g, large = false) {
    const custom = Boolean(g.artwork);
    const sleeve = groupSleeve(g);
    const printed = sleeve !== 'blank-sleeve' && !custom;
    const artwork = groupCover(g, large);
    const showTitle = !printed || g.name.toLowerCase() !== printedSleeves.get(sleeve).toLowerCase();
    return `<div class="sleeve-art mockup-sleeve ${custom ? 'custom-cover' : ''} ${large && sleeve === 'vertigo' && !custom ? 'vertigo-crate-art' : ''}" style="--accent:${color(g.color)}">
      <img src="${escapeHTML(artwork)}" alt="" loading="${large ? 'eager' : 'lazy'}" decoding="async">
      ${showTitle ? `<span class="${custom || printed ? 'custom-sleeve-caption' : 'sleeve-art-title'}">${escapeHTML(g.name)}</span>` : ''}
    </div>`;
  }

  function groupCard(g) {
    const favs = g.prompts.filter(p => p.favorite).length;
    const name = escapeHTML(g.name);
    return `<button class="group-card record-sleeve mockup-group-card" type="button" data-group="${escapeHTML(g.id)}" aria-label="Open ${name}">
      <img class="group-card-art" src="${escapeHTML(groupCover(g))}" alt="" loading="lazy" decoding="async">
      <span class="group-card-name">${name}</span>
      ${favs ? '<span class="sleeve-favorite-indicator" title="' + favs + ' favorite prompts" aria-hidden="true">★</span>' : ''}
    </button>`;
  }

  function featuredCard(p) {
    return `<div class="featured-card"><span class="mini">${escapeHTML(p.groupName)}</span><h3>${escapeHTML(p.title)}</h3><div class="minor">${escapeHTML(p.category)} · ${p.text.length} characters</div><button class="btn primary sm" type="button" data-copy="${escapeHTML(p.id)}">Copy prompt</button></div>`;
  }


  function promptCard(p, showGroup = false) {
    const open = expanded.has(p.id);
    const isHoliday = String(p.category || '').trim().toLowerCase() === 'holiday';
    const pid = escapeHTML(p.id), accent = color(p.groupColor || '#96a96a');
    const vibe = describePrompt(p);
    const tempo = vibe.tags.find(cue => / BPM$/.test(cue));
    const otherCues = vibe.tags.filter(cue => cue !== tempo);
    const quickView = vibe.summary || otherCues.join(' · ');
    return '<article class="prompt-card mockup-preset' + (isHoliday ? ' holiday-preset' : '') + '" style="--track-accent:' + accent + '">' +
      '<div class="mockup-preset-row">' +
        '<div class="preset-name">' +
          '<h3><button class="preset-reveal" type="button" data-expand="' + pid + '" aria-expanded="' + open +
            '" aria-label="' + (open ? 'Hide' : 'View') + ' full prompt: ' + escapeHTML(p.title) + '">' +
            '<span class="preset-title">' + escapeHTML(p.title) + '</span><span class="preset-chevron" aria-hidden="true"></span></button></h3>' +
          '<div class="preset-label">' + (showGroup ? escapeHTML(p.groupName) + ' · ' : '') + escapeHTML(p.category) +
            (tempo ? '<span class="preset-tempo"> · ' + escapeHTML(tempo) + '</span>' : '') + '</div>' +
        '</div>' +
        '<button type="button" class="star preset-star ' + (p.favorite ? 'selected' : '') +
          '" data-favorite="' + pid + '" aria-pressed="' + p.favorite + '" aria-label="Favorite: ' +
          escapeHTML(p.title) + '">' + (p.favorite ? '★' : '☆') + '</button>' +
        '<button type="button" class="preset-copy" data-copy="' + pid + '" aria-label="Copy ' +
          escapeHTML(p.title) + ' to clipboard">Copy</button>' +
        (quickView ? '<p class="preset-summary">' + escapeHTML(quickView) + '</p>' : '') +
      '</div>' +
      (open ? '<div class="expanded-text mockup-expanded"><div class="preset-category">' +
        escapeHTML(p.category) + ' · ' + p.text.length +
        '/1000 characters</div>' + escapeHTML(p.text) +
        '<div class="preset-expanded-actions"><button type="button" class="btn ghost sm" data-edit-prompt="' +
        pid + '">Edit this preset</button></div></div>' : '') +
    '</article>';
  }

  function matchesPrompt(p, q) {
    if (!q || [p.title,p.category,p.text,p.groupName].join(' ').toLowerCase().includes(q)) return true;
    const vibe = describePrompt(p);
    return [vibe.summary, ...vibe.tags].join(' ').toLowerCase().includes(q);
  }


function renderHome() {
    const q = query.toLowerCase().trim();
    const matched = data.groups.filter(g => [g.name,g.genre,g.description,...g.prompts.map(p=>p.title+' '+p.text)]
      .join(' ').toLowerCase().includes(q))
      .sort((a, b) => sleeveRank(a.id) - sleeveRank(b.id));
    const favs = allPrompts().filter(p=>p.favorite).slice(0,6);
    main.innerHTML =
      '<section class="store-hero" aria-labelledby="vaultHomeTitle"><div>' +
      '<p class="vault-kicker">Green Bat Music</p><h1 id="vaultHomeTitle">Record Vault</h1></div></section>' +
      (homeSearchOpen ? '<div class="vault-compact-toolbar">' + searchMarkup('Search groups or style prompts…') +
        '<button type="button" class="vault-small-add" data-action="add-group" title="Add group" aria-label="Add music group">+</button></div>' : '') +
      '<div class="vault-shelf-head"><h2>Browse the crates</h2><span>' + matched.length +
        (matched.length === 1 ? ' group' : ' groups') + '</span></div>' +
      '<section class="group-grid mockup-sleeve-grid" id="musicGroupsHeading" aria-label="Music group sleeves">' +
        matched.map(groupCard).join('') + '</section>' +
      (matched.length ? '' : '<div class="empty-state"><h3>No matching records</h3><p>Try a different search.</p></div>') +
      (q ? '' : '<section class="featured-section"><div class="section-bar"><h2>Favorite Presets</h2>' +
          '<button type="button" class="btn ghost sm" data-go="favorites">See all</button></div>' +
          (favs.length ? '<div class="featured-row">' + favs.map(featuredCard).join('') + '</div>' :
            '<div class="section-note">Tap a star on a style prompt to save it here.</div>') +
          '</section>') +
      '<p class="footer-note">GREEN BAT MUSIC · PERSONAL RECORD ARCHIVE</p>';
  }

  function renderGroup() {
    const g = findGroup(activeGroup);
    if (!g) {page='home';renderHome();return;}
    const q = query.toLowerCase().trim();
    const categories = ['All',...new Set(g.prompts.map(p=>p.category))];
    if(!categories.includes(category)) category='All';
    const matched = g.prompts.filter(p=>(category==='All'||p.category===category)&&matchesPrompt({...p,groupName:g.name},q));
    const tags = [...new Set(g.prompts.map(p=>p.category))].slice(0,3);
    const missingRelease = g.id === 'loose-change' && groupSection === 'prompts'
      ? window.GreenBatPromptSync?.missingLooseChangePresets(data, seed)?.length || 0 : 0;
    const recovery = missingRelease
      ? '<p><button type="button" class="btn sm" data-action="restore-loose-change">Restore missing Loose Change presets (' + missingRelease + ')</button></p>'
      : '';
    main.innerHTML =
      '<div class="group-layout">' +
      '<section class="mockup-crate-shell" style="--accent:' + color(g.color) + '">' +
        '<div class="crate-stage" role="img" aria-label="Record sleeve in a vintage crate with a Green Bat Music nameplate">' +
          '<div class="crate-main-cover">' + groupThumbMarkup(g,true) + '</div>' +
          '<div class="crate-front-wood" aria-hidden="true"></div>' +
        '</div>' +
        '<div class="crate-details">' +
          '<h1>' + escapeHTML(g.name) + '</h1>' +
          '<div class="crate-tags">' + tags.map(t=>'<span class="crate-tag">'+escapeHTML(t)+'</span>').join('') + '</div>' +
          '<p>' + escapeHTML(g.description || g.genre) + '</p>' +
          '<div class="crate-meta-bar"><span>' + escapeHTML(g.description ? g.genre : '') + '</span>' +
            '<button type="button" class="crate-edit-button" data-edit-group="' + escapeHTML(g.id) + '" aria-label="Edit ' + escapeHTML(g.name) + ' artwork and details">Edit sleeve</button></div>' +
        '</div>' +
      '</section>' +
      '<section class="group-soundboard" aria-label="Group library">' +
      '<nav class="group-library-tabs" aria-label="Group sections">' +
        '<button type="button" class="vault-tab ' + (groupSection === 'music' ? 'active' : '') +
          '" data-action="group-music" aria-pressed="' + (groupSection === 'music') + '">Music</button>' +
        '<button type="button" class="vault-tab ' + (groupSection === 'prompts' ? 'active' : '') +
          '" data-action="group-prompts" aria-pressed="' + (groupSection === 'prompts') + '">Style Prompts</button>' +
      '</nav>' +
      (groupSection === 'music' ?
        '<section id="musicLibrary" aria-label="Music library" aria-busy="true"><p class="record-empty">Loading music library…</p></section>' :
      '<div class="mockup-prompts-heading">' +
        '<h2>Prompts <span class="preset-count" aria-label="' + matched.length + ' of ' + g.prompts.length +
          ' prompts">' + (matched.length === g.prompts.length ? g.prompts.length : matched.length + ' / ' + g.prompts.length) + '</span></h2>' +
        '<button type="button" class="preset-search-toggle" data-action="toggle-group-search" aria-expanded="' + groupSearchOpen + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.8"/><path d="m15 15 4.5 4.5"/></svg>' +
          (q || category !== 'All' ? 'Filters active' : 'Search &amp; filter') + '</button>' +
      '</div>' +
      (groupSearchOpen ? '<div class="mockup-search-panel"><div class="toolbar">' + searchMarkup('Search this group...') + '</div>' +
      '<div class="filter-row" aria-label="Prompt category filters">' +
      categories.map(cat=>'<button type="button" class="filter-chip ' + (cat===category?'active':'') +
        '" data-category="' + escapeHTML(cat) + '" aria-pressed="' + (cat===category) + '">' + escapeHTML(cat) + '</button>').join('') + '</div></div>' : '') +
      recovery +
      '<section class="prompt-stack mockup-track-list" aria-label="Style prompt soundboard">' +
        matched.map(p=>promptCard({...p,groupColor:g.color})).join('') +
      '</section>' +
      (matched.length?'':'<div class="empty-state"><h3>No prompts found</h3><p>Change the search or filters.</p></div>') +
      '<button type="button" class="mockup-add-prompt" data-action="add-prompt">＋ &nbsp; Add Prompt</button>') + '</section></div>';
    const library = document.getElementById('musicLibrary');
    if (library) music.render(library, g);
  }

function renderFavorites() {
    const q=query.toLowerCase().trim(), favs=allPrompts().filter(p=>p.favorite&&matchesPrompt(p,q));
    main.innerHTML='<section class="hero vault-masthead mockup-masthead">' +
      '<span class="vault-eyebrow">YOUR MOST-PLAYED IDEAS</span>' +
      '<h1 class="vault-title">Favorite<br>Presets</h1>' +
      '<p class="vault-tagline">Your personal crate of go-to sounds.</p>' +
      '<nav class="vault-tabs"><button type="button" class="vault-tab" data-go="home">◉ Music Groups</button>' +
      '<button type="button" class="vault-tab active" data-go="favorites">★ Favorites</button></nav></section>' +
      '<div class="vault-compact-toolbar">'+searchMarkup('Find a favorite preset...')+'</div>' +
      '<div class="section-bar"><h2>Favorite Soundboard</h2><span class="section-note">'+favs.length+' saved</span></div>' +
      '<section class="prompt-stack mockup-track-list">'+favs.map(p=>promptCard(p,true)).join('')+'</section>' +
      (favs.length?'':'<div class="empty-state"><h3>No favorite presets yet</h3><p>Star a prompt to keep it here.</p></div>');
  }

  function setActiveNav() {
    const home = document.getElementById('nav-home');
    home?.classList.toggle('active', page === 'home');
    if (page === 'home') home?.setAttribute('aria-current', 'page');
    else home?.removeAttribute('aria-current');
  }

  function render() {
    if (document.body) document.body.dataset.vaultPage = page;
    if (page === 'group') renderGroup();
    else if (page === 'favorites') renderFavorites();
    else renderHome();
    setActiveNav();
  }

  function navigate(to, id = null, section = 'music') {
    page = to;
    groupSearchOpen = false;
    homeSearchOpen = false;
    query = '';
    category = 'All';
    expanded.clear();
    if (to === 'group') { activeGroup = id; groupSection = section; }
    render();
    window.scrollTo({top:0, behavior:'instant'});
    main.focus();
  }

  function toast(message) {
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 1800);
  }

  function modalFrame(title, inner) {
    modalBody.innerHTML = `<div class="modal-head"><h2 id="modalTitle">${escapeHTML(title)}</h2><button class="close-btn" type="button" data-action="close-modal" aria-label="Close">×</button></div>${inner}`;
    modal.hidden = false;
  }
  function closeModal() { modal.hidden = true; modalBody.innerHTML = ''; }

  async function copyPrompt(id) {
    const found = findPrompt(id);
    if (!found) return;
    try {
      await navigator.clipboard.writeText(found.prompt.text);
      toast(`Copied “${found.prompt.title}”`);
    } catch (e) {
      expanded.add(id);
      render();
      toast('Copy blocked here; open the text and select it');
    }
  }

  function toggleFavorite(id) {
    const f = findPrompt(id);
    if (!f) return;
    f.prompt.favorite = !f.prompt.favorite;
    persist();
    render();
    toast(f.prompt.favorite ? 'Added to favorites' : 'Removed from favorites');
  }

  function promptForm(id) {
    const groups = data.groups;
    const found = id ? findPrompt(id) : null;
    const p = found?.prompt;
    const groupId = found?.group.id || activeGroup || groups[0]?.id || '';
    modalFrame(p ? 'Edit style prompt' : 'Add style prompt', `<form id="promptForm"><input type="hidden" name="promptId" value="${escapeHTML(p?.id || '')}"><label class="field"><span>Music group</span><select name="groupId">${groups.map(g => `<option value="${escapeHTML(g.id)}" ${g.id===groupId?'selected':''}>${escapeHTML(g.name)}</option>`).join('')}</select></label><label class="field"><span>Prompt title</span><input name="title" maxlength="80" required placeholder="e.g. Core, Heavy, Slow Burn" value="${escapeHTML(p?.title || '')}"></label><label class="field"><span>Category</span><input name="category" maxlength="30" placeholder="Core" value="${escapeHTML(p?.category || '')}"></label><label class="field"><span>Prompt text</span><textarea name="text" maxlength="1000" required placeholder="Describe the genre, instrumentation, vocals, mood and production...">${escapeHTML(p?.text || '')}</textarea></label><p class="field-note"><span id="editorCount">${p?.text.length || 0}</span>/1000 characters · Saves to this device</p><div class="form-foot">${p ? `<button type="button" class="btn danger" data-delete-prompt="${escapeHTML(p.id)}">Delete</button>` : '<span></span>'}<button type="submit" class="btn primary">Save style prompt</button></div></form>`);
  }

  function groupForm(id) {
    const g = id ? findGroup(id) : null;
    modalFrame(g ? 'Edit music group' : 'Add music group', `<form id="groupForm"><input type="hidden" name="groupId" value="${escapeHTML(g?.id || '')}"><label class="field"><span>Group name</span><input name="name" maxlength="60" required placeholder="Band or project name" value="${escapeHTML(g?.name || '')}"></label><label class="field"><span>Genre subtitle</span><input name="genre" maxlength="90" value="${escapeHTML(g?.genre || '')}" placeholder="e.g. Hip-hop · Metal"></label><label class="field"><span>Short description</span><input name="description" maxlength="160" value="${escapeHTML(g?.description || '')}"></label><label class="field"><span>Accent color</span><input name="color" type="color" value="${color(g?.color || '#97e7b6')}"></label><div class="artwork-editor"><div class="artwork-preview" id="artworkPreview">${g?.artwork ? `<img src="${g.artwork}" alt="${escapeHTML(g.name)} artwork">` : '<div class="artwork-placeholder">No artwork thumbnail selected yet</div>'}</div><label class="field"><span>Group artwork thumbnail</span><input name="artwork" type="file" accept="image/*"></label><p class="field-note">Optional. Upload cover art or a visual for this group. It will be used on group cards and the group page, and saved locally on this device.</p>${g?.artwork ? '<label class="checkbox-line"><input type="checkbox" name="removeArtwork"> Remove current artwork</label>' : ''}</div><div class="form-foot">${g ? `<button class="btn danger" type="button" data-delete-group="${escapeHTML(g.id)}">Delete group</button>` : '<span></span>'}<button class="btn primary" type="submit">Save group</button></div></form>`);
  }

  function settings() {
    modalFrame('Library & backups', `<div class="setting-card"><h3>Your data stays on your device</h3><p>Changes are stored in this browser. They do not automatically sync between devices, and clearing browser data can erase them. Export a backup regularly. JSON backups include prompts and group artwork. Audio uploads and album collections are stored separately on this device. Keep the original audio files.</p><button type="button" class="btn primary" data-action="export">↓ Export JSON backup</button><button type="button" class="btn" data-action="import">↑ Import backup</button></div><div class="setting-card"><h3>Phone, desktop, and Chromebook</h3><p>This layout is designed to work across mobile and larger screens. On Android Chrome, use <strong>Add to Home screen</strong> or <strong>Install app</strong> after hosting.</p><button type="button" class="btn" data-action="install-help">Installation tips</button></div><div class="setting-card"><h3>Published style prompts</h3><p>Approved prompt changes automatically refresh from the Green Bat GitHub catalog on startup, when the app resumes, and every 90 seconds while open. Your personal edits, favorites, and device artwork remain local and are not uploaded.</p><button type="button" class="btn" data-action="refresh-prompts">Check for prompt updates</button></div><div class="setting-card"><h3>Starting library</h3><p>Built-in prompts are editable starter presets based on your established group sound directions. They are not guaranteed to reproduce earlier chat prompts word-for-word.</p><button type="button" class="btn danger" data-action="restore-starter">Restore starter library</button></div>`);
  }

  function exportBackup() {
    const payload = {...normalizeLibrary(data), exportedAt:new Date().toISOString(), app:'Green Bat Music Vault'};
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `green-bat-prompts-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Backup file saved');
  }

  function validateImport(obj) {
    if (!obj || !Array.isArray(obj.groups) || obj.groups.length > 200) throw Error('Invalid backup format');
    const normalized = normalizeLibrary(obj);
    const ids = new Set();
    for (const g of normalized.groups) {
      if (ids.has(g.id)) throw Error('Duplicate group id detected');
      ids.add(g.id);
      for (const p of g.prompts) if (!p.title || !p.text || p.text.length > 1000) throw Error('Invalid prompt data');
    }
    return normalized;
  }

  function processArtworkFile(file, {maxSide = 900, maxLength = Infinity} = {}) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve('');
      const reader = new FileReader();
      reader.onerror = () => reject(Error('Could not read the image file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(Error('Could not process the image file'));
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let quality = 0.86;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          while (dataUrl.length > maxLength && quality > 0.36) {
            quality -= 0.1;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          if (dataUrl.length > maxLength) reject(Error('Could not fit the image. Choose a smaller file.'));
          else resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const music = window.GreenBatMusicLibrary.attach({
    esc: escapeHTML, uid, getGroup: findGroup, cover: groupCover,
    showModal: modalFrame, closeModal, toast, processArtwork: processArtworkFile
  });

  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-action],[data-go],[data-group],[data-copy],[data-favorite],[data-expand],[data-edit-prompt],[data-edit-group],[data-delete-prompt],[data-delete-group],[data-category]');
    if (!t) return;
    if (t.dataset.copy) { copyPrompt(t.dataset.copy); return; }
    if (t.dataset.favorite) { toggleFavorite(t.dataset.favorite); return; }
    if (t.dataset.expand) {
      const id = t.dataset.expand;
      expanded.has(id) ? expanded.delete(id) : expanded.add(id);
      render();
      Array.from(main.querySelectorAll('[data-expand]')).find(button => button.dataset.expand === id)?.focus({preventScroll:true});
      return;
    }
    if (t.dataset.category) { category = t.dataset.category; render(); return; }
    if (t.dataset.group) { navigate('group', t.dataset.group); return; }
    if (t.dataset.go) { if (!modal.hidden) closeModal(); navigate(t.dataset.go); return; }
    if (t.dataset.editPrompt) { promptForm(t.dataset.editPrompt); return; }
    if (t.dataset.editGroup) { groupForm(t.dataset.editGroup); return; }
    if (t.dataset.deletePrompt) {
      const found = findPrompt(t.dataset.deletePrompt);
      if (found && confirm(`Delete “${found.prompt.title}”?`)) {
        found.group.prompts = found.group.prompts.filter(p => p.id !== found.prompt.id);
        persist(); closeModal(); render(); toast('Prompt deleted');
      }
      return;
    }
    if (t.dataset.deleteGroup) {
      const g = findGroup(t.dataset.deleteGroup);
      if (g && confirm(`Delete “${g.name}”, its ${g.prompts.length} prompts, and its local songs and albums?`)) {
        t.disabled = true;
        try { await music.deleteGroup(g.id); }
        catch (error) { t.disabled = false; toast(error.message || 'Could not delete group'); return; }
        data.groups = data.groups.filter(x => x.id !== g.id);
        persist(); closeModal(); navigate('home'); toast('Group deleted');
      }
      return;
    }
    switch (t.dataset.action) {
      case 'open-vault-menu':
        modalFrame('Underground Record Vault', '<div class="vault-menu-options"><button type="button" class="btn" data-go="home">⌂ &nbsp; Home / Records</button><button type="button" class="btn" data-action="show-groups">▦ &nbsp; Music Groups</button><button type="button" class="btn" data-go="favorites">☆ &nbsp; Favorites</button><button type="button" class="btn" data-action="add-prompt">＋ &nbsp; Add Prompt</button><button type="button" class="btn" data-action="add-group">▣ &nbsp; Add Music Group</button><button type="button" class="btn" data-action="open-settings">⚙ &nbsp; Library & Backups</button></div>');
        break;
      case 'focus-vault-search':
        if(page==='group'&&!groupSearchOpen){groupSearchOpen=true;render();}
        if(page==='home'&&!homeSearchOpen){homeSearchOpen=true;render();}
        document.getElementById('searchInput')?.focus();
        break;
      case 'show-groups':
        if(!modal.hidden)closeModal();
        if(page!=='home')navigate('home');
        document.getElementById('musicGroupsHeading')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',block:'start'});
        break;
      case 'group-music':
      case 'group-prompts':
        groupSection = t.dataset.action === 'group-music' ? 'music' : 'prompts';
        render();
        main.querySelector(`[data-action="${t.dataset.action}"]`)?.focus();
        break;
      case 'toggle-group-search':
        groupSearchOpen=!groupSearchOpen;
        render();
        if(groupSearchOpen)document.getElementById('searchInput')?.focus();
        break;
      case 'close-modal': closeModal(); break;
      case 'add-prompt': promptForm(); break;
      case 'write-lyrics':
        music.openNewLyricsDraft(data.groups, t);
        break;
      case 'add-group': groupForm(); break;
      case 'open-settings': settings(); break;
      case 'export': exportBackup(); break;
      case 'import': importInput.click(); break;
      case 'install-help': toast('Chrome menu · Add to Home screen or Install app'); break;
      case 'refresh-prompts': {
        if (!promptCloud) { toast('Prompt sync is unavailable in this build'); break; }
        await promptCloud.sync();
        const result = promptCloud.status();
        toast(result.error ? 'Prompt update check failed: ' + result.error : 'Published prompts are up to date');
        break;
      }
      case 'restore-loose-change': {
        if (page !== 'group' || activeGroup !== 'loose-change') break;
        const repaired = window.GreenBatPromptSync?.restoreLooseChangePresets(data, seed);
        if (!repaired?.count) break;
        const updated = normalizeLibrary(repaired.library);
        try { localStorage.setItem(STORE, JSON.stringify(updated)); }
        catch (_) { toast('Could not save the presets. Your library was not changed.'); break; }
        data = updated;
        query = '';
        category = 'All';
        expanded.clear();
        render();
        main.querySelector('[data-action="group-prompts"]')?.focus({preventScroll:true});
        toast('Restored ' + repaired.count + ' Loose Change ' + (repaired.count === 1 ? 'preset' : 'presets'));
        break;
      }
      case 'restore-starter':
        if (confirm('Replace groups and prompts with starter presets? Songs and albums stay on this device and are visible under matching groups.')) {
          data = normalizeLibrary(seed); persist(); closeModal(); navigate('home'); toast('Starter library restored');
        }
        break;
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'searchInput') {
      const i = e.target.selectionStart;
      query = e.target.value;
      render();
      const field = document.getElementById('searchInput');
      if (field) { field.focus(); try { field.setSelectionRange(i, i); } catch (err) {} }
    }
    if (e.target.name === 'text' && e.target.closest('#promptForm')) {
      const count = document.getElementById('editorCount');
      if (count) count.textContent = e.target.value.length;
    }
  });

  document.addEventListener('change', async e => {
    if (e.target.name === 'artwork' && e.target.closest('#groupForm')) {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const preview = document.getElementById('artworkPreview');
        const src = await processArtworkFile(file);
        if (preview) preview.innerHTML = `<img src="${src}" alt="Artwork preview">`;
      } catch (err) {
        alert(`Could not process artwork: ${err.message}`);
      }
    }
  });

  document.addEventListener('submit', async e => {
    if (e.target.id === 'promptForm') {
      e.preventDefault();
      const f = new FormData(e.target), id = String(f.get('promptId')), target = findGroup(String(f.get('groupId')));
      if (!target) { toast('Select a valid group'); return; }
      const title = String(f.get('title')).trim(), cat = String(f.get('category')).trim(), txt = String(f.get('text')).trim();
      if (!title || !txt || txt.length > 1000) { toast('Enter a title and a prompt under 1,000 characters'); return; }
      if (id) {
        const existing = findPrompt(id); if (!existing) return;
        if (existing.group.id !== target.id) existing.group.prompts = existing.group.prompts.filter(p => p.id !== id);
        Object.assign(existing.prompt, {title, category:cat || 'Core', text:txt, origin:'user'});
        if (existing.group.id !== target.id) target.prompts.push(existing.prompt);
      } else {
        target.prompts.unshift({id:uid(), title, category:cat || 'Core', text:txt, favorite:false, origin:'user'});
      }
      persist(); closeModal();
      if (page !== 'group') navigate('group', target.id, 'prompts');
      else { activeGroup = target.id; groupSection = 'prompts'; category = 'All'; query = ''; render(); }
      toast('Style prompt saved');
      return;
    }

    if (e.target.id === 'groupForm') {
      e.preventDefault();
      const f = new FormData(e.target), id = String(f.get('groupId'));
      const name = String(f.get('name')).trim();
      if (!name) return;
      const existing = id ? findGroup(id) : null;
      let artwork = existing?.artwork || '';
      const removeArtwork = !!e.target.querySelector('input[name="removeArtwork"]')?.checked;
      const artFile = e.target.querySelector('input[name="artwork"]')?.files?.[0];
      if (removeArtwork) artwork = '';
      if (artFile) {
        try { artwork = await processArtworkFile(artFile); }
        catch (err) { alert(`Could not save artwork: ${err.message}`); return; }
      }
      const values = {
        name,
        genre: String(f.get('genre')).trim(),
        description: String(f.get('description')).trim(),
        color: color(String(f.get('color'))),
        artwork,
        monogram: String((existing?.monogram || name[0] || 'G')).slice(0,2).toUpperCase()
      };
      if (existing) Object.assign(existing, values);
      else data.groups.push({id:uid(), ...values, prompts:[]});
      persist(); closeModal(); render(); music.updatePlayerInfo(); toast('Music group saved');
    }
  });

  importInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const obj = validateImport(JSON.parse(await file.text()));
      if (!confirm('Import will replace groups and prompts. Songs and albums stay on this device and are visible under matching groups. Continue?')) return;
      data = obj; persist(); closeModal(); navigate('home'); toast('Library imported');
    } catch (err) {
      alert(`Could not import backup: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.brand')) { e.preventDefault(); navigate('home'); }
  });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; document.getElementById('installButton').hidden = false; });
  document.getElementById('installButton').addEventListener('click', async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = undefined; document.getElementById('installButton').hidden = true; });
  window.addEventListener('appinstalled', () => { toast('Music Vault installed'); document.getElementById('installButton').hidden = true; });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));

  render();
  promptCloud?.start();
})();
