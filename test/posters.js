// node test/posters.js [cards] [trouble] [odd] [choose] : posters for folders in a real mpv, with made-up services on this PC.
const { Player, make, idle, page, text, clip, sleep, stopAll, suite, plays, OUT, EXE, patch } = require('./lib');
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), fake = require('./fake-posters');
const t = suite(), since = Date.now(), given = process.argv.slice(2), part = n => !given.length || given.includes(n);
const V = path.join(OUT, 'posters-in-' + (given[0] || 'all'));

// A film of 50 minutes with a picture every 10 s.
function film(file) {
  const plain = path.join(OUT, 'made-film.mkv');
  if (!fs.existsSync(plain)) { execFileSync(EXE, ['--no-config', '--msg-level=all=error', 'av://lavfi:gradients=s=640x360:r=0.1:d=3000:speed=0.02:c0=0x402735:c1=0xd98ab4:x0=0:y0=0:x1=640:y1=360', '--ovc=mpeg4', '--of=matroska', `--o=${plain}.${process.pid}`]); if (!fs.existsSync(plain)) fs.renameSync(`${plain}.${process.pid}`, plain); }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(plain, file);
}
const show = (dir, name, n = 2) => { for (let i = 1; i <= n; i++) clip(path.join(V, dir, `${name} S01E0${i}.mkv`), { hue: 200 }); };
const conf = (name, more = {}) => {
  const c = make(name);
  fs.writeFileSync(path.join(c.dir, 'script-opts/home.conf'), `poster_server=127.0.0.1:${fake.port}\n`);
  // The pauses between questions, shorter.
  patch(c.dir, 'scripts/home/sites.lua', 'pause = 3 }', 'pause = 0.1 }'); patch(c.dir, 'scripts/home/sites.lua', 'pause = 0.6 }', 'pause = 0.1 }'); patch(c.dir, 'scripts/home/sites.lua', 'pause = 1 }', 'pause = 0.1 }');
  c.write('settings.json', { folder: V, ...more });
  c.index = () => { try { return c.read('posters/index.json'); } catch { return { folders: {}, asked: {}, files: {} }; } };
  c.pics = () => { try { return fs.readdirSync(c.file('posters')).filter(f => f.endsWith('.raw')).length; } catch { return 0; } };
  return c;
};
const asked = site => fake.log.filter(l => l.site === site).length, all = () => fake.log.length;
// Until nothing was asked for a while.
const quiet = async (p, ms = 700) => { for (let n = -1, at = 0; ;) { if (all() !== n) { n = all(); at = Date.now(); } if (Date.now() - at > ms) return; await sleep(30); await p.report(); } };
const clean = (p, what) => t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l) && !/is damaged/.test(l)).slice(0, 3), [], what + ': no errors');
const cards = r => r.hits.filter(h => /^home:in/.test(h.id)).map(h => [h.id, Math.round(h.x), Math.round(h.y), Math.round(h.w)]);
const fresh = () => { fake.log.length = 0; fake.mode = {}; fake.slow = 0; };
const SIZE = 288 * 432 * 4;

