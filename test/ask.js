// node test/ask.js [card] [who] [keep] [look] : "You stopped at 41:10": when it asks, when not, and what becomes of the old place.
// node test/ask.js time <config of another version> : until the picture of a begun video, here and there, by turns. Not in all.js.
const { Player, bar_places, sleep, stopAll, suite, make, idle, page, shows, patch, config, fixed_scale, IDLE, EXE, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), http = require('http'), { spawnSync, execFileSync } = require('child_process');
const t = suite(), since = Date.now(), V = path.join(OUT, 'ask-videos'), given = process.argv.slice(2), PLACE = 2470, HOUR = 3600;
// An hour of two pictures a second, with two sounds and a subtitle beside it.
function long(name) {
  const f = path.join(V, name), made = path.join(OUT, 'made-hour.mkv');
  if (!fs.existsSync(made)) {
    const own = made + '.' + process.pid;
    execFileSync(EXE, ['--no-config', '--msg-level=all=error', `av://lavfi:testsrc2=s=640x360:r=2:d=${HOUR}`, '--audio-file=av://lavfi:sine=f=300:r=8000:d=' + HOUR, '--ovc=mpeg4', '--ovcopts=g=10', '--oac=aac', '--o=' + own, '--of=matroska'], { stdio: 'inherit' });
    if (fs.existsSync(made)) fs.rmSync(own); else fs.renameSync(own, made);
  }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (!fs.existsSync(f)) fs.copyFileSync(made, f);
  fs.writeFileSync(f.replace(/\.\w+$/, '.srt'), '1\n00:00:00,000 --> 01:00:00,000\nWords\n');
  return f;
}
const A = long('films/Night Film (2010).mkv'), B = long('films/Other Film (2012).mkv'), E = n => long(`Night Train/Night.Train.S01E0${n}.mkv`);
const entry = (f, pos = PLACE, more) => ({ path: f, length: HOUR, pos, time: Math.floor(Date.now() / 1000) - 99, ...more });
// A config in which these videos were begun.
const begun = (name, ...items) => { const c = make(name); c.write('history.json', { items: items.map(i => typeof i === 'string' ? entry(i) : i) }); return c; };
const place = (c, f) => { const e = c.read('history.json').items.find(e => e.path === f); return e && (e.done ? 'done' : Math.round(e.pos)); };
const start = (c, f, ...more) => Player.start(c.dir, [...IDLE, f, '--msg-level=cplayer=trace', ...more]);
const loaded = (p, f) => p.until(async () => await p.get('path') === f && await p.get('time-pos') != null && await p.get('vo-configured'), path.basename(f) + ' to open');
const card = async p => { await p.until(async () => (await p.report()).open === 'ask', 'the card'); return p.report(); };
const state = async p => [(await p.report()).open, await p.get('pause')];
const near = (a, b, by = 6) => a != null && Math.abs(a - b) <= by;
const said = p => (p.log.match(/show-text[^\n]*as in the last episode/g) || []).length;
const kill = async p => { spawnSync('taskkill', ['/pid', String(p.child.pid), '/t', '/f']); await p.gone; };
const guard = (...a) => t.guard(...a);
// It opened without a question: it plays, near to this place.
async function plain(p, f, at, what) {
  await loaded(p, f); await p.settled(); await sleep(150);
  t.same(await state(p), ['', false], what + ': no question, it plays'); const now = await p.get('time-pos'); t.ok(near(now, at), `${what}: at ${at}, not ${now}`);
}
async function asks(p, f, what) {
  await loaded(p, f); await card(p); t.same(await state(p), ['ask', true], what + ': it asks'); const now = await p.get('time-pos'); t.ok(near(now, PLACE, 1), `${what}: at the old place, not ${now}`);
}
const gone = (p, paused, what) => t.soon(() => state(p), ['', paused], what);

