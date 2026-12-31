import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';

function loadSync({fetch: mockedFetch, storage} = {}) {
  const values = storage || new Map();
  const localStorage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value)
  };
  const context = {
    window: {setInterval() {}, addEventListener() {}},
    document: {hidden: false, addEventListener() {}},
    localStorage,
    fetch: mockedFetch || (async () => {throw Error('Offline');}),
    Date
  };
  vm.runInNewContext(fs.readFileSync(new URL('../prompt-sync.js', import.meta.url), 'utf8'), context);
  return {engine: context.window.GreenBatPromptSync, storage: values};
}
const prompt = (id, text, fields = {}) => ({
  id, title: id, category: 'Core', text, favorite: false, origin: 'approved', ...fields
});
const group = (id, prompts, description = 'Legacy') => ({
  id, name: id, description, genre: 'Funk-rock', color: '#ff3344', monogram: 'L', prompts
});
const catalog = (groups, revision = 20261208) => ({version: 1, promptsRevision: revision, groups});

test('cloud sync updates an untouched prompt, preserving its favorite and local artwork', () => {
  const {engine} = loadSync();
  const baseline = catalog([group('loose-change', [prompt('loose-change-1', 'Old')])], 1);
  const local = catalog([{
    ...group('loose-change', [prompt('loose-change-1', 'Old', {favorite: true})]),
    artwork: 'data:image/png;base64,aGVsbG8='
  }], 1);
  const published = catalog([group('loose-change', [prompt('loose-change-1', 'New', {title: 'Funk-Rock Core'})], 'Rock-forward')], 2);
  const result = engine.merge(local, baseline, published, baseline);
  assert.equal(result.changed, true);
  assert.equal(result.library.groups[0].prompts[0].text, 'New');
  assert.equal(result.library.groups[0].prompts[0].title, 'Funk-Rock Core');
  assert.equal(result.library.groups[0].prompts[0].favorite, true);
  assert.equal(result.library.groups[0].artwork, local.groups[0].artwork);
  assert.equal(result.library.groups[0].description, 'Rock-forward');
});

test('does not overwrite personal text or title edits', () => {
  const {engine} = loadSync();
  const old = catalog([group('loose-change', [prompt('p1', 'Original')])], 1);
  const mine = catalog([group('loose-change', [prompt('p1', 'My custom sound', {title: 'My custom title', favorite: true})])], 1);
  const next = catalog([group('loose-change', [prompt('p1', 'Published update', {title: 'New title'})])], 2);
  const result = engine.merge(mine, old, next, old);
  assert.equal(result.library.groups[0].prompts[0].text, 'My custom sound');
  assert.equal(result.library.groups[0].prompts[0].title, 'My custom title');
  assert.equal(result.library.groups[0].prompts[0].favorite, true);
});

test('adds new non-holiday styles ahead of the unchanged holiday block', () => {
  const {engine} = loadSync();
  const original = catalog([group('loose-change', [
    prompt('p1', 'Rock'), prompt('xmas', 'Holiday', {category: 'Holiday'})
  ])], 1);
  const remote = catalog([group('loose-change', [
    prompt('p1', 'Rock'), prompt('p2', 'More rock'), prompt('xmas', 'Holiday', {category: 'Holiday'})
  ])], 2);
  const result = engine.merge(original, original, remote, original);
  assert.deepEqual(Array.from(result.library.groups[0].prompts, p => p.id), ['p1', 'p2', 'xmas']);
  assert.equal(result.library.groups[0].prompts[2].category, 'Holiday');
});

test('respects deletions, existing local prompts and removed groups', () => {
  const {engine} = loadSync();
  const original = catalog([group('loose-change', [prompt('old', 'Original')]), group('deleted-band', [])], 1);
  const local = catalog([group('loose-change', [prompt('personal', 'Custom')])], 1);
  const next = catalog([
    group('loose-change', [prompt('old', 'Revised'), prompt('new', 'Added')]),
    group('deleted-band', []), group('brand-new-band', [prompt('extra', 'New band')])
  ], 2);
  const result = engine.merge(local, original, next, original);
  assert.deepEqual(Array.from(result.library.groups, g => g.id), ['loose-change', 'brand-new-band']);
  assert.deepEqual(Array.from(result.library.groups[0].prompts, p => p.id), ['personal', 'new']);
  assert.equal(result.library.groups[1].prompts[0].favorite, false);
});

