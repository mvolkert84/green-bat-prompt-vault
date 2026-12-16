import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const source = JSON.parse(fs.readFileSync(new URL('../starter-data.json', import.meta.url), 'utf8'));
const bundledScript = fs.readFileSync(new URL('../starter-data.js', import.meta.url), 'utf8');
const bundled = JSON.parse(bundledScript.replace(/^window\\.GREEN_BAT_STARTER\\s*=\\s*/, '').replace(/;\\s*$/, ''));
const vibeSource = fs.readFileSync(new URL('../prompt-vibe.js', import.meta.url), 'utf8');
const appSource = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

const approved = [
  ['Concrete Soul', 'Core', 92, '1plif69'],
  ['Midnight Empire', 'Core', 86, 'nutach'],
  ['Street Currency', 'Core', 104, '15f8rd7'],
  ['After the Smoke', 'Core', 96, '11u68do'],
  ['Electric District', 'EDM', 126, 'nhwi7q'],
  ['Voltage Theory', 'EDM', 148, '1kg2sld'],
  ['Astral Hustle', 'Trap', 140, '1cgvx9j'],
  ['Street Geometry', 'Trap', 112, '4j6m2r'],
  ['Crown Mentality', 'Anthem', 100, 'sfui4z'],
  ['Full Throttle', 'Hype', 118, '1socqo5'],
  ['Sunset Boulevard', 'Smooth Jam', 94, 'ncfrjc'],
  ['Pacific After Dark', 'Smooth Jam', 78, '3ptnk6']
];
const fingerprint = text => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
};

test('approved Pillars regular presets match all 12 user-supplied texts exactly', () => {
  assert.deepEqual(source, bundled);
  assert.equal(source.promptsRevision, 2026121501);
  const pillars = source.groups.find(group => group.id === 'pillars');
  assert.equal(pillars.genre, 'Street Hip-Hop · Psychedelic Rap · R&B');
  assert.equal(pillars.description, 'Classic 90s street hip-hop swagger fused with modern psychedelic production, articulate rap delivery, soulful R&B melodies and West Coast grooves.');
  const regular = pillars.prompts.filter(p => p.category !== 'Holiday');
  assert.equal(regular.length, 12);
  assert.equal(new Set(regular.map(p => p.id)).size, 12);
  for (let i = 0; i < approved.length; i++) {
    const [title, category, bpm, hash] = approved[i], prompt = regular[i];
    assert.equal(prompt.id, 'pillars-2026-11-' + (i + 1));
    assert.equal(prompt.title, title);
    assert.equal(prompt.category, category);
    assert.match(prompt.text, new RegExp('\\b' + bpm + ' BPM\\b'));
    assert.equal(fingerprint(prompt.text), hash, title + ' must match approved prompt text');
    assert.ok(prompt.text.length <= 1000, title);
    assert.doesNotMatch(prompt.text, /\\b(?:ludacris|travis scott|lil jon|crunk|concert|crowd|audience|applause|onstage|live[- ]band)\\b/i, title);
  }
  assert.deepEqual(regular.map(p => p.category),
    ['Core','Core','Core','Core','EDM','EDM','Trap','Trap','Anthem','Hype','Smooth Jam','Smooth Jam']);
});

test('Pillars display notes match the revised approved texts', () => {
  const pillars = source.groups.find(g => g.id === 'pillars');
  const entries = new Map();
  for (const line of vibeSource.split('\\n')) {
    if (!line.trimStart().startsWith('["pillars-2026-11-')) continue;
    const tokens = JSON.parse(line.trim().replace(/,$/, ''));
    entries.set(tokens[0], tokens);
  }
  for (const preset of pillars.prompts.filter(p => p.category !== 'Holiday')) {
    const notes = entries.get(preset.id);
    assert.ok(notes, 'Missing vibe metadata for ' + preset.title);
    assert.equal(notes[1], fingerprint(preset.text), 'Outdated vibe notes for ' + preset.title);
    assert.ok(notes[2] && notes[3] && notes[4]);
  }
});

test('new Pillars migration backs up device presets, retains holidays and personal additions', () => {
  assert.match(appSource, /function replacePillarsStreetRnb\\(library\\)/);
  assert.match(appSource, /greenbat-pillars-before-street-rnb-rebuild-2026-12/);
  assert.match(appSource, /const holiday = target\\.prompts\\.filter\\(prompt => prompt\\.category === 'Holiday'\\)/);
  assert.match(appSource, /const personal = target\\.prompts\\.filter/);
  assert.match(appSource, /localStorage\\.setItem\\(backupKey, JSON\\.stringify\\(target\\.prompts\\)\\)/);
  assert.ok(appSource.indexOf('      replacePillarsStreetRnb,') < appSource.indexOf('      replacePillarsPack,'));
  assert.equal(source.groups.reduce((sum, g) => sum + g.prompts.length, 0), 126);
  assert.equal(source.groups.find(g=>g.id==='loose-change').prompts.filter(p=>p.category==='Holiday').length, 6);
  assert.equal(source.groups.find(g=>g.id==='4th-movement').prompts.filter(p=>p.category==='Holiday').length, 6);
});