(async () => {
  await fake.start();
  fs.rmSync(V, { recursive: true, force: true });
  show('Breaking.Bad.S01.1080p.WEB-DL.x264-GRP', 'Breaking Bad'); show('The Office', 'The Office'); show('Chernobyl', 'Chernobyl'); film(path.join(V, 'Inception (2010)/Inception.mkv'));
  show('Movies/Some', 'Some'); clip(path.join(V, 'Clip A.mkv')); clip(path.join(V, 'Clip B.mkv'));

  if (part('cards')) await t.guard('cards', async () => {
    fresh(); fake.slow = 500; const c = conf('posters-cards');
    let p = await Player.start(c.dir, ['--idle', '--force-window=yes', `--log-file=${c.dir}/log.txt`, '--msg-level=all=trace,home=trace']); p.log = '';
    await p.until(async () => /2 videos/.test(await text(p)), 'the cards'); const before = await p.report();
    await p.until(() => c.pics() === 3, 'three posters', 20000); fake.slow = 0; await quiet(p); const after = await p.report();
    t.same(cards(after), cards(before), 'nothing moves when posters come');
    t.same(fake.log.filter(l => l.site === 'pic').map(l => l.path).sort(), ['/pic/film-Inception', '/pic/tv-Breaking-Bad-2008-s1', '/pic/tv-Chernobyl-2019'], 'the right ones, each once');
    t.ok(fs.readdirSync(c.file('posters')).filter(f => f.endsWith('.raw')).every(f => fs.statSync(c.file('posters/' + f)).size === SIZE), 'cut to size');
    t.same(fs.readdirSync(c.file('posters')).filter(f => /new/.test(f)), [], 'nothing half made is left');
    const size = id => { const h = after.hits.find(h => h.id === id); return (h.h - 46) / h.w; };
    t.ok(Math.abs(size('home:in1') - 1.5) < 0.01 && Math.abs(size('home:in6') - 132 / 240.5) < 0.01, 'folders upright, videos wide');
    t.ok(/2 videos/.test(after.text) && !/Folder/.test(after.text.replace(/My folder/g, '')), 'the number of videos below');
    await p.picture('posters-home');
    t.ok(fake.log.every(l => /^mpvPosters\/1\.0$/.test(l.headers['user-agent']) && !l.headers.cookie && !l.headers.referer), 'a plain name for the program');
    t.ok(!fake.log.some(l => /1080p|GRP|posters-|\.mkv|Users|Movies|Some/.test(l.path + l.body)), 'no path, no file name, no general folder');
    // Between the rows: down from the folders to the video below, sideways only in the row, up again.
    const go = async (...k) => { for (const x of k) await p.key(x); return (await p.report()).hot; };
    await page(p, 'folder'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'folder:in1'), 'My folder'); await p.picture('posters-folder');
    await p.point('folder:in1'); await p.key('LEFT'); await p.key('RIGHT');
    t.same([await go('DOWN'), await go('RIGHT'), await go('RIGHT'), await go('UP'), await go('RIGHT'), await go('LEFT')], ['folder:in6', 'folder:in7', 'folder:in7', 'folder:in2', 'folder:in3', 'folder:in2'], 'arrow keys between folders and videos');
    await p.stop();
    const log = fs.readFileSync(path.join(c.dir, 'log.txt'), 'utf8');
    t.ok(log.includes('Run command: subprocess') && !/search\/shows|gsrsearch|\/pic\/|tv-Chern/.test(log), 'no address in the log');
    // Again: all is there at once, nothing is asked twice. "The Office" stays without: two are called that.
    fresh(); p = await idle(c.dir); await p.until(async () => (await p.report()).pictures >= 7, 'the pictures'); await quiet(p);
    t.same(fake.log.map(l => l.path), [], 'nothing is asked twice, found or not'); clean(p, 'again'); await p.stop();
    // A second look after 30 days for what was not found.
    const i = c.index(), none = Object.values(i.asked).filter(a => a.state === 'none'); t.same(none.length, 1, 'one was not found');
    none[0].time -= 31 * 86400; for (const s in none[0].no) none[0].no[s] -= 31 * 86400; c.write('posters/index.json', i);
    p = await idle(c.dir); await p.until(() => asked('tvmaze') === 1, 'asking again'); t.ok(true, 'what was not found is asked again after 30 days'); await p.stop();
  });

  if (part('cards')) await t.guard('only what is on the screen', async () => {
    fresh(); const c = conf('posters-many'), many = path.join(OUT, 'posters-many-videos'); c.write('settings.json', { folder: many });
    fs.rmSync(many, { recursive: true, force: true });
    for (let i = 0; i < 80; i++) { const d = path.join(many, 'Title ' + String.fromCharCode(97 + i / 26, 97 + i % 26) + 'x'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'x S01E01.mkv'), ''); }
    const p = await idle(c.dir); await page(p, 'folder'); await quiet(p, 1200); const n = asked('tvmaze');
    t.ok(n >= 12 && n <= 24, 'only the folders on the screen are asked: ' + n);
    // Playing, and closed: nothing.
    fake.slow = 400; await p.point('folder:in1'); for (let i = 0; i < 6; i++) await p.key('WHEEL_DOWN'); await p.until(() => all() > n + 20 || asked('tvmaze') > n, 'the next ones');
    await p.send('loadfile', path.join(V, 'Clip A.mkv')); await plays(p); await sleep(500); const now = all(); await sleep(1800); t.same(all(), now, 'nothing while a video plays');
    await p.key('F2'); await sleep(900); t.same(all(), now, 'nor on a page without folders'); clean(p, 'many'); await p.stop();
  });

  if (part('cards')) await t.guard('4K', async () => {
    fresh(); const c = conf('posters-4k'), many = path.join(OUT, 'posters-4k-videos'); c.write('settings.json', { folder: many, posters: false });
    for (let i = 1; i <= 60; i++) { fs.mkdirSync(path.join(many, 'Folder ' + i), { recursive: true }); fs.writeFileSync(path.join(many, 'Folder ' + i, 'a.mkv'), ''); fs.writeFileSync(path.join(many, `Film ${i}.mkv`), ''); }
    fs.writeFileSync(path.join(c.dir, 'wide.raw'), Buffer.alloc(384 * 211 * 4, 0x80)); fs.writeFileSync(path.join(c.dir, 'tall.raw'), Buffer.alloc(SIZE, 0x80));
    patch(c.dir, 'scripts/home/pictures.lua', 'function pictures.get(path, away, tall)\n', 'function pictures.get(path, away, tall)\n    if true then return mp.command_native({ "expand-path", tall and "~~/tall.raw" or "~~/wide.raw" }), 60 end\n');
    // The units of a 4K screen at 100 %, however large the screen here is.
    patch(c.dir, 'scripts/home/ui.lua', 'self.s = dpi * clamp(math.min(d.w / 1280, d.h / 720) / dpi, 0.85, 1.6)', 'self.s = d.w / 2400');
    const p = await Player.start(c.dir, ['--idle', '--force-window=yes'], { size: '2560x1440' }); await p.until(async () => (await p.report()).open === 'page', 'Home'); await page(p, 'folder');
    await p.send('mouse', 2000, 1000); let most = 0;
    for (let i = 0; i < 36; i++) {
      await p.until(async () => { const r = await p.report(); return !/Folder\n/.test(r.text); }, 'counting');
      const r = await p.report(), h = await p.get('osd-height'), pic = x => x.h - 46 * r.s, visible = r.hits.filter(x => /^folder:in/.test(x.id) && x.y + pic(x) > 68 * r.s + 1 && x.y < h - 14 * r.s - 1).length;
      if (visible !== r.pictures) { t.same(r.pictures, visible, `every card has its picture, ${i} turns of the wheel down`); break; }
      most = Math.max(most, visible); await p.key('WHEEL_DOWN');
    }
    t.ok(most > 40 && most <= 63, 'at most 63 pictures at once: ' + most);
  });

  if (part('trouble') || part('odd')) {
    const run = async (name, mode, fn, more) => t.guard(name, async () => {
      fresh(); Object.assign(fake.mode, mode); const c = conf('posters-' + (given[0] || 'trouble'), more); if (more && more.before) more.before(c);
      const p = await idle(c.dir); await fn(p, c); t.ok(!/could not|cannot|No answer|error/i.test(await text(p)), name + ': no message'); clean(p, name); await p.stop();
    });
    const settledWithout = (what, n = 0) => async (p, c) => {
      await p.until(async () => (await p.report()).pictures >= 7, 'the pictures of the videos', 20000); await quiet(p);
      t.same([c.pics(), fake.log.filter(l => l.site === 'elsewhere').length], [n, 0], what);
      const now = all(); await page(p, 'folder'); await quiet(p, 500); t.same(all(), now, what + ': not asked again at once');
    };
    if (part('trouble')) {
    await run('too many questions', { tvmaze: '429' }, async (p, c) => {
      await p.until(() => asked('tvmaze') === 1, 'the first question'); const at = fake.log.find(l => l.site === 'tvmaze').time; fake.mode = {};
      await p.until(() => c.pics() === 3, 'the posters all the same', 20000);
      const again = fake.log.filter(l => l.site === 'tvmaze')[1].time - at; t.ok(again >= 1000 && again < 5000, 'waits as long as it is told: ' + again + ' ms');
    });
    await run('a site that is down', { tvmaze: '503', wikipedia: '503', anilist: '503' }, settledWithout('down'));
    await run('no answer', { tvmaze: 'never', wikipedia: 'never' }, async (p, c) => { await settledWithout('slow')(p, c); t.same(asked('tvmaze'), 1, 'one that waits in vain is enough'); }, { before: c => patch(c.dir, 'scripts/subtitles/net.lua', 'TIMEOUT, MAX_BYTES, MAX_REDIRECTS = 12', 'TIMEOUT, MAX_BYTES, MAX_REDIRECTS = 1') });
    }
    if (part('odd')) {
    await run('answers of an odd shape', { tvmaze: 'list', wikipedia: 'odd', anilist: 'odd' }, settledWithout('odd'));
    const soon = { before: c => patch(c.dir, 'scripts/home/posters.lua', 'BUSY = 5', 'BUSY = 1') };
    await run('too busy for a moment', { wikipedia: 'busy' }, async (p, c) => {
      await p.until(() => asked('wikipedia') === 1, 'the question'); fake.mode = {}; await p.until(() => c.pics() === 3, 'the posters all the same', 20000); t.same(asked('wikipedia'), 2, 'asked once more');
    }, soon);
    await run('too busy, said with a 200', { tvmaze: 'busy', wikipedia: 'busy', anilist: 'busy' }, async (p, c) => {
      await p.until(() => Object.keys(c.index().asked).length === 4, 'giving up', 40000); await settledWithout('busy')(p, c); t.same(asked('wikipedia'), 3, 'three times at most'); t.ok(Object.values(c.index().asked).every(a => a.state === 'fail'), 'is no answer, not a no');
    }, soon);
    await run('a page instead of an answer', { tvmaze: 'html', wikipedia: 'html', anilist: 'html' }, settledWithout('html'));
    await run('a broken picture', { pic: 'broken' }, settledWithout('broken'));
    await run('something else than a picture', { pic: 'text' }, settledWithout('text'));
    await run('the cover of a record', { pic: 'wide' }, settledWithout('wide'));
    await run('an endless picture', { pic: 'big' }, settledWithout('big'));
    await run('a redirect to another host', { pic: 'away', wikipedia: 'away' }, settledWithout('away'));
    }
    if (part('trouble')) {
    await run('a cut line', { tvmaze: 'cut', wikipedia: 'cut' }, async (p, c) => {
      await settledWithout('cut')(p, c); t.same([asked('tvmaze'), asked('wikipedia')], [1, 1], 'one failure is enough for all folders');
    });
    }
    if (part('odd')) {
    await run('a damaged index', {}, async (p, c) => { await p.until(() => c.pics() === 3, 'the posters', 20000); await p.until(() => Object.keys(c.index().files).length === 3, 'a good index'); t.ok(true, 'starts anew'); },
      { before: c => { fs.mkdirSync(c.file('posters')); c.write('posters/index.json', '{"folders": {"ab'); } });
    await run('at most 300', {}, async (p, c) => {
      await p.until(() => c.pics() === 300, '300 pictures', 20000); await quiet(p); const files = c.index().files, left = i => fs.existsSync(c.file('posters/' + (0xa000 + i).toString(16) + '.raw'));
      t.same([Object.keys(files).length, c.pics(), left(0), left(6), left(20), left(304)], [300, 300, false, false, true, true], 'the longest unused go first');
    }, { before: c => {
      fs.mkdirSync(c.file('posters')); const files = {}, now = Math.floor(Date.now() / 1000);
      for (let i = 0; i < 305; i++) { const k = (0xa000 + i).toString(16); files[k] = { used: now - 86400 * 9 + i }; fs.writeFileSync(c.file('posters/' + k + '.raw'), ''); }
      c.write('posters/index.json', { files, folders: [], asked: [], rest: [] });
    } });
    await run('an index of an odd shape', {}, async (p, c) => { await p.until(() => c.pics() === 3, 'the posters', 20000); t.ok(true, 'odd values are left out'); },
      { before: c => { fs.mkdirSync(c.file('posters')); c.write('posters/index.json', { folders: [1, 2], asked: { ab: 5, cd: { state: 'hit' }, ef: { state: 'none', no: 7 } }, files: 'x', rest: { tvmaze: 'soon', what: 9 } }); } });
    }
    if (part('trouble')) {
    await run('switched off', {}, async (p, c) => {
      await p.until(async () => (await p.report()).pictures >= 7, 'the pictures of the videos'); await sleep(800); t.same([all(), fs.existsSync(c.file('posters'))], [0, false], 'nothing is sent');
      const h = (await p.report()).hits.find(h => h.id === 'home:in1'); t.ok(Math.abs((h.h - 46) / h.w - 1.5) < 0.01, 'the cards stay upright'); await p.picture('posters-off');
      await p.point('home:in1'); await p.key('MBTN_RIGHT'); t.ok(/switched off in Settings/.test(await text(p)) && all() === 0, 'choosing says why not');
      await page(p, 'settings'); await p.until(async () => /Asks TVmaze, AniList and Wikipedia/.test(await text(p)), 'the switch'); await p.picture('posters-settings'); await p.click('settings:posters'); t.same(c.read('settings.json').posters, true, 'the switch is kept');
      await page(p, 'home'); await p.until(() => c.pics() === 3, 'posters once it is on', 20000);
      // Off again in the middle of it.
      await page(p, 'settings'); await p.click('settings:posters'); await quiet(p); const n = all(); await page(p, 'home'); await sleep(600);
      t.same([all(), (await p.report()).pictures], [n, 7], 'off again: nothing is sent, the videos give the pictures');
    }, { posters: false });
    await t.guard('offline', async () => {
      const c = conf('posters-offline'); fs.writeFileSync(path.join(c.dir, 'script-opts/home.conf'), 'poster_server=127.0.0.1:1\n');
      const p = await idle(c.dir), at = Date.now(); await p.until(async () => (await p.report()).pictures >= 7, 'the pictures'); t.ok(Date.now() - at < 12000, 'the cards as without posters');
      await p.until(() => { page(p, 'home'); return Object.keys(c.index().asked).length > 0; }, 'the note of it', 12000).catch(() => { });
      t.ok(!/answer|internet/i.test(await text(p)), 'no message'); await p.stop();
      t.ok(Object.values(c.index().asked).every(a => a.state === 'fail'), 'kept as no answer, not as not found'); clean(p, 'offline');
    });
    }
  }

  if (part('choose')) await t.guard('choosing another one', async () => {
    fresh(); const c = conf('posters-choose'); let p = await idle(c.dir); await p.until(() => c.pics() === 3, 'the posters', 20000); await quiet(p);
    const at = (await p.report()).hits.filter(h => /^home:in/.test(h.id)), office = 'home:in5', shown = async re => p.until(async () => re.test(await text(p)), String(re));
    t.ok(at.length === 7, 'seven cards');
    fake.slow = 150; await p.point(office); await p.key('MBTN_RIGHT'); await shown(/Asking TVmaze/); fake.slow = 0; await shown(/Series, 2005, TVmaze/);
    await p.until(async () => (await p.report()).pictures >= 2, 'the suggestions'); await quiet(p); let r = await p.report();
    t.ok(r.page === 'poster' && r.hits.filter(h => /^poster:in/.test(h.id)).length <= 6 && r.text.includes('Series, 2001, TVmaze'), 'up to six suggestions'); await p.picture('posters-choose');
    await p.click('poster:in1'); await p.until(async () => (await p.report()).page === 'home', 'back');
    const own = () => Object.values(c.index().folders).filter(f => f.own);
    t.same(own().map(f => f.url.split('/pic/')[1]), ['tv-The-Office-2005'], 'the choice is kept');
    // A search of one's own, by keys.
    await p.point(office); await p.key('MENU'); await shown(/Series, 2005/); t.same((await p.report()).hot, 'poster:search', 'typing goes to the search');
    for (let i = 0; i < 20; i++) await p.key('BS'); for (const k of 'chernobyl') await p.key(k); await p.key('ENTER'); await shown(/Series, 2019, TVmaze/);
    await p.key('DOWN'); t.same((await p.report()).hot, 'poster:in1', 'down to the first'); await p.key('ENTER'); t.same(own().map(f => f.url.split('/pic/')[1]), ['tv-Chernobyl-2019'], 'another choice');
    t.same([(await p.report()).page, (await p.report()).hot], ['home', office], 'back where one was');
    await p.key('MENU'); for (let i = 0; i < 20; i++) await p.key('BS'); for (const k of 'zzzz') await p.key(k); await p.key('ENTER'); await shown(/Nothing found/); await p.picture('posters-nothing');
    fake.mode = { tvmaze: 'cut', anilist: 'cut', wikipedia: 'cut' }; await p.key('ENTER'); await shown(/No answer/); fake.mode = {};
    await p.click('poster:none'); t.same(own().map(f => f.url || null), [null], 'no poster'); await p.stop();
    // A name that is no title goes out only when the owner says so.
    p = await idle(c.dir); await quiet(p, 1000); fresh(); await p.point('home:in4'); await p.key('MBTN_RIGHT'); await shown(/nothing was asked/); await quiet(p, 500); t.same(all(), 0, 'Movies is not asked by itself');
    await p.key('ENTER'); await p.until(() => asked('tvmaze') === 1, 'the search all the same', 8000); t.ok(true, 'but when it is searched for'); await p.stop();
    // For good, and asking again.
    fresh(); p = await idle(c.dir); await quiet(p, 1000); t.same(all(), 0, 'no poster stays no poster');
    await p.point('home:in2'); await p.key('MBTN_RIGHT'); await shown(/Series, 2019/); await p.key('ESC'); t.same((await p.report()).page, 'home', 'Escape changes nothing'); t.same(own().length, 1, 'nor the choice');
    await p.point('home:in2'); await p.key('MBTN_RIGHT'); await shown(/Series, 2019/); await quiet(p); fresh(); await p.click('poster:again'); await p.until(() => asked('tvmaze') >= 1 && asked('pic') >= 1, 'asking again', 8000); t.ok(true, 'asks again');
    clean(p, 'choosing'); await p.stop();
  });
  fake.stop(); fs.rmSync(V, { recursive: true, force: true });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => stopAll());