test('refuses an older published revision than the installed seed', () => {
  const {engine} = loadSync();
  const latest = catalog([group('loose-change', [prompt('core', 'New')])], 20261208);
  const stale = catalog([group('loose-change', [prompt('core', 'Old')])], 0);
  const result = engine.merge(latest, null, stale, latest);
  assert.equal(result.skipped, true);
  assert.equal(result.library.groups[0].prompts[0].text, 'New');
});

test('rejects oversized or duplicate published prompts', () => {
  const {engine} = loadSync();
  const oversized = catalog([group('loose-change', [prompt('p1', 'x'.repeat(1001))])]);
  assert.throws(() => engine.validate(oversized));
  const duplicate = catalog([group('loose-change', [prompt('p1', 'A'), prompt('p1', 'B')])]);
  assert.throws(() => engine.validate(duplicate));
});

test('online refresh applies new prompts and stores baseline for later edits', async () => {
  const seed = catalog([group('loose-change', [prompt('core', 'Old')])], 1);
  const remote = catalog([group('loose-change', [prompt('core', 'New')])], 2);
  let current = structuredClone(seed), fetched = 0;
  const {engine, storage} = loadSync({
    fetch: async () => { fetched++; return {ok: true, json: async () => remote}; }
  });
  const client = engine.create({
    bundled: seed,
    getLibrary: () => current,
    applyLibrary: value => {current = value;}
  });
  await client.sync();
  assert.equal(fetched, 1);
  assert.equal(current.groups[0].prompts[0].text, 'New');
  assert.equal(JSON.parse(storage.get('greenbat-published-prompts-snapshot-v1')).promptsRevision, 2);
  assert.equal(client.status().error, '');
});

test('offline refresh leaves existing device library untouched', async () => {
  const original = catalog([group('loose-change', [prompt('core', 'Offline')])], 1);
  let current = structuredClone(original), applied = false;
  const {engine} = loadSync();
  await engine.create({
    bundled: original, getLibrary: () => current,
    applyLibrary: () => {applied = true;}
  }).sync();
  assert.equal(applied, false);
  assert.equal(current.groups[0].prompts[0].text, 'Offline');
});


test('Loose Change regular presets are studio-directed and Christmas variants remain separate', () => {
  const source = JSON.parse(fs.readFileSync(new URL('../starter-data.json', import.meta.url), 'utf8'));
  const group = source.groups.find(g => g.id === 'loose-change');
  assert.ok(group);
  const regular = group.prompts.filter(p => p.category !== 'Holiday');
  const christmas = group.prompts.filter(p => p.category === 'Holiday');
  assert.equal(regular.length, 16);
  assert.equal(christmas.length, 6);
  assert.ok(source.promptsRevision >= 2026121501);
  for (const preset of regular) {
    assert.match(preset.text, /studio/i, preset.title);
    assert.doesNotMatch(preset.text, /\\b(?:concert|crowd|audience|applause|stage|live[- ]band|live[- ]drums)\\b/i, preset.title);
    assert.ok(preset.text.length <= 1000, preset.title);
  }
});

