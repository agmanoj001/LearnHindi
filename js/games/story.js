// Library (Grade 1+): read-along picture stories, a few questions about the story and, for folktales, the moral.
// Every word on the page can be tapped to hear it. Each visit opens the next story for the stage.
import { sentenceTokens, shuffle, isKeyToken, questionType, glossToken, glossLine } from '../logic.js';
import { storyLang, worldStoryLang } from '../curriculum.js';
import { el, sleep, choose, runRounds, cheer, waitTap, bounce, ICONS, readChoices, youngReader } from './kit.js';
import { clips } from '../storage.js';
import { sceneHtml, sceneClass, sceneSound, speaks, calmLevel } from '../scene.js';
import { loadWordTimes, timesFor } from '../voicepack.js';
import { readByRibbon } from '../readfor.js';
import { coverSvg, backdropCss, usesBackdrop } from '../covers.js';

const bare = (token) => token.replace(/[।.!?,"“”‘’]/g, '');

export default {
  async start(ctx) {
    // the read-along's word timings, ready before the first page is read
    loadWordTimes().then((t) => (timesTable = t)).catch(() => {});
    const levels = ctx.config.levels || [ctx.level.id];
    const wanted = worldStoryLang(ctx.world);
    const stories = ctx.content.stories.filter((s) => levels.includes(s.level) && storyLang(s) === wanted);
    const key = levels.join('+');
    const pos = ctx.progress.storyPos?.[key] ?? 0;
    // a lesson (or the library) can name the story; otherwise each visit opens the next one
    const story = ctx.config.story ? ctx.content.stories.find((s) => s.id === ctx.config.story) : stories[pos % stories.length];
    if (!ctx.config.story) ctx.saveProgress({ storyPos: { ...ctx.progress.storyPos, [key]: pos + 1 } });

    // an English-only story (a nursery rhyme) is always read in English
    const langs = story.lang === 'en' ? ['en'] : ctx.langs;
    const total = story.pages.length + story.questions.length;
    ctx.setProgress(0, total);
    // a long page on a small phone scrolls (styles.css): each new page, card or question starts at its top
    new MutationObserver(() => (ctx.stage.scrollTop = 0)).observe(ctx.stage, { childList: true });
    const lines = (text) => langs.map((l) => ({ text: text[l], lang: l }));
    const pageSegs = (page, n) => langs.flatMap((l, i) => [...(i ? [{ pause: 200 }] : []), { text: page[l], lang: l, clipKey: `story-${story.id}-${n}_${l}` }]);

    // ---- cover ----
    const coverWord = ctx.word(story.cover);
    const art = (id) => ctx.picture(ctx.word(id));
    const cover = coverSvg(story.id, art, story.title.en);
    const backdrop = backdropCss(story.id);
    const play = el('button', { class: 'round-btn big go', 'aria-label': 'Read it to me', html: ICONS.play });
    // From Grade 1 a child can choose to read it themselves: no reading aloud unless they ask (the speaker
    // button, or tapping a word), so they practise reading and listen only for help.
    const canReadSelf = !['toddler', 'kg'].includes(story.level);
    const mine = canReadSelf
      ? el('button', { class: 'bubble self-read', 'aria-label': 'I will read it myself' }, [
          el('span', { class: 'self-icon', html: ICONS.book }),
          el('span', { class: 'self-label' }, [el('b', { lang: 'hi', text: 'मैं ख़ुद पढ़ूँ' }), el('small', { text: "I'll read it" })]),
        ])
      : null;
    ctx.stage.replaceChildren(
      el('div', { class: 'story-cover' }, [
        // read by a brother or sister (roadmap 7.9)
        readByRibbon(story.id),
        // the best-loved stories have their own painted cover (roadmap 3.1); the rest show their picture
        el('div', { class: `pic${cover ? ' cover-pic' : ''}`, html: cover || ctx.picture(coverWord) }),
        ...lines(story.title).map((t) => el('div', { class: `story-title ${t.lang}`, lang: t.lang, text: t.text })),
        // a true story or a how-things-work book says so, and a retelling names where it comes from (9.7, 9.9, 9.10)
        STORY_BADGE[story.kind] ? el('span', { class: `story-kind ${story.kind}` }, [el('b', { lang: 'hi', text: STORY_BADGE[story.kind].hi }), el('small', { text: STORY_BADGE[story.kind].en })]) : null,
        story.source?.hi ? el('p', { class: 'story-source' }, [el('span', { lang: 'hi', text: story.source.hi }), el('small', { text: story.source.en || '' })]) : null,
      ]),
      play,
      ...(mine ? [mine] : []),
    );
    // the intro stops for good once the child taps play (it used to talk over the first page)
    let onCover = true;
    const intro = async () => {
      await ctx.say('listenStory');
      if (ctx.alive() && onCover) ctx.playSegs(langs.map((l) => ({ text: story.title[l], lang: l, clipKey: `story-${story.id}-title_${l}` })));
    };
    ctx.setRepeat(intro);
    intro();
    const selfRead = (await Promise.race([waitTap(play), ...(mine ? [waitTap(mine)] : [])])) === mine;
    onCover = false;
    ctx.stop?.();
    // rhymes are sung along (roadmap 7.7), unless switched off with 🎵 (remembered); not when reading alone
    const poem = story.kind === 'poem' && !selfRead;
    let singing = poem && ctx.settings.singAlong !== false;
    if (singing) ctx.setMusicMood?.('sing');

    // ---- a glossary (Grades 7–8, roadmap 9.12): each hard word is underlined where it first appears;
    // tapping it shows and says its meaning, and the words are listed again after the last page ----
    const gloss = new Map((story.words || []).map((w) => [w.hi, w]));
    const glossShown = new Set();
    const glossPop = el('div', { class: 'gloss-pop story-gloss-pop', role: 'status' });
    glossPop.addEventListener('click', (e) => (e.stopPropagation(), glossPop.classList.remove('on')));
    const showMeaning = (w, node) => {
      glossPop.replaceChildren(el('b', { lang: 'hi', text: w.hi }), el('span', { lang: 'hi', text: w.mean }), w.en ? el('small', { text: w.en }) : '');
      const host = node.closest('.story-page');
      if (!host) return;
      if (glossPop.parentNode !== host) host.append(glossPop);
      const box = node.getBoundingClientRect();
      const area = host.getBoundingClientRect();
      glossPop.style.left = `${Math.max(8, Math.min(area.width - 268, box.left - area.left - 20))}px`;
      glossPop.style.top = `${box.bottom - area.top + 6}px`;
      glossPop.classList.add('on');
      clearTimeout(glossPop.timer);
      glossPop.timer = setTimeout(() => glossPop.classList.remove('on'), 6000);
    };

    // ---- pages ----
    for (const [i, page] of story.pages.entries()) {
      if (!ctx.alive()) return;
      const n = i + 1;
      const pageWord = ctx.word(page.word);
      // a page with an "act" is a little moving scene that follows the story; tapping it plays it again
      const pic = page.act ? stageScene(ctx, page, calmLevel(story.level), backdrop && usesBackdrop(page.act, story.id) ? backdrop : null) : el('div', { class: 'pic', html: ctx.picture(pageWord) });
      const textLines = langs.map((l) =>
        el(
          'p',
          { class: `story-line ${l}${langs.length === 1 ? ' main' : ''}`, lang: l },
          sentenceTokens(page[l]).map((t) => {
            // the word that names the picture is marked; tapping it says the word in every language and
            // plays the picture, so the word and the thing it names go together
            const key = isKeyToken(t, pageWord, l);
            const g = l === 'hi' && gloss.get(glossToken(t));
            const marked = g && !glossShown.has(g.hi);
            if (marked) glossShown.add(g.hi);
            const w = el('button', { class: `story-word${key ? ' key' : ''}${marked ? ' glossed' : ''}`, text: t });
            w.addEventListener('click', () => {
              bounce(w);
              if (marked) {
                showMeaning(g, w);
                ctx.sayText(glossLine(g), 'hi');
              } else if (key) {
                ctx.sayItem(pageWord);
                if (pic.play) pic.play();
                else bounce(pic);
              } else ctx.sayText(bare(t), l);
            });
            return w;
          }),
        ),
      );
      const next = el('button', { class: 'round-btn big go next-page', 'aria-label': 'Next', html: ICONS.next });
      const dots = el('div', { class: 'page-dots', 'aria-label': `Page ${n} of ${story.pages.length}` }, story.pages.map((_, k) => el('i', { class: k < i ? 'done' : k === i ? 'now' : '' })));
      // a rhyme is sung along (roadmap 7.7): a ball hops onto each word as it is said, a clap lands on it,
      // the guide claps and dances, the tune plays under it like a song; 🎵 switches back to just reading
      const ball = poem ? el('span', { class: 'sing-ball', 'aria-hidden': 'true' }) : null;
      const singBtn = poem
        ? el('button', { class: `sing-btn${singing ? ' on' : ''}`, 'aria-pressed': String(singing), 'aria-label': 'Sing along' }, [el('span', { 'aria-hidden': 'true', text: '🎵' }), el('span', { lang: 'hi', text: 'गाओ' })])
        : null;
      const card = el('div', { class: `story-page${selfRead ? ' self' : ''}${poem && singing ? ' singing' : ''}` }, [dots, singBtn, pic, el('div', { class: 'story-text' }, [...textLines, ball])]);
      singBtn?.addEventListener('click', () => {
        singing = !singing;
        ctx.setSetting?.('singAlong', singing);
        singBtn.classList.toggle('on', singing);
        singBtn.setAttribute('aria-pressed', String(singing));
        card.classList.toggle('singing', singing);
        ctx.setMusicMood?.(singing ? 'sing' : 'lesson');
      });
      // read it aloud and hear yourself (roadmap 1.5): record this page, then hear it next to the narrator
      const readBackBar = selfRead && ctx.settings.readAloud ? readBack(ctx, story, n, () => pageSegs(page, n)) : null;
      ctx.stage.replaceChildren(card, ...(readBackBar ? [readBackBar.node] : []), next);
      swipeToTurn(card, next);
      // the next page (or the first question) gets ready while this one plays
      const after = story.pages[i + 1];
      ctx.preload?.(after ? pageSegs(after, n + 1) : langs.map((l) => ({ text: story.questions[0]?.[l], lang: l, clipKey: `story-${story.id}-q1_${l}` })));
      if (page.act) await pic.play();
      if (!ctx.alive()) return;
      const read = async () => {
        card.classList.add('reading');
        let beat = 0;
        const stopHighlight = readAlong(textLines, page, langs, ctx.settings.voice?.rate || 0.9, (w) => {
          if (!poem || !singing || !w) return;
          // the ball hops onto the word, a clap, and the guide joins in
          const box = w.btn.getBoundingClientRect();
          const area = ball.parentNode.getBoundingClientRect();
          ball.style.transform = `translate(${box.left - area.left + box.width / 2 - 9}px, ${box.top - area.top - 22}px)`;
          ball.classList.remove('hop');
          void ball.offsetWidth;
          ball.classList.add('hop');
          ctx.sfx.clap?.();
          ctx.react?.(beat++ % 4 === 3 ? 'dance' : 'clap');
        });
        await ctx.playSegs(pageSegs(page, n));
        stopHighlight();
        card.classList.remove('reading');
        next.classList.add('ready');
        keepInView(next);
      };
      ctx.setRepeat(read);
      // reading it themselves: the page waits quietly; the speaker button reads it if they want help
      if (selfRead) next.classList.add('ready');
      else read();
      // the first story ever: show how to turn the page (js/coach.js)
      if (i === 0) ctx.coach?.('page', [next]);
      await waitTap(next);
      readBackBar?.stop();
      ctx.stop?.();
      ctx.sfx.feel('page');
      ctx.setProgress(n, total);
    }

    if (poem) ctx.setMusicMood?.('lesson');
    // read every page on their own: the parent area lists it (roadmap 3.4)
    if (selfRead) ctx.readAlone?.(story.id);
    // ---- the story's words and their meanings, before the questions ----
    if (gloss.size) {
      if (!(await glossaryCard(ctx, [...gloss.values()]))) return;
    }
    // ---- questions ----
    const ok = await runRounds(
      ctx,
      story.questions.length,
      async (i) => {
        const q = story.questions[i];
        // picture questions show word cards; "text" questions (Grade 2+) show short Hindi answer bubbles.
        // Easier tiers drop some wrong options, always keeping the answer and at least one other.
        const wrong = shuffle(q.options.filter((o) => o !== q.answer), ctx.rng).slice(0, Math.max(1, ctx.nChoices - 1));
        const options = shuffle([q.answer, ...wrong], ctx.rng);
        const btns = options.map((o) =>
          q.text
            ? Object.assign(el('button', { class: 'card answer', lang: 'hi' }, [el('span', { class: 'word-text', text: o })]), { value: o })
            : Object.assign(ctx.wordCard(ctx.word(o)), { item: ctx.word(o), value: o }),
        );
        ctx.stage.replaceChildren(
          el('div', { class: 'story-question' }, lines(q).map((t) => el('p', { class: `story-line ${t.lang}`, lang: t.lang, text: t.text }))),
          el('div', { class: `choices${q.text ? ' answers' : ''}` }, btns),
        );
        const qlang = story.lang === 'en' ? 'en' : 'hi';
        let answered = false;
        // little ones hear the answers too (picture names or the written answers), one by one
        const readAnswers = () =>
          readChoices(ctx, btns, (b) => (q.text ? [{ text: b.value, lang: qlang }] : [{ text: b.item[langs[0]], lang: langs[0], clipKey: `${b.item.id}_${langs[0]}` }]));
        const askOnly = () => ctx.playSegs(langs.flatMap((l, k) => [...(k ? [{ pause: 200 }] : []), { text: q[l], lang: l, clipKey: `story-${story.id}-q${i + 1}_${l}` }]));
        const ask = async () => {
          await askOnly();
          if (ctx.alive() && !answered && youngReader(ctx)) await readAnswers();
        };
        ctx.setRepeat(ask);
        ask();
        const right = await choose(btns, (b) => b.value === q.answer, {
          ctx,
          onWrong: (b) => (q.text ? ctx.sayText(b.value, qlang) : ctx.say('thisIs', b.item)),
        });
        answered = true;
        // who / what / why: first-try answers by type, for the parent area (roadmap 3.4)
        ctx.comprehend?.(questionType(q), right.firstTry);
        await cheer(ctx, right);
        if (q.text) await ctx.sayText(q.answer, qlang);
        else await ctx.sayAnswer(right.item);
      },
      { offset: story.pages.length, total },
    );
    if (!ok) return;

    // ---- tell it back: the child retells the story in their own words (if a grown-up turned it on) ----
    if (ctx.settings.retell && story.kind !== 'poem' && typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      await tellItBack(ctx, story);
      if (!ctx.alive()) return;
    }

    // ---- the moral (सीख), for folktales that have one ----
    if (story.moral) {
      const done = el('button', { class: 'round-btn big go', 'aria-label': 'Done', html: ICONS.check });
      const card = el('div', { class: 'story-moral' }, [
        el('div', { class: 'moral-badge', html: ICONS.sparkle }),
        el('div', { class: 'moral-head' }, [el('span', { class: 'hi', lang: 'hi', text: 'सीख' }), el('span', { class: 'en', text: 'The lesson' })]),
        ...lines(story.moral).map((t) => el('p', { class: `story-line ${t.lang}`, lang: t.lang, text: t.text })),
      ]);
      ctx.stage.replaceChildren(card, done);
      ctx.sfx.sparkle();
      const read = async () => {
        await ctx.playSegs(langs.flatMap((l, k) => [...(k ? [{ pause: 200 }] : []), { text: story.moral[l], lang: l, clipKey: `story-${story.id}-moral_${l}` }]));
        done.classList.add('ready');
      };
      ctx.setRepeat(read);
      read();
      await waitTap(done);
      if (!ctx.alive()) return;
    }
    // the results screen offers the grown-up this story's talk-together prompts
    ctx.markStory?.(story.id);
    ctx.complete();
  },
};

// Swipe a page to the left to turn it, like a book (a tap on a word still works).
// A long page on a small phone (Grades 7–8 prose on a 360 × 640 screen) is taller than the stage, so the
// stage scrolls. While the page is read, the word being read stays in sight, a third of the way up from
// the bottom (clear of the guide in the corner); when the reading ends, so does the Next button.
function keepInView(node) {
  const box = node?.closest('.stage');
  if (!box || box.scrollHeight <= box.clientHeight + 1) return;
  const r = node.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const dy = r.bottom > b.bottom - 12 ? r.bottom - b.bottom + b.height / 3 : r.top < b.top + 12 ? r.top - b.top - 24 : 0;
  if (dy) box.scrollBy({ top: dy, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function swipeToTurn(card, next) {
  let x0 = null;
  let y0 = 0;
  card.addEventListener('pointerdown', (e) => {
    x0 = e.clientX;
    y0 = e.clientY;
  });
  card.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    x0 = null;
    if (dx < -60 && Math.abs(dy) < Math.abs(dx) * 0.6) next.click();
  });
  card.addEventListener('pointercancel', () => (x0 = null));
}

// A page's moving scene. play() starts it (again) with its sound, and waits a moment so the sound
// is heard before the reading starts.
// A calm scene (Grades 3 and 4, roadmap 1.6) plays its movement through and settles, without a sound.
// A best-loved story's own backdrop (roadmap 3.1) stands behind its daytime scenes.
function stageScene(ctx, page, calm = false, backdrop = null) {
  const own = !!backdrop;
  const scene = el('button', {
    class: `pic ${sceneClass(page.act)}${speaks(page) ? ' talks' : ''}${calm ? ' calm' : ''}${own ? ' has-backdrop' : ''}`,
    ...(own ? { style: { backgroundImage: backdrop } } : {}),
    'aria-label': 'Play the picture again',
    html: sceneHtml(page.act, page.word, (id) => ctx.picture(ctx.word(id))),
  });
  const sound = calm ? null : sceneSound(page.act);
  scene.play = async () => {
    scene.classList.remove('play');
    void scene.offsetWidth; // restart the CSS animations
    scene.classList.add('play');
    if (sound && ctx.sfx[sound]) {
      ctx.sfx[sound]();
      await sleep(150);
    }
  };
  scene.addEventListener('click', () => scene.play());
  return scene;
}

// Read-along: light up each word as it is spoken. The voice pack's recordings have each word's start
// worked out when the pack was made (voices/words.json), so the light follows the voice exactly; voices
// that report word boundaries drive it too; otherwise (and for family recordings) the timing is
// estimated from word length.
let timesTable = null;
function readAlong(lineEls, page, langs, rate, onLight = null) {
  const lines = langs.map((l, i) => {
    const text = page[l];
    let at = 0;
    const words = [...lineEls[i].querySelectorAll('.story-word')].map((btn) => {
      const start = text.indexOf(btn.textContent, at);
      at = start >= 0 ? start + btn.textContent.length : at;
      return { btn, start: Math.max(0, start), end: at };
    });
    return { lang: l, text, words };
  });
  let current = null;
  let timer = 0;
  let exact = false;
  const light = (w) => {
    for (const l of lines) for (const x of l.words) x.btn.classList.toggle('now', x === w);
    if (w) keepInView(w.btn);
    onLight?.(w);
  };
  // without timing from the voice: an estimate per word
  const estimate = (line, k = 0) => {
    if (exact || !line.words[k]) return;
    light(line.words[k]);
    const ms = (180 + 70 * line.words[k].btn.textContent.length) / rate;
    timer = setTimeout(() => estimate(line, k + 1), ms);
  };
  // a recording: each word gets its share of the recording's real length
  const timed = (line, ms) => {
    const weights = line.words.map((w) => w.btn.textContent.length + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let k = 0;
    const step = () => {
      if (exact || !line.words[k]) return light(null);
      light(line.words[k]);
      timer = setTimeout(step, (ms * weights[k++]) / total);
    };
    step();
  };
  // the caption comes as a line is about to be said; the highlight waits for the voice to start
  const onCaption = (e) => {
    clearTimeout(timer);
    light(null);
    current = lines.find((l) => l.text === e.detail.text) || null;
    exact = false;
    if (current) timer = setTimeout(() => estimate(current), 1500); // no word from the voice: guess
  };
  // a pack recording with its word timings: each word lights at its own moment
  const exactly = (line, ms, starts, t0 = performance.now()) => {
    exact = true;
    let k = 0;
    const step = () => {
      if (!line.words[k]) return;
      light(line.words[k]);
      k++;
      if (line.words[k]) timer = setTimeout(step, Math.max(0, starts[k] * ms - (performance.now() - t0)));
    };
    timer = setTimeout(step, Math.max(0, starts[0] * ms - (performance.now() - t0)));
  };
  const onVoice = async (e) => {
    if (!current || e.detail.text !== current.text) return;
    clearTimeout(timer);
    const line = current;
    const t0 = performance.now();
    // a pack recording: its timings (still loading on a slow device? wait a moment for them)
    if (e.detail.pack && !timesTable) await Promise.race([loadWordTimes().then((t) => (timesTable = t)), sleep(400)]).catch(() => {});
    if (line !== current) return;
    const starts = e.detail.pack && e.detail.ms ? timesFor(timesTable, e.detail.pack, current.words.length) : null;
    if (starts) exactly(current, e.detail.ms, starts, t0);
    else if (e.detail.ms) timed(current, e.detail.ms);
    else estimate(current);
  };
  const onWord = (e) => {
    if (!current || e.detail.text !== current.text) return;
    exact = true;
    clearTimeout(timer);
    light(current.words.find((w) => e.detail.charIndex >= w.start && e.detail.charIndex < w.end + 1));
  };
  window.addEventListener('vt-caption', onCaption);
  window.addEventListener('vt-voice', onVoice);
  window.addEventListener('vt-word', onWord);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('vt-caption', onCaption);
    window.removeEventListener('vt-voice', onVoice);
    window.removeEventListener('vt-word', onWord);
    light(null);
  };
}

// Retelling a story in your own words is one of the best checks of understanding (and great
// speaking practice). The pictures help as prompts. The recording stays on this device.
const STORY_BADGE = {
  true: { hi: 'सच्ची कहानी', en: 'A true story' },
  info: { hi: 'जानो कैसे', en: 'How it works' },
  // kinds of writing to read in Grades 7–8 (roadmap 9.12)
  diary: { hi: 'डायरी', en: 'A diary' },
  letter: { hi: 'चिट्ठी', en: 'A letter' },
  news: { hi: 'ख़बर', en: 'A news report' },
};

// शब्द-भंडार: the story's hard words with their meanings (roadmap 9.12). Tapping one says it and its meaning
// (recorded, like every line the app says); the speaker button reads them all. Resolves false if the lesson ends.
async function glossaryCard(ctx, words) {
  const items = words.map((w) => {
    const li = el('li', { tabindex: '0', role: 'button' }, [el('b', { lang: 'hi', text: w.hi }), el('span', { lang: 'hi', text: w.mean }), w.en ? el('small', { text: w.en }) : '']);
    const say = () => (bounce(li), ctx.sayText(glossLine(w), 'hi'));
    li.addEventListener('click', say);
    li.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), say()));
    return li;
  });
  const next = el('button', { class: 'round-btn big go next-page ready', 'aria-label': 'Next', html: ICONS.next });
  ctx.stage.replaceChildren(
    el('section', { class: 'comic-words story-words' }, [el('h2', {}, [el('span', { lang: 'hi', text: 'शब्द-भंडार' }), el('small', { text: 'Words from this story' })]), el('ul', {}, items)]),
    next,
  );
  ctx.setRepeat(async () => {
    for (const [i, w] of words.entries()) {
      if (!ctx.alive()) return;
      items[i].classList.add('reading');
      await ctx.playSegs([{ text: glossLine(w), lang: 'hi' }]);
      items[i].classList.remove('reading');
    }
  });
  await waitTap(next);
  ctx.stop?.();
  return ctx.alive();
}

