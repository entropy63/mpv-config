// node test/back.js : a video that is left leads back to the page it was opened on.
const { Player, clip, sleep, stopAll, suite, make, idle, page, patch, plays, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'back-videos'), at = (...n) => path.join(V, ...n);
const clean = (p, what) => t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l)).slice(0, 3), [], what + ': no errors');
const is = (p, file) => p.until(async () => await p.get('path') === file && await p.get('time-pos') != null && (await p.report()).open !== 'page', path.basename(file) + ' to play');
const seen = (r, id) => { const h = r.hits.find(h => h.id === id); return !!h && h.y >= 60 * r.s && h.y + h.h <= r.h * r.s; };
// The page once it is there again: name, marked card.
const back = async p => { await p.until(async () => { const r = await p.report(); return r.open === 'page' && await p.get('idle-active'); }, 'a page'); await p.settled(); return p.report(); };
(async () => {
  fs.rmSync(V, { recursive: true, force: true });
  const E = i => at('Main/Show/Season 1', `Show S01E${String(i).padStart(2, '0')}.mkv`);
  for (let i = 1; i <= 40; i++) clip(E(i)); clip(at('Main/Loose A.mkv')); clip(at('Main/Loose B.mkv')); clip(at('Other/Else 1.mkv')); clip(at('Other/Else 2.mkv')); clip(at('Outside/X.mkv'));
  await t.guard('from a folder', async () => {
    const c = make('back-folder'); c.write('settings.json', { folder: at('Main'), folders: [at('Main'), at('Other')] });
    // As if the folder had gone while its video plays: Windows does not let a test take it away.
    patch(c.dir, 'scripts/home/files.lua', 'function files.list(dir)\n', 'function files.list(dir)\n    if dir:find("Other$") and utils.file_info(mp.command_native({ "expand-path", "~~/saved/gone" })) then return nil end\n');
    const p = await idle(c.dir); await page(p, 'folder'); await p.click('folder:top1'); await p.click('folder:in1'); await p.click('folder:in1');
    await p.send('mouse', 640, 400); for (let i = 0; i < 12; i++) await p.key('WHEEL_DOWN');
    const before = await p.report(), y = r => r.hits.find(h => h.id === 'folder:in22')?.y; t.ok(seen(before, 'folder:in22'), 'scrolled down');
    await p.click('folder:in22'); await is(p, E(22)); await p.key('h'); let r = await back(p);
    t.same([r.page, r.hot, y(r)], ['folder', 'folder:in22', y(before)], 'the Home key: the folder two levels down, the card marked, scrolled as before'); await p.picture('back-folder');
    await p.key('RIGHT'); t.same((await p.report()).hot, 'folder:in23', 'the arrows go on from there'); await p.key('LEFT');
    await p.key('ENTER'); await is(p, E(22)); for (let i = 23; i <= 30; i++) { await p.until(async () => (await p.get('playlist-count')) > 1, 'the folder in the playlist'); await p.send('playlist-next'); await is(p, E(i)); }
    await p.key('h'); r = await back(p); t.ok(r.page === 'folder' && r.hot === 'folder:in30' && seen(r, 'folder:in30'), 'eight videos later: the last one is marked and on the screen: ' + r.hot);
    // The card at the end, and Home in the menu.
    await p.key('ENTER'); await is(p, E(30)); await p.send('seek', 19.8, 'absolute', 'exact'); await p.until(async () => (await p.report()).open === 'next', 'the card'); await p.click('next:play'); await is(p, E(31));
    await p.key('h'); r = await back(p); t.same([r.page, r.hot], ['folder', 'folder:in31'], 'the next video from the card');
    // Another video from outside.
    await p.key('ENTER'); await is(p, E(31)); await p.send('loadfile', at('Outside/X.mkv'), 'replace'); await is(p, at('Outside/X.mkv')); await p.key('h'); t.same((await back(p)).page, 'home', 'opened from outside after that: Home');
    // A page over the video, and Home there.
    await page(p, 'folder'); await p.click('folder:top2'); await p.click('folder:in1'); await is(p, at('Other/Else 1.mkv')); await page(p, 'settings'); await p.click('nav:home'); t.same((await back(p)).page, 'home', 'Home in the list at the left is Home');
    // The folder has gone.
    await page(p, 'folder'); await p.click('folder:top2'); await p.click('folder:in1'); await is(p, at('Other/Else 1.mkv'));     c.write('gone', ''); await p.key('h'); r = await back(p); t.same(r.page, 'home', 'the folder has gone: Home');
    clean(p, 'folder'); await p.stop();
  });
  await t.guard('from Home and History', async () => {
    const c = make('back-home'); c.write('settings.json', { folder: at('Main'), folders: [at('Main'), at('Other')] });
    c.write('history.json', { items: [3, 2, 1].map(i => ({ path: E(i), length: 20, pos: 9, time: Math.floor(Date.now() / 1000) - 1000 + i * 100 })) });
    let p = await idle(c.dir), r; await p.send('mouse', 640, 400); for (let i = 0; i < 12; i++) await p.key('WHEEL_DOWN');
    await p.click('home:f2:in1'); await is(p, at('Other/Else 1.mkv')); await p.send('playlist-next'); await is(p, at('Other/Else 2.mkv')); await p.key('h'); r = await back(p);
    t.ok(r.page === 'home' && r.hot === 'home:f2:in2' && seen(r, 'home:f2:in2'), "Home's part of the second folder: " + r.hot); await p.picture('back-home');
    await page(p, 'home'); await p.click('home:go2'); await p.until(async () => !(await p.get('idle-active')) && await p.get('time-pos') > 0, 'playing'); const f = await p.get('path'); await p.key('h'); r = await back(p);
    t.ok(r.page === 'home' && /^home:go/.test(r.hot) && seen(r, r.hot), 'Continue watching: ' + r.hot + ' ' + path.basename(f));
    await page(p, 'history'); await p.click('history:3'); await p.until(async () => !(await p.get('idle-active')) && await p.get('time-pos') > 0, 'playing'); await p.key('h'); r = await back(p);
    t.same([r.page, r.hot], ['history', 'history:1'], 'History: now the newest'); await p.picture('back-history');
    clean(p, 'home'); await p.stop();
    p = await Player.start(c.dir, [E(5)]); await plays(p); await p.key('h'); t.same((await back(p)).page, 'home', 'given on the command line: Home'); await p.stop();
    p = await idle(c.dir); t.same((await p.report()).page, 'home', 'a fresh start: Home'); await p.stop();
  });
  await t.guard('left before it has begun, and at its end', async () => {
    const c = make('back-early'); c.write('settings.json', { folder: at('Main'), folders: [at('Main'), at('Other')] });
    // A video that does not begin before it is told to, as on a slow drive.
    fs.writeFileSync(path.join(c.dir, 'scripts/slow.lua'), `local wait, held = false, nil
mp.register_script_message("slow", function(on) wait = on == "yes"; if not wait and held then held:cont(); held = nil end; mp.set_property_native("user-data/slow", on) end)
mp.add_hook("on_load", 1, function(h) mp.set_property_native("user-data/held", wait); if wait then h:defer(); held = h end end)`);
    const p = await idle(c.dir), slow = async on => { await p.send('script-message', 'slow', on); await p.until(async () => await p.get('user-data/slow') === on, 'slow ' + on); };
    for (const how of ['h', 'stop']) {
      await page(p, 'folder'); await p.click('folder:top2'); await slow('yes'); await p.click('folder:in2'); await p.until(() => p.get('user-data/held'), 'the wait');
      if (how === 'h') await p.send('keypress', 'h'); else await p.send('stop'); await sleep(200); await slow('no'); const r = await back(p); await sleep(300);
      t.same([r.page, r.hot, await p.get('idle-active')], ['folder', 'folder:in2', true], 'left before it has begun, ' + how);
    }
    // The last one of its folder: the last picture stays, and leads back; where mpv.conf lets it end, the page comes by itself.
    await p.key('ENTER'); await is(p, at('Other/Else 2.mkv')); await p.send('seek', 19.8, 'absolute', 'exact'); await p.until(() => p.get('eof-reached'), 'the end'); await sleep(500); t.same([(await p.report()).open, await p.get('path')], ['', at('Other/Else 2.mkv')], 'no next one: the last picture stays, no card');
    await p.key('h'); let r = await back(p); t.same([r.page, r.hot], ['folder', 'folder:in2'], 'and the Home key leads back'); clean(p, 'early'); await p.stop();
    const q = await Player.start(c.dir, ['--idle', '--force-window=yes', '--keep-open=no']); await q.until(async () => (await q.report()).open === 'page', 'Home'); await q.set('keep-open', false);
    await page(q, 'folder'); await q.click('folder:top2'); await q.click('folder:in2'); await is(q, at('Other/Else 2.mkv')); await q.send('seek', 19.5, 'absolute', 'exact'); r = await back(q); t.same([r.page, r.hot], ['folder', 'folder:in2'], 'ended by itself: the page is back'); clean(q, 'ended'); await q.stop();
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
