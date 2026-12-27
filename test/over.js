// node test/over.js : pages, menu and card over a video: who has the bar, the keys and the mouse.
const { Player, config, clip, sleep, stopAll, suite, patch, count_bar, line, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'over-videos'), IDLE = ['--idle', '--force-window=yes'];
const A = clip(path.join(V, 'A.mkv')), B = clip(path.join(V, 'B.mkv'));
const shown = async p => (await p.report()).open, mode = p => p.get('user-data/osc/visibility');
const plays = (p, f) => p.until(async () => await p.get('path') === f && await p.get('time-pos') > 0 && await shown(p) !== 'page', f + ' to play');
const home = p => p.until(async () => { const r = await p.report(); return r.open === 'page' && r.page === 'home' && r.text; }, 'Home');
const guard = async (what, fn) => { try { await fn(); } catch (e) { t.ok(false, what + ': ' + String(e.message).split('\n')[0]); } finally { await stopAll(); } };
const save = (dir, f, v) => { fs.mkdirSync(path.join(dir, 'saved'), { recursive: true }); fs.writeFileSync(path.join(dir, 'saved', f), JSON.stringify(v)); };
// The bar leaves by itself and is not drawn again.
async function bar_rests(p, what) {
  await p.send('mouse', 640, 300);
  // Still for 1.2 s, within 10 s.
  let n = await p.get('user-data/bar'), since = Date.now();
  for (const end = Date.now() + 10000; Date.now() - since < 1200 && Date.now() < end; await sleep(50)) { const now = await p.get('user-data/bar'); if (now !== n) { n = now; since = Date.now(); } }
  t.same([await mode(p), Date.now() - since >= 1200], ['auto', true], what);
}

