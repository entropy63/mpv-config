// node test/posters.js [cards] [trouble] [odd] [choose] [seasons] [private] : posters for folders in a real mpv, with made-up services on this PC.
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
  // Says how many questions are on their way or about to go out: user-data/posters-open.
  patch(c.dir, 'scripts/home/posters.lua', '\nreturn posters\n', `
mp.register_script_message("posters-open", function()
    local n = busy and 1 or 0
    for _, job in ipairs(queue) do if free_at(job) <= 0.2 then n = n + 1 end end
    mp.set_property_number("user-data/posters-open", n)
end)
return posters
`);
  c.write('settings.json', { folder: V, ...more });
  c.index = () => { try { return c.read('posters/index.json'); } catch { return { folders: {}, asked: {}, files: {} }; } };
  c.pics = () => { try { return fs.readdirSync(c.file('posters')).filter(f => f.endsWith('.raw')).length; } catch { return 0; } };
  return c;
};
const asked = site => fake.log.filter(l => l.site === site).length, all = () => fake.log.length;
const open = async p => { await p.set('user-data/posters-open', -1); await p.send('script-message-to', 'home', 'posters-open'); return p.until(async () => { const n = await p.get('user-data/posters-open'); return n >= 0 && String(n); }, 'how many questions are open'); };
// Until nothing was asked for a while, and nothing is on its way: on a slow PC a question takes longer to get here than that while.
const quiet = async (p, ms = 700) => { for (let n = -1, at = 0, end = Date.now() + 30000; ;) { await p.report(); if (all() !== n || await open(p) !== '0' && Date.now() < end) { n = all(); at = Date.now(); } if (Date.now() - at > ms) return; await sleep(30); } };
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
      let visible, shown;
      // The window and its pages may still be getting their size, the cards their pictures.
      for (const end = Date.now() + 8000; ;) {
        const r = await p.report(), h = await p.get('osd-height'), pic = x => x.h - 46 * r.s; shown = r.pictures;
        visible = r.hits.filter(x => /^folder:in/.test(x.id) && x.y + pic(x) > 68 * r.s + 1 && x.y < h - 14 * r.s - 1).length;
        if (visible === shown && visible > 0 || Date.now() > end) break;
        if (process.env.TEST_TELL) console.log(`  for a moment, turn ${i}: ${shown} of ${visible}, page ${r.w} x ${r.h} at ${r.s}, window ${h}`);
        await sleep(50);
      }
      if (visible !== shown) { t.same(shown, visible, `every card has its picture, ${i} turns of the wheel down`); break; }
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
  if (part('seasons')) await t.guard('seasons', async () => {
    fresh(); const S = path.join(V, 'private-person'), c = conf('posters-seasons'), at = (...n) => path.join(S, ...n), eps = (dir, name = '') => { for (let i = 1; i <= 2; i++) clip(at(dir, `${name}S01E0${i}.mkv`), { hue: 120 }); };
    for (let i = 1; i <= 3; i++) eps('Breaking Bad/Season ' + i, 'Breaking Bad '); for (const n of [1, 2]) eps('Mixed/general/Dark S0' + n); for (const n of [1, 2]) eps('Mixed/Game of Thrones/Season ' + n); eps('Mixed/Some person', 'Other '); eps('Mixed/Season 1');
    c.write('settings.json', { folder: at('Breaking Bad'), folders: [at('Breaking Bad'), at('Mixed')] });
    let p = await idle(c.dir); await page(p, 'folder'); await p.until(async () => /3 seasons · 6 videos/.test(await text(p)), 'the seasons below the card'); await p.until(() => c.pics() === 1, 'the poster of the chosen folder', 15000); await quiet(p); await p.picture('posters-chosen');
    t.same(fake.log.filter(l => l.site === 'pic').map(l => l.path), ['/pic/tv-Breaking-Bad-2008'], 'a chosen series folder has its poster, a mixed one none');
    await p.click('folder:top1'); await p.until(() => c.pics() === 3, 'the posters of the seasons', 9000); await quiet(p); await p.picture('posters-seasons');
    t.same(fake.log.filter(l => l.site === 'pic').map(l => l.path).sort(), ['/pic/tv-Breaking-Bad-2008', '/pic/tv-Breaking-Bad-2008-s1', '/pic/tv-Breaking-Bad-2008-s2'], 'each season its own; the third, which has none there, that of the series');
    await p.key('ESC'); await p.click('folder:top2'); await p.until(async () => (await text(p)).split('2 seasons · 4 videos').length >= 3, 'the seasons of both'); await p.until(() => c.pics() === 5, 'two more posters', 15000); await quiet(p); await p.picture('posters-general');
    t.ok(fake.log.some(l => l.path === '/pic/tv-Dark-2017') && fake.log.some(l => l.path === '/pic/tv-Game-of-Thrones-2011'), 'a general name: the title of its seasons');
    t.ok(!fake.log.some(l => /private|general|Mixed|posters-in|Users|\.mkv/i.test(decodeURIComponent(l.path) + l.body)), 'no general name, nothing above a chosen folder');
    // The right-click page of a chosen folder that is no title: only after Enter.
    await p.key('ESC'); fresh(); await p.point('folder:top2'); await p.key('MBTN_RIGHT'); await p.click('popup:1'); await p.until(async () => /nothing was asked/.test(await text(p)), 'the page'); await quiet(p); t.same(all(), 0, 'Mixed is not asked by itself');
    clean(p, 'seasons'); await p.stop();
    // A chosen folder named after a person, with the season of a series in it.
    fresh(); for (const n of [1, 2]) eps('Somebody/Season ' + n, 'Sherlock '); c.write('settings.json', { folder: at('Somebody'), folders: [at('Somebody'), at('Mixed')] });
    p = await idle(c.dir); await page(p, 'folder'); await p.click('folder:top1'); await p.until(() => fake.log.some(l => /Sherlock/.test(decodeURIComponent(l.path))), 'the title of the videos', 15000); await quiet(p);
    await p.point('folder:in1'); await p.key('MBTN_RIGHT'); await p.until(async () => /2010/.test(await text(p)), 'the suggestions'); await quiet(p);
    t.ok(!fake.log.some(l => /somebody/i.test(decodeURIComponent(l.path) + l.body)), 'the name of the chosen folder is never sent, on the right-click page neither'); await p.stop();
  });
  // What is sent, and what never: a chosen folder's name that nothing in it bears out, and a name beside videos of another title.
  if (part('private')) await t.guard('private', async () => {
    fresh(); const S = path.join(V, 'own'), c = conf('posters-private'), at = (...n) => path.join(S, ...n), eps = (dir, name = '') => { for (let i = 1; i <= 2; i++) clip(at(dir, `${name}S01E0${i}.mkv`), { hue: 120 }); };
    for (const n of [1, 2]) { eps('Some Person/Dark S0' + n); eps('Breaking Bad/Season ' + n); clip(at('Persontwo/Season ' + n, 'a.mkv')); clip(at('Persontwo/Season ' + n, 'b.mkv')); } clip(at('Personone 2019/a.mkv')); clip(at('Personone 2019/Birthday 2019.mkv'));
    eps('Mixed/Another Person', 'Sherlock '); eps('Mixed/Another Person 2/Season 1', 'Chernobyl '); clip(at('Mixed/A Person/Birthday.mkv')); eps('Mixed/Another Person 3/Season 1'); eps('Mixed/Another Person 3/Season 2', 'Friends '); eps('Mixed/Another Person 4/Series/Season 1'); eps('Mixed/Another Person 4/Series/Season 2', 'Friends ');
    const list = ['Some Person', 'Breaking Bad', 'Persontwo', 'Personone 2019', 'Mixed'].map(n => at(n)); c.write('settings.json', { folder: list[0], folders: list });
    const sent = () => [...new Set(fake.log.filter(l => l.site !== 'pic').map(l => l.site === 'anilist' ? JSON.parse(l.body).variables.s : new URL('http://x' + l.path.replace(/#/g, '')).searchParams.get('q') || new URL('http://x' + l.path).searchParams.get('gsrsearch') || ''))].map(s => s.replace(/ film$/, '')).filter((s, i, a) => a.indexOf(s) === i).filter(Boolean).sort();
    const private_ = () => fake.log.filter(l => /Person|Birthday|Mixed|Breaking/i.test(decodeURIComponent(l.path) + l.body)).map(l => l.path);
    const looked = async p => { await p.until(async () => !/Folder\n/.test(await text(p)), 'the folders'); await quiet(p, 900); };
    const has = async (p, id) => (await p.report()).hits.some(h => h.id === id);
    let p = await idle(c.dir); await looked(p); await page(p, 'folder'); await looked(p); t.same([sent(), private_()], [['Dark'], []], 'the chosen folders side by side: only the title of the seasons');
    for (let i = 1; i <= 5; i++) { await p.click('folder:top' + i); await looked(p); await p.click('folder:in1'); await looked(p); if ((await p.report()).open !== 'page') { await p.key('h'); await p.until(async () => (await p.report()).open === 'page', 'back'); } else await p.key('ESC'); await p.key('ESC'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'folder:top1'), 'all of them'); }
    t.same([sent(), private_()], [['Chernobyl', 'Dark', 'Friends', 'Sherlock'], []], 'in each of them, and the cards of their seasons');
    await p.click('folder:top5'); await p.click('folder:in4'); await looked(p); t.same([sent(), private_(), await has(p, 'folder:in2')], [['Chernobyl', 'Dark', 'Friends', 'Sherlock'], [], true], 'a season that says nothing beside one that does'); await p.key('ESC'); await p.key('ESC');
    const deep = async () => { await p.click('folder:top5'); await looked(p); await p.click('folder:in5'); await looked(p); await p.click('folder:in1'); await looked(p); };
    await deep(); t.same([sent(), private_(), await has(p, 'folder:in2')], [['Chernobyl', 'Dark', 'Friends', 'Sherlock'], [], true], 'nor through a folder called Series'); for (let i = 0; i < 3; i++) await p.key('ESC');
    // The right-click page, and asking again.
    const choose = async (id, item) => { await p.point(id); await p.key('MBTN_RIGHT'); if (item) await p.click('popup:1'); await p.until(async () => (await p.report()).page === 'poster', 'the page'); await quiet(p); };
    fresh(); await choose('folder:top1', true); t.same([sent(), private_()], [['Dark'], []], 'the right-click page of it'); await p.click('poster:again'); await looked(p); t.same([sent(), private_()], [['Dark'], []], 'asked again');
    fresh(); for (const i of [2, 3, 4, 5]) { await choose('folder:top' + i, true); t.ok(/nothing was asked/.test(await text(p)), 'nothing by itself: ' + i); await p.click('poster:again'); await looked(p); }
    await p.click('folder:top3'); await choose('folder:in1'); t.ok(/Persontwo/.test(await text(p)), 'a season: the name stands in the field'); await p.key('ESC'); await p.key('ESC'); t.same(fake.log.map(l => l.path), [], 'not a word was sent');
    await p.click('folder:top5'); await looked(p); fresh(); for (const i of [1, 2, 3]) { await choose('folder:in' + i); await p.click('poster:again'); await looked(p); } t.same([sent(), private_()], [['Chernobyl', 'Sherlock'], []], 'folders in a chosen one');
    for (let i = 0; i < 3 && !await has(p, 'folder:top5'); i++) await p.key('ESC'); await deep(); fresh(); await choose('folder:in1'); await p.click('poster:again'); await looked(p); t.same([sent(), private_()], [['Friends'], []], 'a season in Series: its right-click page, and asked again'); clean(p, 'private'); await p.stop();
    // Retries: no answer an hour ago, then a site that says wait.
    const kept = c.index(), old = JSON.parse(JSON.stringify(kept)); old.folders = {}; for (const a of Object.values(old.asked)) { a.state = 'fail'; a.time -= 7200; delete a.url; delete a.id; } c.write('posters/index.json', old);
    fresh(); fake.mode = { tvmaze: '429' }; p = await idle(c.dir); await page(p, 'folder'); await p.until(() => asked('tvmaze') > 0, 'the first question'); fake.mode = {}; await p.until(() => asked('tvmaze') > 1, 'the same again', 20000);
    await deep(); t.same([sent(), private_()], [['Chernobyl', 'Dark', 'Friends', 'Sherlock'], []], 'retries send the same titles and no more'); clean(p, 'retries'); await p.stop(); c.write('posters/index.json', kept);
    // The poster is there already, and nothing else is known of the folder.
    fresh(); p = await idle(c.dir); await page(p, 'folder'); await looked(p); t.same(fake.log.map(l => l.path), [], 'another start: nothing'); await choose('folder:top1', true); t.same([sent(), private_()], [['Dark'], []], 'its right-click page then');
    await p.key('ESC'); await p.click('folder:top5'); await looked(p); await choose('folder:in2'); t.same([sent(), private_()], [['Dark', 'Sherlock'], []], 'and of one inside');
    // The owner says it: Enter, and a click on the right one.
    await p.key('ESC'); await p.key('ESC'); fresh(); await choose('folder:top2', true); t.ok(/Breaking Bad/.test(await text(p)) && !fake.log.length, 'the title stands in the field, not asked yet'); await p.picture('private-confirm');
    await p.key('ENTER'); await p.until(async () => /Series, 2008, TVmaze/.test(await text(p)), 'the suggestions'); await quiet(p); await p.picture('private-found'); await p.click('poster:in1'); await p.until(async () => (await p.report()).page === 'folder', 'back');
    await t.soon(async () => Object.values(c.index().folders).filter(f => f.own).map(f => f.url.split('/pic/')[1]), ['tv-Breaking-Bad-2008'], 'the owner may confirm it'); await looked(p); await p.picture('private-chosen');
    await choose('folder:top4', true); for (let i = 0; i < 20; i++) await p.key('BS'); for (const k of 'dune') await p.key(k); fresh(); await p.key('ENTER'); await p.until(() => sent().length > 0, 'the search'); await quiet(p); t.same(sent().map(s => s.toLowerCase()).filter(s => !/dune/.test(s)), [], 'or type another one'); clean(p, 'private again'); await p.stop();
  });
  fake.stop(); fs.rmSync(V, { recursive: true, force: true });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => stopAll());
