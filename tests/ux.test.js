// The user-experience round: voice help per device, readable colours, music that changes and makes room
// for speech, and comics that remember where they were left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deviceKind, VOICE_SETUP, readable, contrastWithWhite, normalizeSettings, normalizeProgress, COMBO_MILESTONES, comboText, isKeyToken, shownOnScreen } from '../js/logic.js';
import { makeBackup, readBackup, BACKUP_APP } from '../js/storage.js';
import { pictureExists } from '../js/art.js';
import { worldLessons } from '../js/curriculum.js';
import { makePhrase, songRound, progOf, musicLevel, MUSIC_STYLES, sfx } from '../js/sfx.js';
import { MOVES, FX, SKIES, SOUNDS, MOODS, sceneHtml, sceneClass, sceneSound, actProblems, speaks } from '../js/scene.js';

const content = JSON.parse(readFileSync(new URL('../content.json', import.meta.url), 'utf8'));

test('each kind of device gets its own steps for adding a Hindi voice', () => {
  const ua = {
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/124 Mobile',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124',
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1',
    chromeos: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/124',
  };
  for (const [kind, s] of Object.entries(ua)) assert.equal(deviceKind(s, 0), kind);
  // an iPad says it is a Mac, but has a touch screen
  assert.equal(deviceKind(ua.mac, 5), 'ios');
  assert.equal(deviceKind('Mozilla/5.0 (X11; Linux x86_64)', 0), 'other');
  for (const k of ['ios', 'android', 'windows', 'mac', 'chromeos', 'other']) assert.ok(VOICE_SETUP[k].device && VOICE_SETUP[k].steps.length > 20, k);
  assert.match(VOICE_SETUP.ios.steps, /Spoken Content/);
  assert.match(VOICE_SETUP.android.steps, /Install voice data/);
});

test('tag colours are darkened just enough for white text (WCAG AA)', () => {
  for (const t of Object.values(content.tags)) {
    const c = readable(t.color);
    assert.ok(contrastWithWhite(c) >= 4.5, `${t.en}: ${c}`);
    // colours that already pass are left alone
    if (contrastWithWhite(t.color) >= 4.5) assert.equal(c, t.color);
  }
});

test('the music: a world keeps its opening phrase, the answers change each time round', () => {
  const style = { root: 60, scale: [0, 2, 4, 7, 9], bpm: 96 };
  const a = songRound(style, 'jungle', 0);
  const b = songRound(style, 'jungle', 1);
  assert.equal(a.length, 128, '16 bars of eighth notes');
  assert.deepEqual(a.slice(0, 32), b.slice(0, 32), 'the same opening every time');
  assert.notDeepEqual(a.slice(64, 96), b.slice(64, 96), 'a new answering phrase');
  assert.notDeepEqual(songRound(style, 'farm', 0).slice(0, 32), a.slice(0, 32), 'each world has its own tune');
  // strong beats sit on the bar's chord, and each phrase comes home to the root
  const prog = progOf(style);
  for (const phrase of [a.slice(0, 32), a.slice(64, 96)]) {
    for (let i = 0; i < 30; i += 4) {
      if (phrase[i] == null) continue;
      const chord = [0, 4, 7].map((x) => (prog[Math.floor(i / 8)] + x) % 12);
      assert.ok(chord.includes((phrase[i] - 60) % 12), `beat ${i}`);
    }
    assert.equal((phrase[30] - 60) % 12, 0);
  }
  assert.equal(makePhrase(style, 5).length, 32);
});

test('every world has its own music style, and lessons sit quieter under speech', () => {
  const themes = new Set(content.worlds.map((w) => w.theme));
  for (const t of themes) assert.ok(MUSIC_STYLES.includes(t), `${t} has a music style`);
  assert.ok(musicLevel('lesson', false) < musicLevel('free', false));
  assert.ok(musicLevel('lesson', true) < musicLevel('free', true));
  assert.ok(musicLevel('lesson', true) < musicLevel('lesson', false) * 0.2, 'speech in a lesson: the music nearly stops');
});

test('comics remember where they were left, and the bigger-text choice is kept', () => {
  const p = normalizeProgress({ comicPos: { 'd-book': { panel: 12, solved: true }, bad: { panel: -3 }, worse: 'x', big: { panel: 500 } } }, content);
  assert.deepEqual(p.comicPos['d-book'], { panel: 12, solved: true });
  assert.equal(p.comicPos.bad, undefined);
  assert.equal(p.comicPos.worse, undefined);
  assert.equal(p.comicPos.big.panel, 99);
  assert.deepEqual(normalizeProgress(null, content).comicPos, {});
  assert.equal(normalizeSettings({ bigText: true }, content).bigText, true);
  assert.equal(normalizeSettings({ bigText: 'yes' }, content).bigText, false);
});

test('answers right first time in a row earn a cheer at 3, 5, 8 and 12', () => {
  assert.deepEqual(COMBO_MILESTONES, [3, 5, 8, 12]);
  assert.equal(comboText(3, 'en'), '3 in a row!');
  assert.match(comboText(5, 'hi'), /लगातार 5/);
  assert.match(comboText(8, 'both'), /8 in a row.*लगातार 8/);
});

// ---------- first stories for Kindergarten and Grade 1 ----------

const words = (t) => t.trim().split(/\s+/).length;
const KG_STORIES = ['hanuman-suraj', 'gilhari-setu', 'ram-diwali', 'makhan-chor', 'ganesh-chakkar', 'do-bakriyan', 'suraj-hawa', 'haathi-chinti'];
const G1_STORIES = ['ram-dhanush', 'sone-ka-hiran', 'hanuman-lanka', 'sanjeevani', 'govardhan', 'lomdi-kauwa', 'billi-bandar', 'namak-gadha', 'haathi-darzi'];
const story = (id) => content.stories.find((s) => s.id === id);