// ---- read it aloud and hear yourself (roadmap 1.5) ----
// On a page the child reads alone: the red button records them reading it, then plays them back, then the
// narrator, so they hear the difference. The latest recording of each page is kept on this device only
// (Grown-ups › Progress lists them and can delete them). No speech recognition: fluency comes from listening.
export const readAloudKey = (profileId, storyId, page) => `readaloud:${profileId}:${storyId}:${page}`;
export function canReadAloud() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}
function readBack(ctx, story, n, narration) {
  if (!canReadAloud()) return null;
  const key = readAloudKey(ctx.profileId, story.id, n);
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M8 21h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const mic = el('button', { class: 'round-btn rb-mic', 'aria-label': 'Record me reading this page', html: MIC });
  const me = el('button', { class: 'bubble rb-play rb-me', disabled: true }, [el('b', { lang: 'hi', text: 'मेरी आवाज़' }), el('small', { text: 'Me' })]);
  const them = el('button', { class: 'bubble rb-play rb-them' }, [el('b', { lang: 'hi', text: 'कहानी की आवाज़' }), el('small', { text: 'Narrator' })]);
  const status = el('span', { class: 'rb-status', 'aria-live': 'polite' }, [el('b', { lang: 'hi', text: 'पढ़कर सुनाओ' }), el('small', { text: 'Read it out loud' })]);
  const node = el('div', { class: 'read-back' }, [mic, status, me, them]);
  let rec = null;
  let audio = null;
  let timer = 0;
  let url = null;
  const say = (hi, en) => status.replaceChildren(el('b', { lang: 'hi', text: hi }), el('small', { text: en }));
  const stopAudio = () => {
    audio?.pause();
    audio = null;
    ctx.stop?.();
  };
  const playMine = () =>
    new Promise((resolve) => {
      if (!url) return resolve();
      stopAudio();
      audio = new Audio(url);
      audio.onended = audio.onerror = resolve;
      audio.play().catch(resolve);
    });
  const show = async (blob) => {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    me.disabled = false;
    node.classList.add('has');
    say('पहले तुम, फिर कहानी वाली आवाज़', 'You first, then the narrator');
    // the child's reading, then the narrator's: side by side
    await playMine();
    if (node.isConnected && audio !== null) await ctx.playSegs(narration());
  };
  clips
    .get(key)
    .then((b) => b && node.isConnected && ((url = URL.createObjectURL(b)), (me.disabled = false), node.classList.add('has')))
    .catch(() => {});
  const stopRec = () => rec && rec.state === 'recording' && rec.stop();
  mic.addEventListener('click', async () => {
    if (rec && rec.state === 'recording') return stopRec();
    stopAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        clearTimeout(timer);
        stream.getTracks().forEach((t) => t.stop());
        mic.classList.remove('on');
        node.classList.remove('recording');
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (!blob.size || !node.isConnected) return;
        await clips.put(key, blob).catch(() => {});
        show(blob);
      };
      rec.start();
      mic.classList.add('on');
      node.classList.add('recording');
      say('सुन रहे हैं… रुकने के लिए फिर दबाओ', 'Listening… tap again to stop');
      timer = setTimeout(stopRec, 45000);
    } catch {
      say('माइक नहीं चल रहा', 'The microphone is not available');
    }
  });
  me.addEventListener('click', () => playMine());
  them.addEventListener('click', () => (stopAudio(), ctx.playSegs(narration())));
  return {
    node,
    stop() {
      stopRec();
      audio?.pause();
      if (url) URL.revokeObjectURL(url);
    },
  };
}

