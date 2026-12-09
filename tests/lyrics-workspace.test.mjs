import assert from 'node:assert/strict';
import test from 'node:test';
import {createDraftStore, draftKey, MAX_DRAFT_LENGTH, MAX_PROMPT_IDEAS, MAX_IDEA_LENGTH} from '../lyrics-workspace.js';

function storageFixture() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  };
}

test('the writing queue only lists unpublished drafts; older uploaded-track drafts are preserved', () => {
  const storage = storageFixture();
  const before = createDraftStore(storage);
  for (const source of ['cloud','device','original']) {
    before.save({groupId:'loose-change',source,id:'same-track',title:'Same title',lyrics:source,revision:0});
  }
  before.save({groupId:'another-band',source:'original',id:'same-track',title:'Separate group',lyrics:'Another song',revision:0});
  const after = createDraftStore(storage);
  assert.deepEqual(after.list('loose-change').map(row => row.lyrics), ['original']);
  assert.deepEqual(after.list('another-band').map(row => row.lyrics), ['Another song']);
  for (const source of ['cloud','device']) {
    assert.equal(after.load({groupId:'loose-change',source,id:'same-track'}).lyrics, source);
  }
  assert.equal(storage.length,4);
  assert.notEqual(draftKey({groupId:'a:b', source:'original', id:'c'}), draftKey({groupId:'a',source:'original',id:'b:c'}));
});

test('drafts restore from storage, keep exact line breaks and list latest first', () => {
  let now = 100;
  const storage = storageFixture();
  const store = createDraftStore(storage,{now:()=>now++});
  const a = {groupId:'loose-change',source:'original',id:'a', title:'  An untitled groove  ',lyrics:'  line one\n\nline two  ',revision:0};
  const b = {groupId:'loose-change',source:'original',id:'b', title:'New chorus',lyrics:'Chorus',revision:0};
  const saved = store.save(a);
  store.save(b);
  const reloaded = createDraftStore(storage);
  const rows = reloaded.list('loose-change');
  assert.equal(rows[0].title,'New chorus');
  assert.equal(rows[1].title,'An untitled groove');
  assert.equal(rows[1].lyrics, a.lyrics);
  assert.equal(reloaded.remove({...saved,revision:0}),false);
  assert.equal(reloaded.remove(saved),true);
  assert.equal(reloaded.load(a),null);
  assert.equal(reloaded.list('loose-change').length,1);
});

test('stale edits or failed writes are not reported as saved', () => {
  const storage = storageFixture(), tabA = createDraftStore(storage), tabB = createDraftStore(storage);
  const fresh = {groupId:'loose-change',source:'original',id:'one',title:'One',lyrics:'Start',revision:0};
  const latest = tabA.save({...fresh,lyrics:'Previous draft'});
  assert.throws(()=>tabB.save({...fresh,lyrics:'Stale draft'}), {name:'DraftConflict'});
  assert.equal(tabB.load(fresh).lyrics,'Previous draft');
  storage.setItem = () => { throw Error('Device has no storage left'); };
  assert.throws(()=>tabA.save({...latest,lyrics:'New unsaved text'}),/Device has no storage left/);
  assert.equal(tabA.load(fresh).lyrics,'Previous draft');
});

test('malformed data is left alone and the rest of the drafts remain selectable', () => {
  const storage = storageFixture(), store = createDraftStore(storage);
  const broken = {groupId:'loose-change',source:'original',id:'broken'};
  const key = 'greenbat-lyrics-studio-v1:' + draftKey(broken);
  storage.setItem(key,'{unreadable');
  assert.throws(()=>store.save({...broken,title:'Replace',lyrics:'Would remove data'}));
  assert.equal(storage.getItem(key),'{unreadable');
  store.save({groupId:'loose-change',source:'original',id:'ok',title:'Still works',lyrics:'x'.repeat(MAX_DRAFT_LENGTH+1)});
  const rows = store.list('loose-change');
  assert.equal(rows.length,1);
  assert.equal(rows[0].lyrics.length,MAX_DRAFT_LENGTH);
});

test('prompt ideas belong to one draft, preserve text, and survive lyric edits and reload', () => {
  const storage = storageFixture(), store = createDraftStore(storage);
  const ref = {groupId:'loose-change', source:'original', id:'first'};
  const lyrics = 'Do not change the hook.\n';
  const first = store.save({...ref, title:'Different Screens', lyrics, revision:0});
  const second = store.save({...ref, id:'second', title:'Different Screens', lyrics:'Other draft', revision:0});
  const ideas = ['Warm Rhodes, muted guitar', '\nDub delay on harmony\n<voice>'];
  const saved = store.save({...first, promptIdeas:ideas});
  const reloaded = createDraftStore(storage);
  assert.deepEqual(reloaded.load(ref).promptIdeas, ideas);
  assert.equal(reloaded.load(ref).lyrics, lyrics);
  assert.deepEqual(reloaded.load(second).promptIdeas, []);
  const edited = reloaded.save({...saved, lyrics:'Hook revised'});
  assert.deepEqual(edited.promptIdeas, ideas);
  const removed = reloaded.save({...edited, promptIdeas:[ideas[1]]});
  assert.deepEqual(reloaded.load(removed).promptIdeas, [ideas[1]]);
  assert.equal(storage.length, 2);
});

test('old drafts without ideas open unchanged, with a bounded optional ideas field', () => {
  const storage = storageFixture(), store = createDraftStore(storage);
  const ref = {groupId:'loose-change', source:'original', id:'old-draft'};
  const prev = {...ref, title:'Keep this', lyrics:'Draft saved before the upgrade', revision:1, updated:1};
  const key = 'greenbat-lyrics-studio-v1:' + draftKey(ref);
  storage.setItem(key, JSON.stringify(prev));
  const loaded = store.load(ref);
  assert.deepEqual(loaded, {...prev, promptIdeas:[]});
  assert.equal(storage.getItem(key), JSON.stringify(prev));
  const saved = store.save({...loaded, promptIdeas:Array(MAX_PROMPT_IDEAS + 1).fill('x'.repeat(MAX_IDEA_LENGTH + 1))});
  assert.equal(saved.lyrics, prev.lyrics);
  assert.equal(saved.promptIdeas.length, MAX_PROMPT_IDEAS);
  assert.ok(saved.promptIdeas.every(idea => idea.length === MAX_IDEA_LENGTH));
});
