// node test/sync.js [own] [series] [who] [store] : what shift (sub-delay) a video's subtitles start with, and what of it is saved when.
// node test/sync.js time <config of another version> : until the first picture, here and there, by turns. Not in all.js: a busy PC says nothing.
const { Player, clip, sleep, stopAll, suite, make, idle, page, plays, patch, config, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), http = require('http'), { spawnSync } = require('child_process');
const t = suite(), since = Date.now(), V = path.join(OUT, 'sync-videos'), given = process.argv.slice(2);
const FILE = 'subtitles.json', HINT = 'as in the last episode';
// A video with a subtitle beside it.
function video(name, { sub = true, secs = 20 } = {}) {
  const f = clip(path.join(V, name), { secs });
  if (sub) fs.writeFileSync(f.replace(/\.\w+$/, '.srt'), '1\n00:00:00,000 --> 00:00:19,000\nWords\n');
  return f;
}
const A = video('one/Night Film (2010).mkv'), B = video('one/Other Film (2012).mkv');
const E = n => video(`Night Train/Night.Train.S01E0${n}.mkv`);
const delay = async p => Math.round(await p.get('sub-delay') * 1000) / 1000;
const shift = async (p, steps) => { for (let i = 0; i < Math.abs(steps); i++) p.send('keypress', steps > 0 ? 'x' : 'z'); await p.settled(); };
const at = (p, f) => p.until(async () => await p.get('path') === f && await p.get('time-pos') > 0, path.basename(f));
const to = async (p, f) => { await p.send('loadfile', f); await at(p, f); };
const home = async p => { await p.send('script-message-to', 'home', 'home'); await p.until(async () => await p.get('idle-active') && (await p.report()).open === 'page', 'Home'); };
// From the beginning: whether a begun video asks to go on is test/ask.js's business.
const start = async (c, f, ...more) => { const p = await Player.start(c.dir, [f, '--start=0', '--loop-file=inf', '--msg-level=cplayer=trace', '--input-key-fifo-size=100', ...more]); await at(p, f); return p; };
const kill = async p => { spawnSync('taskkill', ['/pid', String(p.child.pid), '/t', '/f']); await p.gone; };
const kept = c => fs.existsSync(c.file(FILE)) ? c.read(FILE).items.map(e => [path.basename(e.path), e.delay]) : [];
const said = p => (p.log.match(/show-text[^\n]*Subtitles [^\n"]*/g) || []).map(s => s.replace(/^.*(Subtitles )/, '$1').replace(/".*$/, ''));
const check = async (p, want, what) => t.same(await delay(p), want, what);
// Starts mpv on f, looks at the shift, and closes it.
const opens = async (c, f, want, what, ...more) => { const p = await start(c, f, ...more); await check(p, want, what); await p.stop(); return p; };
const guard = (...a) => t.guard(...a);

const PARTS = {
  async own() {
    await guard('killed', async () => {
      const c = make('sync-kill'); let p = await start(c, A);
      await shift(p, 15); t.same(kept(c), [], 'not written with every step'); await sleep(3000);
      t.same(kept(c), [['Night Film (2010).mkv', 1.5]], 'written about 2 s after the last step'); await kill(p);
      p = await opens(c, A, 1.5, 'killed 3 s after a change: it is still there');
      t.same(said(p), [], 'no message for a timing of its own');
    });
    await guard('a key as soon as the picture is there', async () => {
      const c = make('sync-early'); // while the script is still busy
      patch(c.dir, 'scripts/home/sync.lua', 'mp.register_event("file-loaded", function()', 'mp.register_event("file-loaded", function()\n    local t = mp.get_time() + 0.4; while mp.get_time() < t do end');
      const p = await Player.start(c.dir, [A, '--start=0', '--loop-file=inf']); await at(p, A); await p.send('keypress', 'x');
      await t.soon(() => kept(c), [['Night Film (2010).mkv', 0.1]], 'is saved as well', 6000);
    });
    await guard('leaving at once', async () => {
      const c = make('sync-leave'); let p = await start(c, A); await shift(p, 3); await p.stop();
      p = await start(c, A); await check(p, 0.3, 'quit within 2 s'); await shift(p, 2); await home(p); t.same(kept(c), [['Night Film (2010).mkv', 0.5]], 'Home within 2 s: written');
      await to(p, B); await check(p, 0, 'another film in the same window'); await shift(p, -4); await to(p, A);
      await check(p, 0.5, 'back to the first'); t.same(kept(c), [['Other Film (2012).mkv', -0.4], ['Night Film (2010).mkv', 0.5]], 'next within 2 s: written'); await p.stop();
      await opens(c, B, -0.4, 'after a restart');
    });
    await guard('no leak', async () => {
      const c = make('sync-leak'), p = await start(c, A);
      await shift(p, 15); await p.set('sub-speed', 1.2); await p.set('secondary-sub-delay', 0.7); await to(p, B);
      t.same([await delay(p), await p.get('sub-speed')], [0, 1], 'an unrelated video starts at 0, and at the usual speed');
      t.same(Math.round(await p.get('secondary-sub-delay') * 10), 7, 'the second subtitle is left alone, as before');
      await sleep(2500); t.same(kept(c), [['Night Film (2010).mkv', 1.5]], 'and nothing is saved for it'); await p.stop();
      const q = await start(c, A); await check(q, 1.5, 'its own again'); await to(q, B); await check(q, 0, 'what was saved does not leak either'); await q.stop();
    });
    await guard('its last step taken back', async () => {
      const c = make('sync-zero'); let p = await start(c, E(1)); await shift(p, 10); await to(p, E(2)); await check(p, 1, 'as the one before');
      await shift(p, -10); await check(p, 0, 'set to 0'); await p.stop();
      t.same(kept(c), [['Night.Train.S01E02.mkv', 0], ['Night.Train.S01E01.mkv', 1]], 'a 0 is saved as well');
      p = await opens(c, E(2), 0, 'its own 0 beats the series'); await opens(c, E(1), 1, 'its own timing beats the series');
      p = await opens(c, E(3), 0, 'the last one that was set counts, also a 0'); t.same(said(p), [], 'no message for that');
    });
  },
  async series() {
    await guard('the next episode', async () => {
      const c = make('sync-series'); let p = await start(c, E(1)); await shift(p, 15);
      await to(p, E(2)); await check(p, 1.5, 'the next one in the same window'); t.same(said(p), ['Subtitles 1.5 s later, ' + HINT], 'it says so');
      await to(p, E(3)); await check(p, 1.5, 'and the one after it, untouched'); await sleep(2500);
      t.same(kept(c), [['Night.Train.S01E01.mkv', 1.5]], 'what the script sets is not saved as set by the person'); await p.stop();
      p = await opens(c, E(4), 1.5, 'after a restart'); p = await start(c, E(2)); await shift(p, -20); await p.stop();
      t.same(kept(c)[0], ['Night.Train.S01E02.mkv', -0.5], 'changed from there: its own');
      p = await opens(c, E(3), -0.5, 'the last one set counts'); t.same(said(p), ['Subtitles 0.5 s earlier, ' + HINT], 'earlier');
      p = await opens(c, E(3), -0.5, 'without a subtitle that is on', '--sid=no'); t.same(said(p), [], 'no message without a subtitle');
      p = await start(c, E(4)); await to(p, A); await check(p, 0, 'a film after an episode'); await to(p, E(4)); await check(p, -0.5, 'an episode again'); await p.stop();
    });
    await guard('names and folders', async () => {
      const c = make('sync-names');
      const set = async (f, steps) => { const p = await start(c, video(f)); const was = await delay(p); await shift(p, steps - Math.round(was * 10)); await p.stop(); };
      const is = async (f, want, what) => opens(c, video(f), want, what + ': ' + f);
      await set('Harbour/Season 1/Harbour S01E08.mkv', 7);
      await is('Harbour/Season 2/Harbour S02E01.mkv', 0.7, 'the next season folder');
      await is('Harbour/Specials/Harbour S00E01.mkv', 0, 'a special');
      await is('Harbour/Specials/Harbour - 01.mkv', 0, 'a special without a season');
      await is('Harbour/Season 1/Harbour - OVA 01.mkv', 0, 'an OVA');
      await is('Harbour/Harbour The Movie (2015).mkv', 0, 'the film of a series');
      await is('Harbour/Season 1/Harbour Movie 01.mkv', 0, 'its films with numbers');
      await is('Elsewhere/Harbour S01E09.mkv', 0, 'the same name in another folder');
      await set('Both/[Grp] Quiet Hill - 01 [1080p].mkv', 4); await set('Both/[Grp] Loud Hill - 01 [1080p].mkv', 9);
      await is('Both/[Grp] Quiet Hill - 02 [1080p].mkv', 0.4, 'two series in one folder'); await is('Both/[Grp] Loud Hill - 02 [1080p].mkv', 0.9, 'two series in one folder');
      await set('Both/Remade (1978) S01E01.mkv', 3); await is('Both/Remade (2003) S01E01.mkv', 0, 'the same name of another year');
      await set('Old Mill/Season 1/01.mkv', 6); await is('Old Mill/Season 1/02.mkv', 0.6, 'numbers in a season folder'); await is('Old Mill/Season 2/01.mkv', 0.6, 'and in the next one');
      await set('Blue Lake/01.mkv', 5); await is('Blue Lake/02.mkv', 0.5, 'numbers alone, in a folder with nothing else');
      video('Mixed/A film (2001).mkv'); await set('Mixed/01.mkv', 5); await is('Mixed/02.mkv', 0, 'numbers alone in a mixed folder');
      await set('Videos/01.mkv', 5); await is('Videos/02.mkv', 0, 'numbers in a folder with a general name'); await set('stuff/01.mkv', 5); await is('stuff/02.mkv', 0, 'numbers in a folder with a general name');
      await set('مسلسل الليل/الليل الحلقة 1.mkv', 8); await is('مسلسل الليل/الليل الحلقة 2.mkv', 0.8, 'an Arabic name');
    });
  },
  async who() {
    await guard('command line', async () => {
      const c = make('sync-given'); let p = await start(c, E(1)); await shift(p, 5); await p.stop();
      p = await start(c, E(1), '--sub-delay=3'); await check(p, 3, '--sub-delay wins over its own'); await sleep(2500); await to(p, E(2)); await check(p, 3, 'and over the series, for that run');
      t.same(said(p), [], 'no message'); await shift(p, 1); await to(p, B); await check(p, 3, 'a change does not leak'); await p.stop();
      t.same(kept(c), [['Night.Train.S01E02.mkv', 3.1], ['Night.Train.S01E01.mkv', 0.5]], 'only the step of the person is saved'); await opens(c, E(1), 0.5, 'the next run is as before');
      p = await start(c, B); await p.send('loadfile', E(1), 'replace', -1, 'sub-delay=2'); await at(p, E(1)); await check(p, 2, 'given for one video only'); await p.stop();
      t.same(kept(c).length, 2, 'that is not saved either');
    });
    await guard('profiles, scripts and resets', async () => {
      const c = make('sync-profile'); fs.appendFileSync(path.join(c.dir, 'mpv.conf'), '\nreset-on-next-file=sub-delay\n[late]\nsub-delay=2.5\n[one-film]\nprofile-cond=filename:find("Other") ~= nil\nprofile-restore=copy\nsub-delay=0.8\n');
      fs.writeFileSync(path.join(c.dir, 'scripts/other.lua'), 'mp.add_hook("on_load", 50, function() if mp.get_property("path"):find("E03") then mp.set_property("sub-delay", 4) end end)');
      let p = await start(c, A); await p.send('apply-profile', 'late'); await check(p, 2.5, 'a profile'); await sleep(2500); await p.stop();
      p = await start(c, B); await check(p, 0.8, 'a profile for this film'); await sleep(2500); await p.stop();
      p = await start(c, E(3)); await check(p, 4, 'another script, while it opens'); await sleep(2500); await p.stop();
      t.same(kept(c), [], 'none of them is saved');
      p = await start(c, A); await p.send('apply-profile', 'late'); await shift(p, 1); await p.stop(); t.same(kept(c), [['Night Film (2010).mkv', 2.6]], 'a step of the person on top of it is');
    });
    await guard('a timing from before', async () => {
      const c = make('sync-old'), later = path.join(c.dir, 'watch_later'), old = fs.cpSync(c.dir, c.dir + '-before', { recursive: true, force: true }) || c.dir + '-before';
      // As the version before wrote it: without this module mpv keeps the shift itself.
      fs.writeFileSync(path.join(old, 'scripts/home/sync.lua'), 'local none = function() end\nreturn { forget = none, clear = none, say = none }');
      for (const f of [E(1), B]) { const p = await Player.start(old, [f, '--loop-file=inf']); await at(p, f); await p.set('sub-delay', 1.5); await p.stop(); }
      fs.rmSync(later, { recursive: true, force: true }); fs.cpSync(path.join(old, 'watch_later'), later, { recursive: true });
      const texts = () => fs.readdirSync(later).map(f => fs.readFileSync(path.join(later, f), 'utf8')).join();
      t.ok(/sub-delay=1\.5/.test(texts()) && !fs.existsSync(c.file(FILE)), 'only mpv knows it');
      let p = await start(c, B); await check(p, 1.5, 'it still counts'); t.same(kept(c), [['Other Film (2012).mkv', 1.5]], 'and is taken over at once');
      await to(p, A); await check(p, 0, 'it does not leak'); await kill(p); await opens(c, B, 1.5, 'and stays, even after a kill');
      p = await start(c, E(1)); await check(p, 1.5, 'an episode'); await shift(p, 2); await p.stop(); await opens(c, E(1), 1.7, 'changed since: the new one counts'); await opens(c, E(2), 1.7, 'also for the next episode');
      t.ok(!/E01|sub-delay=1\.7/.test(texts()), 'mpv itself does not keep it any more');
    });
    await guard('the setting off', async () => {
      const c = make('sync-off'); c.write('settings.json', { resume: false }); let p = await start(c, E(1)); await shift(p, 6); await p.stop();
      await opens(c, E(1), 0.6, 'not going on where one stopped: the timing is kept'); await opens(c, E(2), 0.6, 'and goes on to the next episode');
    });
  },
  async store() {
    await guard('clearing', async () => {
      const c = make('sync-clear'); let p = await start(c, E(1)); await shift(p, 5); await to(p, A); await shift(p, 8); await p.stop();
      const all = () => c.names().filter(n => n.startsWith(FILE)).map(n => fs.readFileSync(c.file(n), 'utf8')).join();
      p = await idle(c.dir); await page(p, 'history'); await p.until(async () => (await p.report()).text.includes('Night.Train'), 'the list');
      await p.click('history:2x'); t.same(kept(c), [['Night Film (2010).mkv', 0.8]], 'one video removed: its timing too'); t.ok(!all().includes('Train'), 'also from the copy kept as .old');
      await to(p, E(1)); await check(p, 0, 'it starts at 0'); await to(p, E(2)); await check(p, 0, 'the shift of a series goes with its last episode'); await shift(p, 3);
      await page(p, 'history'); await p.click('history:clear'); await p.key('ENTER'); await p.until(() => kept(c).length === 0, 'nothing kept'); await sleep(2500); await p.stop();
      t.same(kept(c), [], 'cleared over a video just changed: it stays away'); t.ok(!/mkv/.test(all()), 'also in the .old'); await opens(c, A, 0, 'cleared');
    });
    await guard('damaged', async () => {
      const c = make('sync-damaged'); c.write(FILE, '{"items":[{"pa'); let p = await opens(c, A, 0, 'a damaged file: 0');
      c.write(FILE, { items: [7, { path: 5, delay: 1 }, { path: A }, { path: A, delay: 'x' }, { path: B, delay: 1.1, series: 3 }, { path: E(2), delay: 1e9 }, { delay: 1 }] });
      p = await start(c, B); await check(p, 1.1, 'only what is right counts'); await to(p, A); await check(p, 0, 'the rest does not'); await shift(p, 1); await p.stop();
      t.same(kept(c), [['Night Film (2010).mkv', 0.1], ['Other Film (2012).mkv', 1.1]], 'and is not kept'); t.same(p.log.split('\n').filter(l => /traceback|\[home\].*rror/.test(l)), [], 'no errors');
      c.write(FILE, '[]'); await opens(c, A, 0, 'empty'); c.write(FILE, { items: 'no' }); await opens(c, A, 0, 'no list');
    });
    await guard('two windows', async () => {
      const c = make('sync-two'), p = await start(c, A), q = await start(c, E(1));
      for (let i = 0; i < 5; i++) { await Promise.all([shift(p, 1), shift(q, 2)]); await Promise.all([p, q].map(home)); await Promise.all([to(p, A), to(q, E(1))]); }
      t.same(kept(c).sort(), [['Night Film (2010).mkv', 0.5], ['Night.Train.S01E01.mkv', 1]], 'both are kept'); await to(p, E(2)); await check(p, 1, 'one window knows what the other has set');
      t.same(c.names().filter(n => n.startsWith(FILE)), [FILE, FILE + '.old'], 'nothing half done is left');
    });
    await guard('not more than 500', async () => {
      const c = make('sync-many'); c.write(FILE, { items: Array.from({ length: 500 }, (_, i) => ({ path: `C:\\Videos\\Some Longer Name Of A Series\\Season 1\\Some.Longer.Name.S01E${i}.1080p.WEB.mkv`, delay: 1, series: `c:\\videos\\some longer name of a series|some longer name${i}` })) });
      patch(c.dir, 'scripts/home/sync.lua', 'local sync = {}', 'local sync = {}\nlocal hook = mp.add_hook\nlocal mp = setmetatable({ add_hook = function(n, at, fn) hook(n, at, function() local t = mp.get_time(); fn(); mp.set_property_number("user-data/took", mp.get_property_number("user-data/took", 0) + mp.get_time() - t) end) end }, { __index = mp })');
      const p = await start(c, E(1)); const ms = Number(await p.get('user-data/took')) * 1000; t.ok(ms > 0 && ms < 40, `opening is held up by ${ms.toFixed(1)} ms with a full file`); console.log(`  ${ms.toFixed(1)} ms with a full file`);
      await shift(p, 1); await p.stop(); const items = c.read(FILE).items; t.same([items.length, path.basename(items[0].path), items[499].path.includes('E498.')], [500, 'Night.Train.S01E01.mkv', true], 'the oldest goes');
      t.ok(fs.statSync(c.file(FILE)).size < 150000, 'the file stays small: ' + fs.statSync(c.file(FILE)).size);
    });
    await guard('streams', async () => {
      const c = make('sync-streams'), n = fs.statSync(A).size, server = http.createServer((q, a) => {
        const from = +(/bytes=(\d+)/.exec(q.headers.range || '') || [0, 0])[1];
        a.writeHead(q.headers.range ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': n - from, 'Content-Range': `bytes ${from}-${n - 1}/${n}` });
        q.method === 'HEAD' ? a.end() : fs.createReadStream(A, { start: from }).pipe(a);
      });
      await new Promise(r => server.listen(0, '127.0.0.1', r)); const host = `http://127.0.0.1:${server.address().port}`;
      try {
        const open = host + '/Show S01E01.mkv?from=1'.replace(' ', '%20'), secret = [host + '/a.mkv?token=SECRET', host.replace('//', '//me:SECRET@') + '/a.mkv'];
        const p = await start(c, open); await shift(p, 5); for (const s of secret) { await to(p, s); await check(p, 0, 'a stream with a key starts at 0'); await shift(p, 2); }
        await to(p, open); await check(p, 0.5, 'a stream keeps its timing'); await sleep(2500); await p.stop();
        t.same(c.read(FILE).items.map(e => e.path), [open], 'one with a key is not saved'); t.ok(!c.names().some(f => fs.readFileSync(c.file(f), 'latin1').includes('SECRET')), 'nor written anywhere in saved/');
      } finally { server.close(); server.closeAllConnections(); }
    });
    await guard('nothing to do', async () => {
      const c = make('sync-quiet'), p = await start(c, E(1)); await shift(p, 1); await sleep(2500); const was = fs.statSync(c.file(FILE)).mtimeMs;
      await sleep(4000); t.same(fs.statSync(c.file(FILE)).mtimeMs, was, 'written once'); await to(p, E(2)); await p.stop(); t.same(fs.statSync(c.file(FILE)).mtimeMs, was, 'and not when nothing changed');
    });
  },
  async time() {
    const film = clip(path.join(V, 'one/Night Film (2010).mkv')), took = { here: [], there: [] }, here = config('sync-time'), there = path.join(OUT, 'sync-time-there');
    fs.rmSync(there, { recursive: true, force: true }); fs.cpSync(given[1], there, { recursive: true }); require('./lib').fixed_scale(there);
    for (let i = 0; i < 24; i++) for (const [n, dir] of i % 2 ? [['here', here], ['there', there]] : [['there', there], ['here', here]]) {
      const p = await Player.start(dir, [E(i % 4 + 1)], { wait: false }); await p.until(async () => await p.get('time-pos') > 0, 'the first picture');
      const from = Date.now(); await p.send('loadfile', i % 2 ? film : B); await p.until(async () => (await p.get('path') || '').includes('Film') && await p.get('time-pos') != null && await p.get('vo-configured'), 'the next'); if (i > 3) took[n].push([Date.now() - p.began, Date.now() - from]); await p.stop();
    }
    const middle = (a, k) => a.map(x => x[k]).sort((x, y) => x - y)[a.length >> 1];
    for (const n of ['there', 'here']) console.log(`  ${n}: ${middle(took[n], 0)} ms from starting mpv to the second video, ${middle(took[n], 1)} ms from one to the next (middle of ${took[n].length})`);
  },
};
(async () => {
  for (const s of given.length ? given.slice(0, given[0] === 'time' ? 1 : 9) : ['own', 'series', 'who', 'store']) { await PARTS[s](); await stopAll(); }
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
