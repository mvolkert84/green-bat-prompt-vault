import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {describePrompt} from '../prompt-vibe.js';

const browser = vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(new URL('../starter-data.js', import.meta.url),'utf8'), browser);
const prompts = Array.from(browser.window.GREEN_BAT_STARTER.groups).flatMap(g => Array.from(g.prompts));
const byId = id => prompts.find(p => p.id === id);

test('every shipped style has its own compact sound snapshot and useful cues', () => {
  assert.ok(prompts.length >= 126);
  const snapshots = prompts.map(prompt => {
    const vibe = describePrompt(prompt);
    assert.ok(vibe.summary?.length > 20 && vibe.summary.length <= 62, prompt.title);
    assert.ok(vibe.tags.length >= 2 && vibe.tags.length <= 3, prompt.title);
    assert.equal(new Set(vibe.tags).size, vibe.tags.length, prompt.title);
    assert.ok(!prompt.text.includes(vibe.summary), 'Display must not just quote full prompt text');
    return vibe.summary;
  });
  assert.equal(new Set(snapshots).size, snapshots.length);
});

test('explicit studio tempo ranges are carried through, unspecified tempos are not guessed', () => {
  assert.equal(describePrompt(byId('loose-change-19')).summary,'Laid-back studio funk · Muted wah and sparse kick');
  assert.deepEqual(describePrompt(byId('loose-change-19')).tags, ['Laid-back','Muted wah','90–102 BPM']);
  assert.ok(!describePrompt(byId('loose-change-18')).tags.some(tag => tag.includes('BPM')));
  assert.ok(describePrompt({text:'Light brushed drums and Rhodes at around 100 BPM. Avoid guitars.'}).tags.includes('~100 BPM'));
});

test('an edited style never shows the old editorial notes even with the same ID', () => {
  const edited = {...byId('loose-change-19'),text:'Cinematic Hammond organ over a half-time pulse, without wah guitar. No 90–102 BPM tempo.'};
  const vibe = describePrompt(edited);
  assert.equal(vibe.summary,'Hammond organ over a half-time groove.');
  assert.deepEqual(vibe.tags,['Cinematic','Half-time','Hammond organ']);
});

test('custom prompts only present explicit, affirmative musical cues', () => {
  assert.deepEqual(describePrompt({text:'Avoid acoustic guitar and trap drums. Explore a new composition.'}),{summary:'',tags:[]});
  assert.deepEqual(describePrompt({text:'Mellow wah guitar with boom-bap. No saxophone, brass or 110 BPM.'}),
    {summary:'Wah guitar over a boom-bap pocket.',tags:['Laid-back','Boom-bap','Wah guitar']});
});

test('reading a style does not modify its text, ID, category, or favorite status', () => {
  const p = Object.freeze({...byId('loose-change-14'), favorite:true});
  const before = JSON.stringify(p);
  describePrompt(p);
  assert.equal(JSON.stringify(p), before);
});