const PARTS = {
  async card() {
    await guard('the card', async () => {
      const c = begun('ask-card', A), p = await start(c, A); await asks(p, A, 'from Explorer');
      const r = await card(p), [go, over] = ['ask:go', 'ask:over'].map(id => r.hits.find(h => h.id === id));
      t.ok(r.text.includes('You stopped at 41:10') && r.text.includes('Continue') && r.text.includes('Start over'), 'its words: ' + r.text.slice(-300)); t.ok(go.x < over.x && go.y === over.y, 'Continue is first');
      await sleep(3000); t.same([...await state(p), place(c, A)], ['ask', true, PLACE], 'it waits, and the place stays'); t.ok(near(await p.get('time-pos'), PLACE, 1), 'and does not move');
      const again = async () => { await p.send('stop'); await p.until(() => p.get('idle-active'), 'idle'); c.write('history.json', { items: [entry(A)] }); await page(p, 'history'); await p.send('loadfile', A); await asks(p, A, 'again'); };
      for (const [what, act] of [['Enter', () => p.key('ENTER')], ['Space', () => p.key('SPACE')], ['Esc', () => p.key('ESC')], ['the button', () => p.click('ask:go')], ['the play button', () => p.set('pause', false)],
        ['a click on the picture', async () => { await p.send('mouse', 300, 200); await p.key('MBTN_LEFT'); }]]) {
        await act(); await gone(p, false, what + ': it goes on'); t.ok(near(await p.get('time-pos'), PLACE), what + ': from there: ' + await p.get('time-pos')); await again();
      }
      for (const [what, act] of [['Start over', () => p.click('ask:over')], ['Tab and Enter', async () => { await p.key('TAB'); await p.key('ENTER'); }], ['Tab and Space', async () => { await p.key('TAB'); await p.key('SPACE'); }]]) {
        await act(); await gone(p, false, what + ': it plays'); await t.soon(async () => await p.get('time-pos') < 6, true, what + ': from the beginning'); await again();
      }
      await p.key('TAB'); await p.key('TAB'); await p.key('ENTER'); await gone(p, false, 'Tab twice and Enter'); t.ok(near(await p.get('time-pos'), PLACE), 'is Continue'); await again();
      await p.point('ask:over'); await p.key('ENTER'); await gone(p, false, 'Enter while the pointer lies on Start over'); t.ok(near(await p.get('time-pos'), PLACE), 'is Continue'); await again();
      await p.key('RIGHT'); await gone(p, false, 'a seek key'); t.ok(near(await p.get('time-pos'), PLACE + 5), 'moves: ' + await p.get('time-pos')); await again();
      await p.send('seek', 25, 'absolute-percent'); await gone(p, false, 'moving the bar'); t.ok(near(await p.get('time-pos'), 900, 12), 'plays there'); await again();
      await p.send('seek', 100, 'absolute-percent'); await p.until(async () => (await p.report()).open !== 'ask', 'the card to go'); t.ok((await state(p))[0] !== 'ask', 'moving to the very end'); await p.stop();
      t.same(p.log.split('\n').filter(l => /^\[home\]|traceback/.test(l)), [], 'no errors');
    });
    await guard('the bar itself', async () => {
      const c = begun('ask-bar', A); bar_places(c.dir); let p;
      for (const [what, moves] of [['a click', []], ['a click that trembles', [1]], ['dragging', [10, 20, 30, 40, 50, 60]]]) {
        c.write('history.json', { items: [entry(A)] }); p = await start(c, A); await card(p); await p.send('script-message-to', 'modernz', 'osc-visibility', 'always', 'no-osd');
        const bar = await p.until(async () => { await p.send('script-message-to', 'modernz', 'bar-places'); await sleep(50); return ((await p.get('user-data/places')) || {}).seekbar; }, 'the bar');
        const x = Math.round(bar.x + bar.w * 0.3), y = Math.round(bar.y + bar.h / 2);
        await p.send('mouse', x, y); await sleep(60); await p.send('keydown', 'MBTN_LEFT'); for (const m of moves) { await p.send('mouse', x + m, y); await sleep(moves.length > 1 ? 40 : 0); } await sleep(120); await p.send('keyup', 'MBTN_LEFT');
        await sleep(300); await gone(p, false, what + ' on the bar: it plays'); t.ok(near(await p.get('time-pos'), HOUR * 0.3, 220), what + ': there: ' + await p.get('time-pos')); await p.stop();
      }
    });
    await guard('one card at a time', async () => {
      const c = begun('ask-one', A), p = await start(c, A); await card(p);
      await page(p, 'settings'); t.same((await p.report()).open, 'page', 'a page hides it'); await p.key('F2'); await t.soon(() => state(p), ['ask', true], 'back when the page has gone, still waiting');
      await p.send('script-message-to', 'home', 'list', 'playlist'); await p.until(async () => /menu/.test((await p.report()).open), 'the menu'); await p.key('ESC'); await t.soon(() => state(p), ['ask', true], 'and after the menu');
      await p.key('F2'); await p.until(async () => (await p.report()).open === 'page', 'the page'); await p.send('loadfile', A); await sleep(300); await asks(p, A, 'opened once more under a page, not answered yet'); await page(p, 'folder'); await p.key('ESC'); await p.until(async () => (await p.report()).open === 'ask', 'the card again'); await p.key('ENTER'); await gone(p, false, 'then it goes on');
    });
  },
  async who() {
    await guard('opened by the person', async () => {
      const c = begun('ask-open', A, E(1), E(2)); c.write('settings.json', { folder: path.dirname(A) });
      patch(c.dir, 'scripts/home/files.lua', '    if asking then return end\n', '    do return fn(mp.get_property_native("user-data/chosen")) end\n    if asking then return end\n');
      const p = await start(c, B); await plain(p, B, 0, 'a new video');
      await p.send('loadfile', A); await asks(p, A, 'into an open window, or dropped'); await p.send('loadfile', E(1)); await asks(p, E(1), 'another one, the first not answered'); await p.key('ENTER');
      await p.send('stop'); await shows(p, 'Continue watching'); await p.set('user-data/chosen', A); await p.click('nav:open'); await asks(p, A, 'Open a file');
      await p.send('stop'); await shows(p, 'Continue watching'); await page(p, 'folder'); await p.click('folder:in1'); await asks(p, A, 'a folder list');
      await p.key('ENTER'); await gone(p, false, 'answered'); await p.send('loadfile', A); await sleep(200); await plain(p, A, PLACE, 'playing already, opened once more');
      await p.send('stop'); await shows(p, 'Continue watching'); await p.send('loadfile', A); await asks(p, A, 'once more'); await page(p, 'folder'); await p.click('folder:in1'); await sleep(200); await asks(p, A, 'chosen in the folder, not answered yet');
      await page(p, 'home'); await p.click('home:go1'); await sleep(200); await plain(p, A, PLACE, 'Continue watching instead of an answer');
      await p.send('stop'); await shows(p, 'Continue watching'); await page(p, 'home'); await p.click('home:go1'); await plain(p, A, PLACE, 'Continue watching');
      await p.send('stop'); await shows(p, 'Continue watching'); await page(p, 'history'); await p.click('history:1'); await plain(p, A, PLACE, 'History'); await p.stop();
    });
    await guard('lists', async () => {
      const c = begun('ask-lists', E(1), E(2), E(3)); let p = await start(c, E(1)); await asks(p, E(1), 'the first'); await p.key('ENTER'); await p.until(async () => await p.get('playlist-count') === 3, 'the folder');
      await p.send('playlist-next'); await plain(p, E(2), PLACE, 'the next episode'); await p.send('playlist-prev'); await loaded(p, E(1)); await p.settled(); t.same((await state(p))[0], '', 'the one before'); await p.stop();
      p = await start(begun('ask-list', A, B), A, B); await asks(p, A, 'the first of several'); await p.key('ENTER'); await p.send('playlist-next'); await plain(p, B, PLACE, 'the second'); await p.stop();
      const d = begun('ask-card-next', E(2)); fs.rmSync(path.join(d.dir, 'scripts/autoload.lua')); p = await start(d, E(1)); await loaded(p, E(1)); await p.send('seek', HOUR - 1, 'absolute', 'exact');
      await p.until(async () => (await p.report()).open === 'next', 'the next-video card'); await p.key('ENTER'); await plain(p, E(2), PLACE, 'the card for the next video');
    });
    await guard('no question', async () => {
      const c = begun('ask-none', entry(A, 0, { done: true }), entry(B, 10), E(1)); let p = await start(c, A); await plain(p, A, 0, 'watched to the end'); await p.stop();
      p = await start(c, B); await plain(p, B, 10, 'only a glance'); await p.stop();
      p = await start(c, E(1), '--start=100'); await plain(p, E(1), 100, '--start'); await p.stop();
      const off = begun('ask-off', A); off.write('settings.json', { resume: false }); p = await start(off, A); await plain(p, A, 0, 'the setting off'); await p.stop();
      const song = path.join(V, 'music/song.mka'), odd = path.join(V, 'odd/song.mkv'), pic = path.join(V, 'pics/one.png');
      if (!fs.existsSync(song)) for (const f of [song, odd]) { fs.mkdirSync(path.dirname(f), { recursive: true }); execFileSync(EXE, ['--no-config', '--msg-level=all=error', 'av://lavfi:sine=f=300:d=600', '--oac=aac', '--of=matroska', '--o=' + f]); }
      if (!fs.existsSync(pic)) { fs.mkdirSync(path.dirname(pic), { recursive: true }); execFileSync(EXE, ['--no-config', '--msg-level=all=error', 'av://lavfi:testsrc2=s=64x64:r=1:d=1', '--frames=1', '--ovc=png', '--of=image2', '--o=' + pic]); }
      const m = begun('ask-music', { ...entry(song, 300), length: 600 }, { ...entry(odd, 300), length: 600 }, { ...entry(pic, 0.5), length: 1 });
      for (const f of [song, odd]) { p = await Player.start(m.dir, [f, '--force-window=yes']); await p.until(async () => await p.get('time-pos') > 299, 'music'); await p.settled(); t.same(await state(p), ['', false], 'music: ' + path.basename(f)); await p.stop(); }
      p = await Player.start(m.dir, [pic]); await p.until(() => p.get('vo-configured'), 'the picture'); await sleep(300); t.same((await state(p))[0], '', 'a picture'); await p.stop();
    });
    await guard('a stream', async () => {
      const n = fs.statSync(A).size, server = http.createServer((q, a) => { const from = +(/bytes=(\d+)/.exec(q.headers.range || '') || [0, 0])[1]; a.writeHead(q.headers.range ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': n - from, 'Content-Range': `bytes ${from}-${n - 1}/${n}` }); q.method === 'HEAD' ? a.end() : fs.createReadStream(A, { start: from }).pipe(a); });
      await new Promise(r => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}/film.mkv`;
      try { const c = begun('ask-stream', url), p = await start(c, url); await asks(p, url, 'a stream'); await p.click('ask:over'); await gone(p, false, 'started over'); await t.soon(async () => await p.get('time-pos') < 6, true, 'from the beginning'); await p.stop(); }
      finally { server.close(); server.closeAllConnections(); }
    });
  },
  async keep() {
    await guard('the old place', async () => {
      const c = begun('ask-keep', A); let p = await start(c, A); await card(p); await p.stop(); t.same(place(c, A), PLACE, 'closed with the card open');
      p = await start(c, A); await asks(p, A, 'then it asks again'); await sleep(2500); await kill(p); t.same(place(c, A), PLACE, 'killed with the card open');
      p = await start(c, A); await card(p); await p.send('script-message-to', 'home', 'home'); await shows(p, 'Continue watching'); t.same(place(c, A), PLACE, 'Home with the card open'); await p.stop();
      p = await start(c, A); await card(p); await p.click('ask:over'); await gone(p, false, 'over'); await sleep(3000); t.same(place(c, A), PLACE, 'started over by mistake'); await p.stop(); t.same(place(c, A), PLACE, 'closed at once: the place is still there');
      p = await start(c, A); await asks(p, A, 'opened again'); await p.click('ask:over'); await gone(p, false, 'over'); await p.send('seek', 40, 'absolute', 'exact'); await p.until(async () => await p.get('time-pos') >= 40, 'more than a glance'); await p.stop();
      t.ok(near(place(c, A), 40), 'more than a glance: the new place counts: ' + place(c, A));
      p = await start(c, A); await card(p); await p.key('ENTER'); await p.send('seek', 3000, 'absolute', 'exact'); await p.until(async () => await p.get('time-pos') >= 3000, 'on'); await p.stop(); t.ok(near(place(c, A), 3000), 'Continue: saved as always: ' + place(c, A));
    });
    await guard('--pause', async () => {
      const c = begun('ask-pause', A); for (const [what, act, paused] of [['Continue', p => p.key('ENTER'), true], ['Start over', p => p.click('ask:over'), false], ['the play button', p => p.set('pause', false), false]]) {
        c.write('history.json', { items: [entry(A)] }); const p = await start(c, A, '--pause'); await card(p); await act(p); await gone(p, paused, `--pause, ${what}: ${paused ? 'stays paused' : 'plays'}`); await p.stop();
      }
    });
    await guard('sound, subtitle and timing', async () => {
      const c = begun('ask-sync', E(1), E(2)); let p = await start(c, E(1), '--start=0'); await loaded(p, E(1)); for (let i = 0; i < 5; i++) await p.key('x'); await p.set('mute', true); await p.set('sub-visibility', false); await p.stop();
      for (const what of ['go', 'over']) {
        c.write('history.json', { items: [entry(E(1)), entry(E(2))] }); p = await start(c, E(1)); await card(p); await p.click('ask:' + what); await gone(p, false, what);
        t.same([Math.round(await p.get('sub-delay') * 10), await p.get('sub-visibility')], [5, false], 'the timing and the subtitle of the video come back: ' + what); await p.stop();
        p = await start(c, E(2)); await card(p); await sleep(400); t.same([said(p), Math.round(await p.get('sub-delay') * 10)], [0, 5], 'from the series: nothing said behind the card'); await p.click('ask:' + what); await gone(p, false, what); await t.soon(async () => said(p), 1, 'but after it'); await p.stop();
      }
    });
    await guard('two files quickly', async () => {
      const c = begun('ask-two', A, B), p = await start(c, A); p.send('loadfile', B); await asks(p, B, 'the second'); await p.send('loadfile', A); await p.send('loadfile', B); await p.send('loadfile', E(3));
      await plain(p, E(3), 0, 'a new one after them'); t.same([place(c, A), place(c, B)], [PLACE, PLACE], 'the old places stay'); await p.stop();
    });
    await guard('a damaged history', async () => {
      const c = make('ask-damaged'); c.write('history.json', '{"items":[{"pa'); let p = await start(c, A); await plain(p, A, 0, 'damaged'); await p.stop();
      c.write('history.json', { items: [{ ...entry(A), pos: 'x' }, { path: B, pos: 100 }, 5] }); p = await start(c, A); await plain(p, A, 0, 'a place that is none'); await p.send('loadfile', B); await plain(p, B, 0, 'no length'); await p.stop();
    });
  },
  async look() {
    for (const size of ['960x540', '1280x720', '2560x1440', '420x300']) await guard(size, async () => {
      const c = begun('ask-look', A), p = await Player.start(c.dir, [A], { size }); const r = await card(p); await sleep(300); await p.picture('ask-' + size);
      t.ok(['ask:go', 'ask:over'].every(id => { const h = r.hits.find(h => h.id === id); return h.x >= 0 && h.y >= 0 && h.x + h.w <= r.w * r.s && h.y + h.h <= r.h * r.s; }), 'both buttons are inside ' + size);
      if (size === '1280x720') { await p.key('TAB'); await p.settled(); await p.picture('ask-tab'); }
      await p.click('ask:go'); await gone(p, false, 'a click at ' + size);
    });
  },
  async time() {
    const took = { here: [], there: [] }, there = path.join(OUT, 'ask-time-there'), here = config('ask-time');
    fs.rmSync(there, { recursive: true, force: true }); fs.cpSync(given[1], there, { recursive: true }); fixed_scale(there);
    for (let i = 0; i < 24; i++) for (const [n, dir] of i % 2 ? [['here', here], ['there', there]] : [['there', there], ['here', here]]) {
      fs.mkdirSync(path.join(dir, 'saved'), { recursive: true }); fs.writeFileSync(path.join(dir, 'saved/history.json'), JSON.stringify({ items: [entry(A), entry(B)] })); fs.rmSync(path.join(dir, 'watch_later'), { recursive: true, force: true });
      const p = await Player.start(dir, [A], { wait: false }), shown = f => p.until(async () => await p.get('path') === f && await p.get('time-pos') > 2000 && await p.get('vo-configured'), 'the picture');
      await shown(A); const first = Date.now() - p.began, from = Date.now(); await p.send('loadfile', B); await shown(B); if (i > 3) took[n].push([first, Date.now() - from]); await p.stop();
    }
    const middle = (a, k) => a.map(x => x[k]).sort((x, y) => x - y)[a.length >> 1];
    for (const n of ['there', 'here']) console.log(`  ${n}: ${middle(took[n], 0)} ms from starting mpv to the picture at the old place, ${middle(took[n], 1)} ms from one video to another (middle of ${took[n].length})`);
  },
};
(async () => {
  for (const s of given.length ? given.slice(0, given[0] === 'time' ? 1 : 9) : ['card', 'who', 'keep', 'look']) { await PARTS[s](); await stopAll(); }
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
