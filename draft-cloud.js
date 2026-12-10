// Three-way merge of owner-only writing drafts. Never use the listening catalog.
export const DRAFT_SYNC_STATE = 'greenbat-private-draft-sync-v1';
export const MAX_DRAFT_SYNC_BYTES = 1_200_000;
const normalize = row => ({
  groupId:row.groupId, source:'original', id:row.id, title:row.title, lyrics:row.lyrics,
  promptIdeas:[...(row.promptIdeas || [])]
});
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const bounded = (v, size) => typeof v === 'string' && v.length <= size;
export const cloudDraftKey = row => JSON.stringify([row.groupId, 'original', row.id]);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function validateCloudDrafts(rows) {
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

export function mergeDrafts(base, local, remote, uid = () => crypto.randomUUID()) {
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

export async function syncDrafts({cloud, store, canApply = () => true, uid}) {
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