test('Kindergarten and Grade 1 have easy stories from the Ramayana, Krishna, Ganesh and folk tales', () => {
  for (const [level, ids, maxWords] of [['kg', KG_STORIES, 9], ['grade1', G1_STORIES, 11]]) {
    for (const id of ids) {
      const s = story(id);
      assert.ok(s, id);
      assert.equal(s.level, level, id);
      assert.notEqual(s.kind, 'poem', id);
      // short enough for the grade: a few pages, a line or two on each
      assert.ok(s.pages.length >= 5 && s.pages.length <= 7, `${id}: ${s.pages.length} pages`);
      for (const p of s.pages) {
        assert.ok(words(p.hi) <= maxWords, `${id}: "${p.hi}" is too long for ${level}`);
        assert.ok(p.en, id);
        assert.ok(pictureExists(content.words[p.word]?.picture), `${id}: ${p.word} can be drawn`);
      }
      // two picture questions (no reading needed to answer) and a gentle lesson
      assert.equal(s.questions.length, 2, id);
      for (const q of s.questions) {
        assert.ok(!q.text, `${id}: picture answers only`);
        assert.equal(new Set(q.options).size, 3, `${id}: three different options`);
        assert.ok(q.options.includes(q.answer), id);
      }
      assert.ok(s.moral?.hi && s.moral.en, `${id} ends with a lesson`);
    }
  }
  // Kindergarten had only rhymes before
  assert.ok(content.stories.filter((s) => s.level === 'kg' && s.kind !== 'poem' && s.lang !== 'en').length >= 8);
});

test('the story characters are picture words that can be drawn', () => {
  for (const id of ['ram', 'sita', 'lakshman', 'hanuman', 'ravan', 'krishna', 'ganesh', 'golden-deer', 'donkey', 'tailor', 'bow', 'butter', 'mountain', 'sea', 'ring']) {
    const w = content.words[id];
    assert.ok(w?.hi && w.en, id);
    assert.ok(pictureExists(w.picture), `${id} has a drawing`);
  }
});

test('each new story has its own lesson: Vehicle Town for Kindergarten, the Jolly Jungle for Grade 1', () => {
  for (const [worldId, ids] of [['town', KG_STORIES], ['jungle', G1_STORIES]]) {
    const w = content.worlds.find((x) => x.id === worldId);
    const linked = worldLessons(w).filter((l) => l.game === 'story').map((l) => l.config.story);
    for (const id of ids) assert.ok(linked.includes(id), `${worldId} opens ${id}`);
  }
});

// ---------- stories that move: a little scene on every Toddler and Kindergarten page ----------

test('every page from Toddler to Grade 2 moves with the story, and no two pages in a row look the same', () => {
  // Toddler to Grade 2: every story page is a scene
  const young = content.stories.filter((s) => ['toddler', 'kg', 'grade1', 'grade2'].includes(s.level));
  assert.ok(young.length >= 65);
  const has = (id) => id in content.words;
  for (const s of young) {
    for (const [i, p] of s.pages.entries()) {
      assert.ok(p.act, `${s.id} page ${i + 1} has a scene`);
      assert.deepEqual(actProblems(p.act, has), [], `${s.id} page ${i + 1}`);
      if (i) assert.notDeepEqual(p.act, s.pages[i - 1].act, `${s.id} page ${i + 1} changes the scene`);
    }
    // a story is not one move over and over
    assert.ok(new Set(s.pages.map((p) => p.act.move)).size >= Math.min(3, s.pages.length), `${s.id} uses different moves`);
  }
});

test('the scene builder: backdrop, picture, partner and effects; every move, effect and sky has its CSS', () => {
  const art = (id) => `<svg data-id="${id}"></svg>`;
  const html = sceneHtml({ move: 'approach', with: 'hen', fx: ['hearts', 'stars'], sky: 'night' }, 'chick', art);
  assert.match(html, /class="actor partner"><div class="body"><svg data-id="hen">/);
  assert.match(html, /class="actor main"><div class="body"><svg data-id="chick">/);
  assert.equal((html.match(/<i /g) || []).length, FX.hearts.n + FX.stars.n);
  assert.ok(html.indexOf('fx-stars') < html.indexOf('actor main'), 'stars sit behind the picture');
  assert.ok(html.indexOf('fx-hearts') > html.indexOf('actor main'), 'hearts float in front');
  assert.equal(sceneClass({ move: 'float', fx: 'splash', sky: 'rain' }), 'scene sky-rain mv-float has-splash');
  // a mood: the page's own, else the one its move suggests
  assert.equal(sceneClass({ move: 'jump', fx: 'splash', sky: 'rain' }), 'scene sky-rain mv-jump mood-happy has-splash');
  assert.equal(sceneClass({ move: 'jump', mood: 'scared' }), 'scene sky-day mv-jump mood-scared');
  assert.equal(sceneClass({}), 'scene sky-day mv-enter');
  // the sound: its own, else the move's, else the effect's
  assert.equal(sceneSound({ move: 'jump', sound: 'sneeze' }), 'sneeze');
  assert.equal(sceneSound({ move: 'fall' }), 'thud');
  assert.equal(sceneSound({ move: 'float', fx: ['stars', 'rain'] }), 'rain');
  assert.equal(sceneSound({ move: 'sleep' }), null);
  for (const s of SOUNDS) assert.equal(typeof sfx[s], 'function', `sfx.${s}`);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  for (const m of Object.keys(MOVES)) if (m !== 'enter') assert.ok(css.includes(`.mv-${m} `), `CSS for move ${m}`);
  for (const f of Object.keys(FX)) assert.ok(css.includes(`.fx-${f} `), `CSS for fx ${f}`);
  for (const k of SKIES) assert.ok(css.includes(`.sky-${k}`), `CSS for sky ${k}`);
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.scene \*/, 'scenes stand still for reduced motion');
});