(async () => {
  await guard('the bar', async () => {
    const dir = config('over-bar'); count_bar(dir); save(dir, 'settings.json', { folder: V });
    const p = await Player.start(dir, [A]); await plays(p, A);
    await p.set('pause', true); await p.until(async () => await mode(p) === 'always', 'the bar'); await p.key('h'); await home(p);
    await p.click('home:in2'); await plays(p, B); await bar_rests(p, 'pause, Home, a video: the bar goes');
    await p.send('seek', 19.7, 'absolute', 'exact'); await p.until(() => p.get('eof-reached'), 'the end'); await p.until(async () => await mode(p) === 'always', 'the bar'); await p.key('h'); await home(p);
    await p.click('home:in1'); await plays(p, A); await bar_rests(p, 'the end of a video, Home, a video: the bar goes');
    await p.set('pause', true); await p.until(async () => await mode(p) === 'always', 'the bar'); await p.key('F2'); await t.soon(() => mode(p), 'never', 'no bar on a page');
    await p.key('ESC'); await t.soon(async () => [await mode(p), await p.get('pause')], ['always', true], 'back to a paused video: ModernZ shows it while paused');
    await p.set('pause', false); await t.soon(() => mode(p), 'auto', 'and not when it plays');
    await p.send('script-message-to', 'modernz', 'osc-visibility', 'always', 'no-osd'); await p.key('F2'); await p.until(async () => await mode(p) === 'never', 'no bar'); await p.key('ESC');
    await t.soon(() => mode(p), 'always', 'the mode the owner chose comes back');
  });
  await guard('the card and the menu', async () => {
    const dir = config('over-card'); patch(dir, 'scripts/home/next.lua', 'left = 10', 'left = 3');
    const p = await Player.start(dir, [A]); await plays(p, A);
    const card = () => p.until(async () => await shown(p) === 'next', 'the card');
    await p.send('seek', 19.7, 'absolute', 'exact'); await card();
    await p.send('mouse', 300, 100); await p.send('script-message-to', 'home', 'menu');
    t.same(await shown(p), 'menu', 'the menu hides the card');
    await p.click('main:subs'); await sleep(3600);
    t.same([await shown(p), await p.get('path'), await p.get('pause')], ['menu', A, true], 'a click stays in the menu, and nothing starts under it');
    await p.key('ESC'); await card(); t.ok(true, 'the card comes back after the menu');
    await p.key('F2'); await sleep(3600); t.same([await shown(p), await p.get('path')], ['page', A], 'nor under a page'); await p.key('ESC'); await card();
    await p.key('ESC'); await p.key('MENU'); await p.key('ESC'); await sleep(300); t.same(await shown(p), '', 'cancelled stays cancelled');
    await p.send('seek', 5, 'absolute', 'exact'); await p.set('pause', false); await p.until(async () => !await p.get('eof-reached'), 'playing');
    await p.key('MENU'); await p.send('seek', 19.7, 'absolute', 'exact'); await p.until(() => p.get('eof-reached'), 'the end'); await sleep(300); t.same(await shown(p), 'menu', 'no card while the menu is open');
  });
  await guard('a slow start', async () => {
    const dir = config('over-slow'); patch(dir, 'scripts/inputevent.lua', 'function on_input_doubleclick_time_update(_, duration)\n', 'function on_input_doubleclick_time_update(_, duration)\n    local e = os.clock() + 0.6; while os.clock() < e do end\n');
    patch(dir, 'scripts/inputevent.lua', '"keys-taken")\n', '"keys-taken")\n    TOLD = (TOLD or 0) + 1; mp.set_property_native("user-data/told", TOLD)\n');
    const p = await Player.start(dir, IDLE); await home(p);
    // Until inputevent has taken its keys, the last time.
    const taken = async what => { let n = await p.get('user-data/told') || 0; await what(); await p.until(async () => (await p.get('user-data/told') || 0) > n, 'inputevent'); };
    await p.until(() => p.get('user-data/told'), 'inputevent'); await sleep(1300);
    await p.click('nav:settings'); let r = await p.report(); t.same([r.page, await p.get('pause')], ['settings', false], 'on a busy PC the first click still goes to the page');
    await taken(() => p.set('input-doubleclick-time', 310));
    await p.click('nav:keys'); r = await p.report(); t.same([r.page, await p.get('pause')], ['keys', false], 'also when inputevent takes its keys again');
  });
  await guard('an error in a click or a key', async () => {
    const dir = config('over-error'); save(dir, 'settings.json', { folder: V });
    patch(dir, 'scripts/home/page_settings.lua', 'pages.keep(key, not settings.get(key))', 'error("made by the test")');
    patch(dir, 'scripts/home/keys.lua', 'function keys.set(id, key)\n', 'function keys.set(id, key)\n    if key == "Y" then error("made by the test") end\n');
    patch(dir, 'scripts/home/menu.lua', 'fn = function() panel:close(); menu.page("keys") end', 'fn = function() error("made by the test") end');
    const p = await Player.start(dir, [A]); await plays(p, A);
    const fine = async what => {
      await t.soon(async () => [await shown(p), await mode(p), await p.get('pause')], ['', 'auto', false], what + ': the page goes, the bar and the video come back');
      await p.key('LEFT'); await p.key('m'); t.same(await p.get('mute'), false, what + ': the keys too'); await p.set('mute', true);
    };
    await p.key('F2'); await p.click('settings:next'); await fine('a click');
    await p.key('F1'); await line(p, 'keys:mute'); await p.key('Y'); await fine('a new key');
    await p.key('MENU'); await p.click('main:keys'); await fine('the menu');
    await p.key('F2'); await p.point('settings:next'); await p.key('ENTER'); await fine('Enter');
    t.same((p.log.match(/made by the test/g) || []).length, 4, 'each is in the log');
    await p.key('h'); await home(p); await p.key('F2'); await p.click('settings:next'); await home(p); t.ok(true, 'without a video Home comes back');
    await p.click('nav:history'); t.same((await p.report()).page, 'history', 'and works');
  });
  await guard('dialogs', async () => {
    const dir = config('over-ask'), log = path.join(dir, 'asked'); fs.mkdirSync(log);
    fs.writeFileSync(path.join(dir, 'scripts/home/pick.ps1'), '[void](New-Item "$PSScriptRoot/../../asked/$PID"); Start-Sleep -Milliseconds 1200');
    const p = await Player.start(dir, IDLE); await home(p); const count = () => fs.readdirSync(log).length;
    await p.click('home:choose'); await p.click('home:choose'); await p.click('nav:open'); await p.until(() => count() > 0, 'the dialog'); await sleep(900); t.same(count(), 1, 'one dialog at a time');
    await p.until(async () => { await p.click('home:choose'); return count() === 2; }, 'the next one'); t.ok(true, 'and again after it was closed');
  });
  await guard('4K', async () => {
    const dir = config('over-4k'), many = path.join(OUT, 'over-many'); fs.mkdirSync(many, { recursive: true });
    for (let i = 1; i <= 90; i++) fs.writeFileSync(path.join(many, `Film ${i}.mkv`), '');
    fs.writeFileSync(path.join(dir, 'grey.raw'), Buffer.alloc(384 * 211 * 4, 0x80));
    patch(dir, 'scripts/home/pictures.lua', 'function pictures.get(path, away, tall)\n', 'function pictures.get(path, away, tall)\n    if true then return mp.command_native({ "expand-path", "~~/grey.raw" }), 60 end\n');
    save(dir, 'settings.json', { folder: many });
    // A window can be no larger than the screen here: smaller units give the 2400 x 1350 of a 4K screen at 100 %.
    patch(dir, 'scripts/home/ui.lua', '0.85, 1.6)', '0.85, 1.6) / 1.5');
    const p = await Player.start(dir, IDLE, { size: '2560x1440' }); await home(p);
    await p.send('script-message-to', 'home', 'page', 'folder');
    for (const top of [0, 2]) {
      for (let i = 0; i < top; i++) { await p.send('mouse', 2000, 1000); await p.key('WHEEL_DOWN'); }
      const r = await p.report(), h = await p.get('osd-height'), cards = r.hits.filter(x => /^folder:in/.test(x.id)), pic = x => x.h - 46 * r.s;
      const visible = cards.filter(x => x.y + pic(x) > 68 * r.s + 1 && x.y < h - 9 * r.s - 1).length;
      t.ok(Math.round(r.w) === 2400 && visible > 40 && r.pictures === visible, `every card has its picture at ${r.w} x ${r.h} units: ${r.pictures} of ${visible}`);
    }
    await p.picture('look-folder-4K');
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