async function tellItBack(ctx, story) {
  const key = `retell:${ctx.profileId}:${story.id}`;
  const strip = el('div', { class: 'retell-strip' }, story.pages.map((p) => el('span', { class: 'pic', html: ctx.picture(ctx.word(p.word)) })));
  const mic = el('button', { class: 'round-btn big retell-mic', 'aria-label': 'Record', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M8 21h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' });
  const done = el('button', { class: 'round-btn big go', 'aria-label': 'Done', html: ICONS.check });
  const skip = el('button', { class: 'bubble ghost retell-skip', text: 'Skip · छोड़ो' });
  const status = el('p', { class: 'retell-status' });
  ctx.stage.replaceChildren(
    el('div', { class: 'retell-card' }, [
      el('p', { class: 'story-line hi', lang: 'hi', text: 'अब तुम कहानी सुनाओ!' }),
      el('p', { class: 'story-line en', text: 'Now you tell the story!' }),
      strip,
      status,
    ]),
    el('div', { class: 'retell-actions' }, [skip, mic, done]),
  );
  const prompt = () => ctx.sayLines({ hi: 'अब तुम कहानी सुनाओ! लाल बटन दबाओ और बोलो।', en: 'Now you tell the story! Press the red button and talk.' });
  ctx.setRepeat(prompt);
  prompt();
  let rec = null;
  let stopTimer = 0;
  const stopRec = () => rec && rec.state === 'recording' && rec.stop();
  mic.addEventListener('click', async () => {
    if (rec && rec.state === 'recording') return stopRec();
    ctx.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        clearTimeout(stopTimer);
        stream.getTracks().forEach((t) => t.stop());
        mic.classList.remove('on');
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        await clips.put(key, blob).catch(() => {});
        status.textContent = 'Saved! Tap ✓ to finish, or record again.';
        const a = new Audio(URL.createObjectURL(blob));
        a.play().catch(() => {});
      };
      rec.start();
      mic.classList.add('on');
      status.textContent = 'Listening… tap the button again to stop.';
      stopTimer = setTimeout(stopRec, 90000);
    } catch {
      status.textContent = 'The microphone is not available. A grown-up can allow it in the browser.';
    }
  });
  await Promise.race([waitTap(done), waitTap(skip)]);
  stopRec();
  ctx.sfx.pop();
}