test('story characters blink, talk and show how they feel', () => {
  const people = readFileSync(new URL('../js/art-people.js', import.meta.url), 'utf8');
  const kit = readFileSync(new URL('../js/art-kit.js', import.meta.url), 'utf8');
  assert.match(kit, /class="eye"/, 'every eye can blink');
  assert.match(people, /class="mouth"/);
  assert.match(people, /class="m-open" opacity="0"/, 'the open mouth is hidden outside a scene');
  assert.match(people, /class="arm arm-/);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  for (const m of MOODS) assert.ok(css.includes(`.scene.mood-${m} `), `CSS for mood ${m}`);
  assert.match(css, /\.scene\.play \.eye \{\s*animation: blink/);
  // who is speaking: speech marks or a speaking word, in either language
  assert.ok(speaks({ hi: 'माँ ने कहा, आओ!', en: 'Mother said, come!' }));
  assert.ok(speaks({ hi: 'बिल्ली बोली, म्याऊँ', en: '' }));
  assert.ok(speaks({ hi: '', en: '"Hello!" says the cat.', act: {} }));
  assert.ok(speaks({ hi: 'हम्म', en: 'Hmm', act: { move: 'talk' } }));
  assert.ok(!speaks({ hi: 'बारिश आई।', en: 'The rain comes.' }));
  assert.ok(!speaks({ hi: 'गाय आई।', en: 'The cow’s calf comes.' }));
  // pages get moods from what happens on them
  const moods = content.stories.flatMap((s) => s.pages.map((p) => p.act?.mood)).filter(Boolean);
  for (const m of MOODS) assert.ok(moods.includes(m), `some page is ${m}`);
});

test('a scene that names a missing move, effect, sky or partner is caught', () => {
  const has = (id) => id === 'hen';
  assert.deepEqual(actProblems({ move: 'jump' }, has), []);
  assert.equal(actProblems({ move: 'moonwalk' }, has).length, 1);
  assert.equal(actProblems({ fx: 'fireworks' }, has).length, 1);
  assert.equal(actProblems({ fx: ['rain', 'rain'] }, has).length, 1);
  assert.equal(actProblems({ fx: ['rain', 'splash', 'stars'] }, has).length, 1);
  assert.equal(actProblems({ sky: 'mars' }, has).length, 1);
  assert.equal(actProblems({ move: 'bump' }, has).length, 1, 'bump needs a partner');
  assert.equal(actProblems({ with: 'dragon' }, has).length, 1);
  assert.equal(actProblems({ sound: 'kaboom' }, has).length, 1);
  assert.equal(actProblems({ colour: 'red' }, has).length, 1);
  assert.deepEqual(actProblems({ mood: 'sad' }, has), []);
  assert.equal(actProblems({ mood: 'grumpy' }, has).length, 1);
  assert.equal(actProblems('jump', has).length, 1);
});

test('Toddlers have tiny moving stories on the farm: a few words a page, picture questions', () => {
  const tiny = content.stories.filter((s) => s.level === 'toddler');
  assert.ok(tiny.length >= 6);
  const farm = content.worlds.find((w) => w.id === 'farm');
  const linked = worldLessons(farm).filter((l) => l.game === 'story').map((l) => l.config.story);
  for (const s of tiny) {
    assert.ok(linked.includes(s.id), `the farm opens ${s.id}`);
    assert.ok(s.pages.length >= 3 && s.pages.length <= 4, s.id);
    for (const p of s.pages) {
      assert.ok(words(p.hi) <= 5, `${s.id}: "${p.hi}" is short enough for a toddler`);
      assert.ok(pictureExists(content.words[p.word]?.picture), `${s.id}: ${p.word}`);
    }
    assert.equal(s.questions.length, 2);
    for (const q of s.questions) assert.ok(!q.text && q.options.includes(q.answer) && q.options.every((o) => pictureExists(content.words[o]?.picture)), s.id);
  }
});

test('the word that names the picture is found in the line, in Hindi and English', () => {
  const w = (id) => content.words[id];
  assert.ok(isKeyToken('चूहे', w('mouse'), 'hi'));
  assert.ok(isKeyToken('चूहों', w('mouse'), 'hi'));
  assert.ok(isKeyToken('बकरियाँ', w('goat'), 'hi'));
  assert.ok(isKeyToken('शेर', w('lion'), 'hi'));
  assert.ok(!isKeyToken('जंगल', w('lion'), 'hi'));
  assert.ok(isKeyToken('lion', w('lion'), 'en'));
  assert.ok(isKeyToken('stars,', w('star'), 'en'));
  assert.ok(!isKeyToken('start', w('star'), 'en'));
  assert.ok(!isKeyToken('catch', w('cat'), 'en'));
  // most Grade 1 and 2 pages mark their key word, so the child can link it to the picture
  const pages = content.stories.filter((s) => ['grade1', 'grade2'].includes(s.level) && s.lang !== 'en').flatMap((s) => s.pages);
  const marked = pages.filter((p) => p.hi.split(/\s+/).some((t) => isKeyToken(t, content.words[p.word], 'hi')));
  assert.ok(marked.length / pages.length > 0.6, `${marked.length} of ${pages.length}`);
});

test('a backup holds settings, progress and children, and restores only those', () => {
  const store = {
    'vt.settings': { level: 'grade2' },
    'vt.progress': { stars: { a: 3 } },
    'vt.progress:p2': { stars: { b: 1 } },
    'vt.profiles': { list: [], current: 'p1' },
    'vt.special': { photo: 'data:image/jpeg;base64,AAAA' },
    other: { x: 1 },
  };
  const b = makeBackup((k) => store[k], Object.keys(store), new Date('2026-01-02T03:04:05Z'));
  assert.equal(b.app, BACKUP_APP);
  assert.equal(b.savedAt, '2026-01-02T03:04:05.000Z');
  assert.deepEqual(Object.keys(b.data).sort(), ['vt.profiles', 'vt.progress', 'vt.progress:p2', 'vt.settings']);
  const r = readBackup(JSON.parse(JSON.stringify(b)));
  assert.equal(r.entries.length, 4);
  // someone else's file, a newer format, sneaky keys, or nothing to restore
  assert.ok(readBackup({ app: 'other', version: 1, data: {} }).error);
  assert.ok(readBackup({ app: BACKUP_APP, version: 2, data: {} }).error);
  assert.ok(readBackup(null).error);
  assert.ok(readBackup({ app: BACKUP_APP, version: 1, data: { 'vt.settings': {} } }).error);
  const sneaky = readBackup({ app: BACKUP_APP, version: 1, data: { 'vt.progress': {}, 'vt.special': { photo: 'x' }, evil: {}, 'vt.progress:p9x': {} } });
  assert.deepEqual(sneaky.entries.map(([k]) => k), ['vt.progress']);
});

// ---------- story voices: recorded narration ----------
import { storyVoiceLines, clipKeysFor } from '../js/logic.js';
import { packFiles, voiceUrl, bundlesFor } from '../js/voicepack.js';
import { readClipsFile, VOICES_FILE_KIND } from '../js/storage.js';

test('every story line has a voice: titles, pages, questions and morals, in each of the story’s languages', () => {
  const lines = storyVoiceLines(content);
  const keys = new Set(lines.map((l) => l.key));
  assert.equal(keys.size, lines.length, 'no two lines share a recording');
  const lion = lines.filter((l) => l.story === 'lion-mouse');
  const s = content.stories.find((x) => x.id === 'lion-mouse');
  assert.equal(lion.length, 2 * (1 + s.pages.length + s.questions.length + 1));
  assert.ok(keys.has('story-lion-mouse-title_hi') && keys.has('story-lion-mouse-3_en') && keys.has('story-lion-mouse-q1_hi') && keys.has('story-lion-mouse-moral_hi'));
  // English rhymes only in English
  assert.ok(lines.filter((l) => l.story === 'twinkle').every((l) => l.lang === 'en'));
  for (const l of lines) assert.ok(l.text.trim(), l.key);
  // a family can record every one of them too
  const family = new Set(clipKeysFor(content));
  for (const k of keys) assert.ok(family.has(k), k);
  assert.equal(voiceUrl('story-a-1_hi'), 'voices/story-a-1_hi.mp3');
});

test('the voice pack downloads a grade at a time, with the app’s own voices in every grade', () => {
  const idx = { files: { 'story-a-title_hi': 10, 'story-a-1_hi': 20, 'story-b-q2_en': 30, 'story-b-moral_en': 5, 'phrase-great_hi': 1 }, stories: { a: 'kg', b: 'grade2' } };
  assert.deepEqual(packFiles(idx, ['kg']).map((f) => f.key), ['story-a-title_hi', 'story-a-1_hi', 'phrase-great_hi']);
  assert.deepEqual(packFiles(idx, ['grade2']).map((f) => f.bytes), [30, 5, 1]);
  assert.equal(packFiles(idx).length, 5);
  assert.deepEqual(packFiles(null), []);
});

test('a recordings file brings back only real recordings for real lines', () => {
  const valid = clipKeysFor(content);
  const data = Buffer.from('fake audio').toString('base64');
  const file = (clips) => ({ app: 'khel-khel-mein', kind: VOICES_FILE_KIND, version: 1, clips });
  const r = readClipsFile(file({ 'story-lion-mouse-1_hi': { type: 'audio/webm', data }, 'not-a-key': { type: 'audio/webm', data }, 'story-lion-mouse-2_hi': { type: 'text/html', data } }), valid);
  assert.deepEqual(r.entries.map(([k]) => k), ['story-lion-mouse-1_hi']);
  assert.equal(r.entries[0][1].type, 'audio/webm');
  assert.ok(readClipsFile(file({}), valid).error);
  assert.ok(readClipsFile({ app: 'khel-khel-mein', version: 1, data: {} }, valid).error, 'a backup file is not a recordings file');
  assert.ok(readClipsFile(null, valid).error);
});

test('the story voice pack is cached on its own and kept across app updates', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  // both voice caches (kkm-voices-2, and kkm-voices for recordings saved the old way) outlive an update
  assert.match(sw, /const isVoices = \(name\) => name\.startsWith\('kkm-voices'\)/);
  assert.match(sw, /k !== VERSION && !isVoices\(k\)/);
  assert.match(sw, /'js\/voicepack\.js'/);
  assert.ok(!/'voices\//.test(sw), 'the pack is not part of the first download');
});

test('the voice pack in voices/ matches its index, and every file is a line the app says', async () => {
  const { voiceLines } = await import('../js/logic.js');
  const { comicVoiceLines, storyRadioVoiceLines } = await import('../js/shows.js');
  const { castVoiceName } = await import('../js/castvoices.js');
  const dir = new URL('../voices/', import.meta.url);
  const idx = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
  const { textKey } = await import('../js/logic.js');
  // and the maths pieces (roadmap 6.8): tools/math-pieces.json
  const math = JSON.parse(readFileSync(new URL('../tools/math-pieces.json', import.meta.url), 'utf8')).map(([text]) => ({ key: textKey('en', text) }));
  const lines = new Set([...voiceLines(content), ...comicVoiceLines(content, castVoiceName), ...storyRadioVoiceLines(content), ...math].map((l) => l.key));
  for (const key of Object.keys(idx.files)) assert.ok(lines.has(key), `${key} is a line the app says`);
  // the recordings are downloaded as bundles: every one is in exactly one bundle, at the right size,
  // and each bundle is the size the index says
  const inBundle = new Map();
  for (const p of idx.packs) {
    assert.equal(readFileSync(new URL(p.file, dir)).length, p.bytes, p.file);
    assert.ok(p.bytes <= 8 * 1048576, `${p.file} is small enough to fetch in one go`);
    for (const [key, off, len] of p.items) {
      assert.ok(!inBundle.has(key), `${key} is in one bundle`);
      inBundle.set(key, len);
      assert.ok(off + len <= p.bytes);
    }
  }
  for (const [key, bytes] of Object.entries(idx.files)) assert.equal(inBundle.get(key), bytes, key);
  // every line the app can say has its recording: nothing is left to the device voice but what is made up on the spot
  for (const k of lines) assert.ok(idx.files[k], `${k} is recorded`);
  assert.ok(idx.voices.hi && idx.voices.en);
});

test('the app’s own prompts, words and guides’ jokes are in the voice pack too, read in pieces around a word', async () => {
  const { appVoiceLines, phraseParts } = await import('../js/logic.js');
  const { phraseSegs } = await import('../js/audio.js');
  const lines = appVoiceLines(content);
  const keys = new Set(lines.map((l) => l.key));
  assert.ok(keys.has('phrase-great_hi') && keys.has('cow_hi') && keys.has('cow_en') && keys.has('mascot-1_hi'));
  assert.deepEqual(phraseParts('यह {w} है'), ['यह', 'है']);
  assert.deepEqual(phraseParts('{w}?'), []);
  assert.ok(keys.has('phrase-thisIs-1_hi') && keys.has('phrase-thisIs-2_hi'));
  // with the word recorded, "यह {w} है" plays three recordings: the piece, the word, the piece
  const cow = [{ text: 'गाय', lang: 'hi', clipKey: 'cow_hi', file: 'x.mp3' }];
  const segs = phraseSegs(content.phrases.thisIs, 'thisIs', 'hi', () => cow, 'गाय');
  assert.deepEqual(segs.map((x) => x.clipKey), ['phrase-thisIs-1_hi', 'cow_hi', 'phrase-thisIs-2_hi']);
  for (const x of segs) assert.ok(keys.has(x.clipKey), x.clipKey);
});

test('every comic character has their own recorded voice, and lesson lines are named after their text', async () => {
  const { comicVoiceLines } = await import('../js/shows.js');
  const { CAST_VOICES, castVoiceName } = await import('../js/castvoices.js');
  const { textKey, lessonVoiceLines } = await import('../js/logic.js');
  for (const c of content.comics) for (const p of c.panels) for (const b of p.say || []) assert.ok(CAST_VOICES[c.parts?.[b.who]?.look || b.who], `${c.id}: ${b.who} has a voice`);
  const lines = comicVoiceLines(content, castVoiceName);
  assert.ok(lines.some((l) => l.voiceName === 'hi-IN-Chirp3-HD-Algenib'), 'Pappu the wrestler booms');
  assert.ok(lines.filter((l) => !l.voiceName).length > 100, 'the narrator reads captions and names');
  // the same words in two voices are two recordings; the key ignores extra spaces
  assert.notEqual(textKey('hi.pappu', 'हाँ!'), textKey('hi.mishti', 'हाँ!'));
  assert.equal(textKey('hi', ' नमस्ते   दोस्त '), textKey('hi', 'नमस्ते दोस्त'));
  // lessons: letters, a barakhadi syllable, a grammar rule and a quiz question are all there
  const lesson = lessonVoiceLines(content);
  const keys = new Set(lesson.map((l) => l.key));
  assert.ok(keys.has('hc-ka') && keys.has(textKey('hi', 'की')));
  const g = Object.values(content.grammar)[0];
  assert.ok(keys.has(textKey('hi', g.learn[0].text.replace(/[[\]]/g, ''))), 'grammar rule');
  const bank = Object.values(content.quizzes)[0];
  assert.ok(keys.has(textKey('hi', bank.questions[0].hi)), 'quiz question');
  // a line in only one grade's lessons downloads with that grade; shared ones come with every grade
  assert.ok(lesson.some((l) => l.level === 'grade7') && lesson.some((l) => !l.level));
});

test('32 more Kindergarten stories to listen to, in four sets in Vehicle Town', () => {
  const ids = content.stories.filter((s) => s.id.startsWith('k2-')).map((s) => s.id);
  assert.equal(ids.length, 32);
  const town = content.worlds.find((w) => w.id === 'town');
  const linked = worldLessons(town).filter((l) => l.game === 'story').map((l) => l.config.story);
  for (const id of ids) {
    const s = story(id);
    assert.equal(s.level, 'kg', id);
    assert.ok(linked.includes(id), `Vehicle Town opens ${id}`);
    assert.ok(s.pages.length >= 7 && s.pages.length <= 8, `${id}: ${s.pages.length} pages`);
    for (const p of s.pages) {
      assert.ok(words(p.hi) <= 10, `${id}: "${p.hi}" is short enough to follow by ear`);
      assert.ok(pictureExists(content.words[p.word]?.picture), `${id}: ${p.word}`);
    }
    assert.equal(s.questions.length, 2, id);
    for (const q of s.questions) assert.ok(!q.text && new Set(q.options).size === 3 && q.options.includes(q.answer) && q.options.every((o) => content.words[o]), id);
    assert.ok(s.moral?.hi && s.moral.en, id);
  }
  for (const u of ['k-safar', 'k-janwar', 'k-tyohar', 'k-dadi']) assert.equal(town.units.find((x) => x.id === u)?.lessons.length, 8, u);
});

test('a grade downloads in a few bundles, and only the ones it is missing', () => {
  const idx = JSON.parse(readFileSync(new URL('../voices/index.json', import.meta.url), 'utf8'));
  const kg = packFiles(idx, ['toddler', 'kg']);
  const bundles = bundlesFor(idx, kg);
  // (about 80 MB with every maths line and talk prompt recorded: each bundle is at most 8 MB)
  assert.ok(bundles.length <= 14, `${bundles.length} bundles for Kindergarten, not ${kg.length} files`);
  assert.ok(bundles.every((p) => p.level === null || ['toddler', 'kg', 'maths'].includes(p.level)));
  // everything already saved: nothing to fetch; one bundle's worth saved: that bundle is skipped
  assert.equal(bundlesFor(idx, kg, new Set(kg.map((f) => f.key))).length, 0);
  const first = new Set(bundles[0].items.map(([k]) => k));
  assert.equal(bundlesFor(idx, kg, first).length, bundles.length - 1);
  const g8 = bundlesFor(idx, packFiles(idx, ['grade7', 'grade8']));
  assert.ok(g8.length <= 25, `${g8.length} bundles for Grades 7 and 8`);
  // Grades 7 and 8 have no maths games, so they don't download the maths pieces
  assert.ok(g8.every((p) => p.level !== 'maths'));
});

test('stories are never locked, and the youngest grade’s library includes the grade above', async () => {
  const { isUnlocked } = await import('../js/curriculum.js');
  const town = content.worlds.find((w) => w.id === 'town');
  const fresh = normalizeProgress(null, content);
  // with no stars at all, every story lesson in Vehicle Town is open (other lessons still unlock in turn)
  const lessons = worldLessons(town);
  for (const l of lessons.filter((x) => x.game === 'story')) assert.ok(isUnlocked(fresh, town, l.id), l.id);
  const notStory = lessons.findIndex((l, i) => i > 0 && l.game !== 'story');
  assert.equal(isUnlocked(fresh, town, lessons[notStory].id), false);
  // Story radio and the library: a toddler hears and sees Kindergarten's stories too
  const screens = readFileSync(new URL('../js/screens.js', import.meta.url), 'utf8');
  assert.match(screens, /i > 0 \? order\.slice\(i - 1, i \+ 1\) : order\.slice\(0, 2\)/);
  // the radio shows each page as its moving scene
  const shows = readFileSync(new URL('../js/shows.js', import.meta.url), 'utf8');
  assert.match(shows, /showPage\(story\.pages\[st\.page\]\)/);
  assert.equal(normalizeSettings({ radioDark: true }, content).radioDark, true);
});

test('voices start at once: an exact lookup, fetched ahead, trimmed, and short pauses', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  // the page reads the voice pack from its own cache; the service worker leaves voices/ to the network, so
  // the newest index arrives (it used to answer with the copy saved with the pack, for ever)
  assert.match(sw, /if \(url\.pathname\.includes\('\/voices\/'\)\) return;/);
  const audio = readFileSync(new URL('../js/audio.js', import.meta.url), 'utf8');
  assert.match(audio, /export function preload\(segs\)/);
  assert.match(audio, /stop\(\);\n  preload\(segments\);/, 'a sequence fetches all its recordings at once');
  assert.match(audio, /'vt-voice'/, 'the read-along hears when the voice really starts');
  const story = readFileSync(new URL('../js/games/story.js', import.meta.url), 'utf8');
  assert.match(story, /\{ pause: 200 \}/);
  assert.match(story, /ctx\.preload\?\.\(/, 'the next page gets ready while this one plays');
  // the second edition of the recordings: silence trimmed, silent short lines fixed
  const idx = JSON.parse(readFileSync(new URL('../voices/index.json', import.meta.url), 'utf8'));
  assert.equal(idx.audioVersion, 2);
  const make = readFileSync(new URL('../tools/make-voices.mjs', import.meta.url), 'utf8');
  assert.match(make, /speakChecked/, 'new recordings are checked for silence');
  assert.match(make, /trimFile/, 'and trimmed');
});

test('little ones hear the answers, and right answers add a synonym', async () => {
  const { synLine, voiceLines } = await import('../js/logic.js');
  const elephant = content.words.elephant;
  assert.equal(synLine(elephant), 'हाथी, यानी गज।');
  assert.equal(synLine(content.words.ant), null);
  const syn = Object.values(content.words).filter((w) => w.syn);
  assert.ok(syn.length >= 30);
  for (const w of syn) assert.notEqual(w.syn, w.hi);
  // every synonym line and every written story answer has its recording
  const keys = new Set(voiceLines(content).map((l) => l.key));
  const { textKey } = await import('../js/logic.js');
  for (const w of syn) assert.ok(keys.has(textKey('hi', synLine(w))), w.hi);
  const kit = readFileSync(new URL('../js/games/kit.js', import.meta.url), 'utf8');
  assert.match(kit, /export async function readChoices/);
  assert.match(kit, /\['toddler', 'kg', 'grade1'\]/);
  for (const g of ['rhyme', 'story', 'quiz']) assert.match(readFileSync(new URL(`../js/games/${g}.js`, import.meta.url), 'utf8'), /readChoices\(/, g);
});

test('hints in every question, everyday Hindi, and a roti that looks like a roti', async () => {
  const kit = readFileSync(new URL('../js/games/kit.js', import.meta.url), 'utf8');
  assert.match(kit, /ctx\?\.setHint\?\.\(hint[,)]/, 'choose() offers a hint');
  assert.match(kit, /ruled-out/);
  assert.ok(content.phrases.hintOne?.hi && content.phrases.hintLook?.hi);
  // no bookish words in young children's titles and prompts
  const bookish = /ध्वनि|संख्या|विलोम|अक्षरांश|तुकांत|स्त्रीलिंग/;
  for (const w of content.worlds.filter((x) => ['toddler', 'kg', 'grade1', 'grade2'].includes(x.level))) {
    assert.ok(!bookish.test(w.name.hi), w.name.hi);
    for (const u of w.units) {
      assert.ok(!bookish.test(u.title.hi), u.title.hi);
      for (const l of u.lessons) assert.ok(!bookish.test(l.title.hi), l.title.hi);
    }
  }
  for (const [k, p] of Object.entries(content.phrases)) assert.ok(!bookish.test(p.hi), k);
  // the roti: round and pale, on a plate
  const { picture } = await import('../js/art.js');
  const roti = picture('roti');
  assert.match(roti, /#F7E9CC/);
  assert.ok(!roti.includes('#E9B872'));
});

// ---- roadmap round 2: simple home for pre-readers, depth in the backgrounds, captions, playable collections ----
import { simpleHome, PRE_READERS, stickerSize, SCENE_MAX } from '../js/screens.js';
import { ambientLife, sceneSvg } from '../js/art-scenes.js';

test('Toddler and Kindergarten get the simple home screen unless a grown-up turns it off', () => {
  assert.deepEqual(PRE_READERS, ['toddler', 'kg']);
  assert.ok(simpleHome({ level: 'toddler' }));
  assert.ok(simpleHome({ level: 'kg', simpleHome: true }));
  assert.ok(!simpleHome({ level: 'kg', simpleHome: false }));
  assert.ok(!simpleHome({ level: 'grade1' }));
  assert.equal(normalizeSettings({}, content).simpleHome, true);
  assert.equal(normalizeSettings({ simpleHome: false }, content).simpleHome, false);
  const parent = readFileSync(new URL('../js/parent.js', import.meta.url), 'utf8');
  const hi = readFileSync(new URL('../js/parent-hi.js', import.meta.url), 'utf8');
  assert.match(parent, /toggle\('Simple home screen'/);
  assert.match(hi, /'Simple home screen': '/, 'the toggle is in Hindi too');
});

test('outdoor worlds have birds, butterflies or leaves, and Vehicle Town has depth layers', () => {
  assert.match(ambientLife('farm'), /class="flap"/);
  assert.match(ambientLife('forest'), /class="fall leaf"/);
  assert.equal(ambientLife('space'), '', 'nothing flies in space');
  const town = sceneSvg('town');
  for (const l of ['far', 'mid', 'near']) assert.match(town, new RegExp(`class="layer ${l}`));
  assert.ok(!sceneSvg('farm', { crop: 'bottom' }).includes('class="layer near life"'), 'the small world cards stay calm');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.backdrop \.layer\.far \{/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.backdrop \.life \{\s*display: none/);
});

test('the captions that read badly are fixed', () => {
  const p = content.phrases;
  assert.equal(p.readFind.en, 'Find the {w} house');
  assert.equal(p.rescue.en, 'Help! Find the {w}');
  assert.equal(p.whoSays.hi, '{w} कौन बोलता है?');
  assert.equal(p.whichIs.hi, '{w} कौन सा है?');
  assert.match(p.unitDone.hi, /भाग/, 'a unit is a भाग, as on the map');
  assert.ok(!/female/i.test(p.femaleOf.en));
  for (const [k, v] of Object.entries(p)) for (const l of ['hi', 'en']) if (v[l]) assert.ok(!/\bthat says\b/.test(v[l]), `${k}.${l}`);
});

test('the caption bar stays hidden when the screen already shows the words, and shows for anything else', () => {
  const page = 'हवा आई, सर्र-सर्र!\nHere comes the  wind,\nwhoosh!';
  assert.ok(shownOnScreen('Here comes the wind, whoosh!', page), 'spaces, line breaks and punctuation are not compared');
  assert.ok(shownOnScreen('हवा आई सर्र सर्र', page), 'Hindi with its matras');
  assert.ok(!shownOnScreen("Hello! Let's be friends.", page), "the guide's chatter isn't on the page, so it gets a caption");
  assert.ok(!shownOnScreen('', page) && !shownOnScreen('!', page), 'an empty line never hides the bar');
  assert.match(readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'), /shownOnScreen\(e\.detail\.text, screen\.innerText\)/);
});

test('a long story page on a small phone scrolls, follows the reading and brings the Next button into sight', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const story = readFileSync(new URL('../js/games/story.js', import.meta.url), 'utf8');
  assert.match(css, /\.game-story \.stage \{\s*overflow-x: hidden;\s*overflow-y: auto;/);
  assert.match(story, /if \(w\) keepInView\(w\.btn\)/, 'the word being read stays in sight');
  assert.match(story, /next\.classList\.add\('ready'\);\s*keepInView\(next\)/, 'then the Next button');
  assert.match(story, /new MutationObserver\(\(\) => \(ctx\.stage\.scrollTop = 0\)\)/, 'each new page starts at its top');
});

test("the week's trail marks today with its own class, not the today's-path card's", () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const screens = readFileSync(new URL('../js/screens.js', import.meta.url), 'utf8');
  assert.match(screens, /d === today \? ' is-today'/);
  assert.ok(!/\.trail-day\.today\b/.test(css));
});

test('a collection is a picture: placed stickers are saved, checked and sized by depth', () => {
  assert.ok(stickerSize(90) > stickerSize(10), 'lower in the picture is nearer, so bigger');
  const saved = {
    collected: { farm: ['cow', 'dog'] },
    scenes: {
      farm: [
        { id: 'cow', x: 20, y: 70 },
        { id: 'horse', x: 50, y: 50 }, // not earned yet
        { id: 'dog', x: 140, y: -5 }, // off the picture: kept inside it
        { id: 'dog', x: 'a', y: 3 },
      ],
      nowhere: [{ id: 'cow', x: 1, y: 1 }],
    },
  };
  const p = normalizeProgress(saved, content);
  assert.deepEqual(p.scenes.farm, [
    { id: 'cow', x: 20, y: 70 },
    { id: 'dog', x: 100, y: 0 },
  ]);
  assert.ok(!('nowhere' in p.scenes));
  const many = normalizeProgress({ collected: { farm: ['cow'] }, scenes: { farm: Array.from({ length: 50 }, () => ({ id: 'cow', x: 1, y: 1 })) } }, content);
  assert.equal(many.scenes.farm.length, SCENE_MAX);
  assert.deepEqual(normalizeProgress({}, content).scenes, {});
});

import { changedKeys } from '../js/voicepack.js';
test('recordings whose words changed are forgotten on the device, so the old words are not said', () => {
  const saved = { sums: { a: '1', b: '2', c: '3' } };
  const fresh = { sums: { a: '1', b: '9', d: '4' } };
  assert.deepEqual(changedKeys(saved, fresh), ['b', 'c']);
  assert.deepEqual(changedKeys(null, fresh), []);
});

// ---- section 1: word-timed read-along, decodable stories ----
import { spansFrom, mapper, wordFractions, markedSsml, isPageKey } from '../tools/align-words.mjs';
import { timesFor } from '../js/voicepack.js';
import { storyNeeds, taughtMatras, decodability, nextDecodable, MATRA_SIGNS } from '../js/curriculum.js';
import { sentenceTokens } from '../js/logic.js';

test('word timings: pauses are found, matched between the two readings, and words never start in a pause', () => {
  // 0–1 s speech, 1–1.4 s pause, 1.4–2 s speech; a 0.05 s blip joins the speech after it
  assert.deepEqual(spansFrom(2, [1], [1.4]), [[0, 1], [1.4, 2]]);
  // the guide pauses at 0.5–0.7 s of 1.2 s; the voice at 1–1.4 s of 2 s: the pause ends line up
  const map = mapper([[0, 0.5], [0.7, 1.2]], [[0, 1], [1.4, 2]]);
  assert.equal(map(0.7), 1.4);
  assert.equal(map(0.25), 0.5);
  const f = wordFractions([0, 0.3, 0.6, 0.7, 0.95], [[0, 0.5], [0.7, 1.2]], [[0, 1], [1.4, 2]], 2);
  assert.ok(f.every((x, i) => i === 0 || x >= f[i - 1]), 'words come in order');
  assert.ok(!f.some((x) => x * 2 > 1 && x * 2 < 1.4), 'no word starts in the pause');
  assert.match(markedSsml(['राम', '"हाँ"', 'A&B']), /<mark name="0"\/>राम <mark name="1"\/>&quot;हाँ&quot; <mark name="2"\/>A&amp;B/);
  assert.ok(isPageKey('story-frog-jump-3_hi') && !isPageKey('story-frog-jump-title_hi') && !isPageKey('story-frog-jump-q1_en'));
});

test('every story page in the voice pack has word timings that fit its words and its recording', () => {
  const idx = JSON.parse(readFileSync(new URL('../voices/index.json', import.meta.url), 'utf8'));
  const { words } = JSON.parse(readFileSync(new URL('../voices/words.json', import.meta.url), 'utf8'));
  const table = { words, sums: idx.sums };
  let n = 0;
  for (const st of content.stories)
    st.pages.forEach((p, i) =>
      (st.lang === 'en' ? ['en'] : ['hi', 'en']).forEach((l) => {
        const key = `story-${st.id}-${i + 1}_${l}`;
        if (!idx.files[key]) return;
        const f = timesFor(table, key, sentenceTokens(p[l]).length);
        assert.ok(f, `${key} has timings`);
        assert.ok(f.every((x, k) => x >= 0 && x <= 1 && (k === 0 || x >= f[k - 1])), `${key} timings rise from 0 to 1`);
        n++;
      }),
    );
  assert.ok(n > 1500, `${n} lines timed`);
  // a recording made again isn't followed with its old timings
  assert.equal(timesFor({ words: { k: { s: 'old', f: [0, 0.5] } }, sums: { k: 'new' } }, 'k', 2), null);
  assert.equal(timesFor({ words: { k: { s: 'a', f: [0, 0.5] } }, sums: { k: 'a' } }, 'k', 3), null, 'the word count must match');
});

test('decodable stories: each uses only the matras taught by its stage, with no joined letters', () => {
  // stage 5 (roadmap 9.5) adds ं and ँ, taught in unit g1-m5
  const STAGES = [[], ['aa', 'i', 'ii'], ['u', 'uu'], ['e', 'ai'], ['o', 'au'], ['am', 'an']];
  const allowed = (stage) => new Set(STAGES.slice(0, stage + 1).flat());
  const dec = content.stories.filter((s) => s.decodable != null);
  assert.equal(dec.length, 28);
  // five books at each of the first five stages (two from round 22, three from 9.5), three at stage 5
  for (let stage = 0; stage < 5; stage++) assert.equal(dec.filter((s) => s.decodable === stage).length, 5, `five stories at stage ${stage}`);
  assert.equal(dec.filter((s) => s.decodable === 5).length, 3, 'three stories at stage 5');
  for (const s of dec) {
    const n = storyNeeds(s);
    assert.deepEqual(decodability(n, allowed(s.decodable)).missing, [], `${s.id} needs only stage ${s.decodable} matras`);
    assert.deepEqual(n.conjuncts, [], `${s.id} has no joined letters`);
    assert.equal(s.level, 'grade1');
  }
  // one of each stage is a lesson at the end of its matra unit
  const jungle = content.worlds.find((w) => w.id === 'jungle');
  for (const [unit, stage] of [['g1-m1', 0], ['g1-m1', 1], ['g1-m2', 2], ['g1-m3', 3], ['g1-m4', 4], ['g1-m5', 5]]) {
    const ids = jungle.units.find((u) => u.id === unit).lessons.map((l) => l.config?.story);
    assert.ok(dec.some((s) => s.decodable === stage && ids.includes(s.id)), `${unit} has a stage ${stage} story`);
  }
});

test('the next story to read is one the child can decode, from the matras their lessons taught', () => {
  assert.equal(Object.keys(MATRA_SIGNS).length, 12);
  assert.deepEqual(storyNeeds({ title: { hi: 'राजा' }, pages: [{ hi: 'क्या बात!' }] }), { matras: ['aa'], conjuncts: ['क्य'], words: 3 });
  const none = taughtMatras(content, { lessons: {} }, 'grade1');
  assert.equal(none.size, 0);
  const m1 = taughtMatras(content, { lessons: { 'g1-m1-1': { stars: 2 } } }, 'grade1');
  assert.deepEqual([...m1].sort(), ['aa', 'i', 'ii']);
  assert.equal(taughtMatras(content, { lessons: {} }, 'grade3').size, 12, 'from Grade 2 up, all of them');
  const g1 = content.stories.filter((s) => s.level === 'grade1' && s.lang !== 'en');
  const first = nextDecodable(g1, none, () => false);
  assert.equal(first.decodable, 0, 'with no matras yet, a stage 0 story');
  const read = new Set(content.stories.filter((s) => s.decodable === 0).map((s) => s.id));
  assert.equal(nextDecodable(g1, m1, (s) => read.has(s.id)).decodable, 1, 'after ा ि ी and the stage 0 books, a stage 1 book');
});
test('a short blip inside a pause joins the speech after it', () => {
  assert.deepEqual(spansFrom(3, [1, 1.55], [1.5, 2]), [[0, 1], [1.5, 3]]);
});
