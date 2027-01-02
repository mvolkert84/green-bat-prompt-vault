/* Published prompt catalog: shared, read-only GitHub source. No credentials are sent. */
(() => {
  'use strict';
  const SOURCE = 'https://raw.githubusercontent.com/mvolkert84/green-bat-prompt-vault/main/starter-data.json';
  const SNAPSHOT_KEY = 'greenbat-published-prompts-snapshot-v1';
  const FIELDS = ['title', 'category', 'text'];
  const LOOSE_CHANGE_RELEASE = new Set(['loose-change-19','loose-change-20','loose-change-21','loose-change-22']);
  const clone = value => JSON.parse(JSON.stringify(value));
  const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
  const revision = value => Number.isSafeInteger(value?.promptsRevision) && value.promptsRevision > 0 ?
    value.promptsRevision : 0;

  // Reject malformed remote data before any local writes.
  function validate(raw) {
    if (!raw || !Array.isArray(raw.groups) || raw.groups.length < 1 || raw.groups.length > 50) {
      throw Error('Invalid published prompt catalog');
    }
    const groups = new Set(), prompts = new Set();
    for (const group of raw.groups) {
      if (!isId(group?.id) || groups.has(group.id) ||
          typeof group.name !== 'string' || group.name.length > 60 ||
          !Array.isArray(group.prompts) || group.prompts.length > 500) {
        throw Error('Invalid published prompt group');
      }
      groups.add(group.id);
      for (const prompt of group.prompts) {
        if (!isId(prompt?.id) || prompts.has(prompt.id) ||
            typeof prompt.title !== 'string' || !prompt.title.trim() || prompt.title.length > 80 ||
            typeof prompt.category !== 'string' || prompt.category.length > 30 ||
            typeof prompt.text !== 'string' || !prompt.text.trim() || prompt.text.length > 1000) {
          throw Error('Invalid published style prompt');
        }
        prompts.add(prompt.id);
      }
    }
    return raw;
  }

  function addPrompt(group, prompt) {
    const addition = {...clone(prompt), favorite: false};
    const seasonalIndex = group.prompts.findIndex(p => p.category === 'Holiday');
    const index = addition.category === 'Holiday' || seasonalIndex < 0 ? group.prompts.length : seasonalIndex;
    group.prompts.splice(index, 0, addition);
    return addition;
  }

  // This release predates reliable installation checkpoints. On an older
  // library with a newer snapshot, missing can mean skipped or deleted.
  // Offer a scoped, explicit import rather than silently undoing deletions.
  function missingLooseChangePresets(library, catalog) {
    if (!library?.groups?.some(g => g.id === 'loose-change')) return [];
    const existingIds = new Set(library.groups.flatMap(g => g.prompts.map(p => p.id)));
    const official = catalog?.groups?.find(g => g.id === 'loose-change')?.prompts || [];
    return official.filter(p => LOOSE_CHANGE_RELEASE.has(p.id) && p.category !== 'Holiday' && !existingIds.has(p.id));
  }

  function restoreLooseChangePresets(library, catalog) {
    const missing = missingLooseChangePresets(library, catalog);
    if (!missing.length) return {library, count: 0};
    const repaired = clone(library);
    const group = repaired.groups.find(g => g.id === 'loose-change');
    for (const prompt of missing) addPrompt(group, prompt);
    return {library: repaired, count: missing.length};
  }

  function checkpointFreshLibrary(catalog) {
    // A new installation actually contains the bundled presets. Retain that
    // baseline immediately, even if the first network check is offline.
    try {
      if (!revision(catalog) || localStorage.getItem(SNAPSHOT_KEY) !== null) return;
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(validate(catalog)));
    } catch (_) { /* Offline use and denied storage must not block startup. */ }
  }

  function merge(local, previous, published, bundled) {
    const result = clone(local);
    const baseline = previous || bundled;
    const floor = Math.max(revision(previous), revision(bundled));
    if (revision(published) < floor) {
      return {library: result, changed: false, skipped: true, count: 0};
    }
    let count = 0;
    const priorGroups = new Map((baseline?.groups || []).map(g => [g.id, g]));
    const localGroups = new Map(result.groups.map(g => [g.id, g]));
    for (const remoteGroup of published.groups) {
      const priorGroup = priorGroups.get(remoteGroup.id);
      let group = localGroups.get(remoteGroup.id);
      if (!group) {
        // Only introduce genuinely new groups; do not resurrect a deleted group.
        if (priorGroup) continue;
        group = clone(remoteGroup);
        group.prompts = group.prompts.map(p => ({...p, favorite: false}));
        result.groups.push(group);
        localGroups.set(group.id, group);
        count++;
        continue;
      }
      for (const field of ['name', 'genre', 'description', 'color', 'monogram']) {
        if (priorGroup && group[field] === priorGroup[field] &&
            remoteGroup[field] !== undefined && group[field] !== remoteGroup[field]) {
          group[field] = remoteGroup[field];
          count++;
        }
      }
      // Device artwork stays device-owned; published changes never remove it.
      const oldPrompts = new Map((priorGroup?.prompts || []).map(p => [p.id, p]));
      const localPrompts = new Map(group.prompts.map(p => [p.id, p]));
      for (const publishedPrompt of remoteGroup.prompts) {
        const oldPrompt = oldPrompts.get(publishedPrompt.id);
        const current = localPrompts.get(publishedPrompt.id);
        if (!current) {
          // If the user deleted a previously published preset, respect that deletion.
          if (oldPrompt) continue;
          const addition = addPrompt(group, publishedPrompt);
          localPrompts.set(addition.id, addition);
          count++;
          continue;
        }
        if (!oldPrompt) continue; // Pre-existing personal preset with the same ID.
        // Three-way merge: update only untouched published fields; keep favorite and local edits.
        if (FIELDS.every(field => current[field] === oldPrompt[field])) {
          for (const field of FIELDS) {
            if (current[field] !== publishedPrompt[field]) {
              current[field] = publishedPrompt[field];
              count++;
            }
          }
        }
      }
    }
    return {library: result, changed: count > 0, skipped: false, count};
  }

  function create({getLibrary, applyLibrary, bundled, onStatus = () => {}}) {
    let inFlight = null;
    let started = false;
    let lastChecked = '';
    let lastError = '';
    async function sync() {
      if (inFlight) return inFlight;
      inFlight = (async () => {
        try {
          const response = await fetch(SOURCE + '?v=' + Date.now(), {
            mode: 'cors', cache: 'no-store', headers: {'Accept': 'application/json'}
          });
          if (!response.ok) throw Error('Published prompt catalog unavailable (' + response.status + ')');
          const published = validate(await response.json());
          let previous = null;
          try {
            const stored = localStorage.getItem(SNAPSHOT_KEY);
            if (stored) previous = validate(JSON.parse(stored));
          } catch (_) { /* A damaged snapshot must not block app startup. */ }
          const result = merge(getLibrary(), previous, published, bundled);
          if (result.skipped) {
            lastChecked = new Date().toISOString();
            lastError = 'Published catalog is older than this installation';
          } else {
            if (result.changed) applyLibrary(result.library);
            // Save the remote baseline after applying it, so subsequent edits can be detected.
            localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(published));
            lastChecked = new Date().toISOString();
            lastError = '';
          }
          onStatus({checkedAt: lastChecked, error: lastError, updated: result.changed, changes: result.count});
        } catch (error) {
          lastError = error?.message || 'Unable to check published prompts';
          onStatus({checkedAt: lastChecked, error: lastError, updated: false, changes: 0});
        }
      })().finally(() => { inFlight = null; });
      return inFlight;
    }
    function start() {
      if (started) return;
      started = true;
      sync();
      window.setInterval(() => { if (!document.hidden) sync(); }, 90000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
      window.addEventListener('online', () => sync());
      window.addEventListener('focus', () => sync());
    }
    return {start, sync, status: () => ({checkedAt: lastChecked, error: lastError})};
  }
  window.GreenBatPromptSync = {create, merge, validate, checkpointFreshLibrary, missingLooseChangePresets, restoreLooseChangePresets};
})();