test('recovers the four skipped Loose Change presets without touching edits, favorites or holidays', () => {
  const {engine} = loadSync();
  const official = JSON.parse(fs.readFileSync(new URL('../starter-data.json', import.meta.url), 'utf8'));
  const saved = structuredClone(official);
  const local = saved.groups.find(g => g.id === 'loose-change');
  const expectedIds = ['loose-change-19','loose-change-20','loose-change-21','loose-change-22'];
  local.prompts = local.prompts.filter(p => !expectedIds.includes(p.id));
  local.prompts[0].text = 'Personal edit';
  local.prompts[0].favorite = true;
  const holiday = structuredClone(local.prompts.filter(p => p.category === 'Holiday'));
  const before = structuredClone(saved);
  // Reproduce the user's state: the newer catalog already appears to be checked.
  assert.equal(engine.merge(saved, official, official, official).changed, false);
  const decoded = engine.restoreLooseChangePresets(saved, official);
  assert.equal(decoded.count, 4);
  assert.deepEqual(saved, before, 'preview never mutates the saved library');
  const result = JSON.parse(JSON.stringify(decoded.library));
  const repaired = result.groups.find(g => g.id === 'loose-change').prompts;
  const seasonal = repaired.findIndex(p => p.category === 'Holiday');
  assert.deepEqual(repaired.slice(seasonal - 4, seasonal).map(p => p.id), expectedIds);
  assert.deepEqual(repaired.slice(seasonal), holiday);
  assert.equal(repaired[0].text, 'Personal edit');
  assert.equal(repaired[0].favorite, true);
  assert.deepEqual(result.groups.filter(g => g.id !== 'loose-change'), saved.groups.filter(g => g.id !== 'loose-change'));
  assert.equal(engine.restoreLooseChangePresets(result, official).count, 0);
  assert.equal(engine.restoreLooseChangePresets({groups: []}, official).count, 0);
});

test('a fresh offline install checkpoints its real seed without advancing an existing snapshot', () => {
  const {engine, storage} = loadSync();
  const key = 'greenbat-published-prompts-snapshot-v1';
  const a = catalog([group('loose-change', [prompt('a', 'Original')])], 1);
  const b = catalog([group('loose-change', [prompt('a', 'Original'), prompt('b','New preset')])], 2);
  engine.checkpointFreshLibrary(a);
  engine.checkpointFreshLibrary(b);
  const installed = JSON.parse(storage.get(key));
  assert.equal(installed.promptsRevision, 1);
  assert.equal(engine.merge(a, installed, b, b).library.groups[0].prompts[1].id, 'b');
});

test('Vertigo upbeat release adds six styles once, preserving edits, favorites and deletions', () => {
  const {engine} = loadSync();
  const current = engine.validate(JSON.parse(fs.readFileSync(new URL('../starter-data.json', import.meta.url), 'utf8')));
  assert.ok(current.promptsRevision >= 2026123001);
  const vertigo = library => library.groups.find(g => g.id === 'vertigo').prompts;
  const previous = structuredClone(current);
  previous.promptsRevision = 2026121501;
  const additions = vertigo(previous).splice(10, 6);
  assert.deepEqual(additions.map(p => [p.title, p.text.match(/(\d+) BPM/)[1]]), [
    ['High Tide', '104'], ['Sun Chaser', '110'], ['Good Vibrations', '114'],
    ['Island Rush', '120'], ['Afterglow', '124'], ['Wave Runner', '130']
  ]);
  const personal = structuredClone(previous);
  vertigo(personal)[1].favorite = true;
  vertigo(personal)[2].text = 'My edit';
  vertigo(personal).splice(4, 1);
  const result = engine.merge(personal, previous, current, previous);
  assert.equal(result.count, 6);
  assert.deepEqual(JSON.parse(JSON.stringify(vertigo(result.library))), [...vertigo(personal), ...additions]);
  vertigo(result.library).pop();
  assert.equal(engine.merge(result.library, current, current, previous).count, 0);
});

test('offline Vertigo upgrade preserves existing choices across restarts', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /qa-loaded/);
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const seed = JSON.parse(fs.readFileSync(new URL('../starter-data.json', import.meta.url), 'utf8'));
  const {storage} = loadSync();
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
  };
  const migrate = vm.runInNewContext('(' + app.match(/function addVertigoUpbeatPack\(library\) \{[\s\S]*?\n  \}/)[0] + ')',
    {localStorage, seed, STORE: 'test', normalizePrompt: p => ({...p})});
  const group = structuredClone(seed.groups.find(g => g.id === 'vertigo'));
  group.prompts.length = 10;
  group.prompts[0].text = 'Personal text';
  const library = {groups: [group]};
  migrate(library);
  assert.equal(group.prompts.length, 16);
  assert.equal(group.prompts[0].text, 'Personal text');
  group.prompts.pop();
  migrate(library);
  assert.equal(group.prompts.length, 15);
  storage.clear();
  storage.set('greenbat-published-prompts-snapshot-v1', JSON.stringify(seed));
  migrate(library);
  assert.equal(group.prompts.length, 15);
});
