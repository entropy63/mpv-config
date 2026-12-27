// node test/joined.js : Home, Settings, menu, subtitles, playback info and playlist in one mpv: one at a time, keys and card.
const { Player, clip, sleep, stopAll, suite, patch, make, idle, page, plays, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'joined-videos');
const A = clip(path.join(V, 'A.mkv')); clip(path.join(V, 'B.mkv'));
// Who has keys now. No site is asked: nobody is signed in here.
const KEYS = { subtitles: 'subtitles/subtitles-key', info: 'stats/__forced_', playlist: 'playlistmanager/closeplaylist' };
async function opened(p) {
  const b = (await p.get('input-bindings')).filter(b => b.priority >= 0), r = await p.report();
  return [...(r.open === 'page' ? [r.page] : r.open ? [r.open] : []), ...Object.keys(KEYS).filter(k => b.some(b => b.cmd.includes(KEYS[k])))];
}
const top = async (p, key) => ((await p.get('input-bindings')).filter(b => b.key === key && b.priority >= 0).sort((a, b) => b.priority - a.priority)[0] || { cmd: '' }).cmd;
const keys = async p => (await p.get('input-bindings')).filter(b => b.priority >= 0).map(b => `${b.key} ${b.cmd}`).sort();
const OPEN = { home: p => page(p, 'home'), settings: p => p.key('F2'), menu: p => p.key('MENU'), subtitles: p => p.key('Ctrl+d'),
  info: p => p.key('i'), playlist: p => p.key('Shift+ENTER') };
const end = async p => { await p.set('pause', false); await p.send('seek', 19.7, 'absolute', 'exact'); await p.until(() => p.get('eof-reached'), 'the end'); };

(async () => {
  await t.guard('one at a time', async () => {
    const p = await Player.start(make('joined-one').dir, [A, '--msg-level=all=debug']); await plays(p); await p.set('loop-file', 'inf');
    for (const o of Object.values(OPEN)) { await o(p); await p.until(async () => (await opened(p)).length, 'opening'); await p.key('ESC'); await p.until(async () => !(await opened(p)).length, 'closing'); }
    const all = async () => ({ keys: await keys(p), bar: await p.get('user-data/osc/visibility'), pause: await p.get('pause'), align: [await p.get('osd-align-x'), await p.get('osd-align-y'), await p.get('osd-margin-y')], hide: await p.get('cursor-autohide') });
    const before = await all();
    for (const [a, first] of Object.entries(OPEN)) for (const [b, second] of Object.entries(OPEN)) if (a !== b) {
      await first(p); await p.until(async () => (await opened(p)).join() === a, a);
      await second(p); // The menu belongs to a video: on a page its key does nothing.
      const now = b === 'menu' && 'home settings'.includes(a) ? a : b;
      await t.soon(() => opened(p), [now], `${a}, then ${b}`, 1500);
      await p.key('ESC'); await t.soon(() => opened(p), [], `${a}, then ${b}: Esc closes it`, 1500);
      for (let i = 0; i < 3 && (await opened(p)).length; i++) await p.key('ESC');
    }
    await t.soon(all, before, 'keys, bar, pause and messages as before');
    // The same key again closes.
    for (const a of ['settings', 'subtitles', 'info', 'playlist']) { await OPEN[a](p); await p.until(async () => (await opened(p)).join() === a, a); await OPEN[a](p); await t.soon(() => opened(p), [], a + ' twice'); }
    // The sign-in page belongs to Settings: that waits under it.
    const sites = async () => { await p.send('script-message-to', 'subtitles', 'open-sites'); await t.soon(() => opened(p), ['settings', 'subtitles'], 'signing in lies over Settings'); };
    await p.key('F2'); await sites(); await p.key('ESC'); await t.soon(() => opened(p), ['settings'], 'Esc goes back to Settings');
    t.ok((await top(p, 'ESC')).includes('home/'), 'which has the keys'); await sites(); await p.key('F2'); await t.soon(() => opened(p), ['settings'], 'so does F2');
    await sites(); await p.key('i'); await t.soon(() => opened(p), ['info'], 'the info closes both'); await p.key('ESC');
    await t.soon(all, before, 'and all is as before');
    // Everything was open once and is closed now: the video plays on alone. Before it, the bar goes.
    // ModernZ's own three with every picture, as in the version without Home.
    const lines = () => p.log.split('\n').filter(l => /Run command: /.test(l) && !/disable-section.*window-controls|target="thumbfast", args="clear"|overlay-remove.*id="42"/.test(l));
    let n = -1; await p.until(async () => { const was = n; n = lines().length; await sleep(1000); return was === n; }, 'silence');
    await sleep(5000); t.same(lines().slice(n), [], 'closed, no script does anything in 5 s of playing');
    await p.key('h'); await p.until(async () => (await opened(p)).join() === 'home' && await p.get('idle-active'), 'Home');
    for (const a of ['info', 'playlist', 'subtitles']) { await OPEN[a](p); await sleep(150); await t.soon(() => opened(p), ['home'], `no ${a} without a video`); }
  });
  await t.guard('the pointer and the console', async () => {
    const p = await Player.start(make('joined-pointer').dir, [A]); await plays(p); await p.set('loop-file', 'inf');
    const sites = async () => { await p.send('script-message-to', 'subtitles', 'open-sites'); await p.until(async () => (await opened(p)).includes('subtitles'), 'signing in'); };
    const hide = (want, what) => t.soon(() => p.get('cursor-autohide'), want, 'the pointer: ' + what, 1500);
    const closed = async what => { await p.until(async () => !(await opened(p)).length, 'closing'); await hide(500, what); };
    await hide(500, 'a video');
    // The first thing of the subtitle script is opened over a page.
    await p.key('F2'); await hide(false, 'Settings'); await sites(); await hide(false, 'signing in over it');
    await p.key('ESC'); await p.until(async () => (await opened(p)).join() === 'settings', 'Settings'); await hide(false, 'Settings again'); await p.key('ESC'); await closed('after both');
    await p.key('Ctrl+d'); await p.until(async () => (await opened(p)).join() === 'subtitles', 'the panel'); await hide(false, 'the search'); await p.key('ESC'); await closed('after the search');
    for (const [a, b] of [['settings', 'subtitles'], ['subtitles', 'settings'], ['menu', 'subtitles'], ['subtitles', 'menu']]) {
      await OPEN[a](p); await p.until(async () => (await opened(p)).join() === a, a); await OPEN[b](p); await p.until(async () => (await opened(p)).join() === b, b);
      await sleep(100); await hide(false, `${a}, then ${b}`); await p.key('ESC'); await closed(`after ${a} and ${b}`);
    }
    await p.key('F2'); await p.key('i'); await p.until(async () => (await opened(p)).join() === 'info', 'the info'); await hide(500, 'the info'); await p.key('ESC');
    // mpv's console and its menu, behind them and with all the keys.
    const console_open = async () => (await p.get('input-bindings')).some(b => b.section === 'input_forced_console' && b.priority >= 0);
    await p.key('`'); await t.soon(console_open, true, 'over a video the console opens'); await p.key('ESC'); await t.soon(console_open, false, 'and closes');
    for (const [name, open] of [...['home', 'history', 'folder', 'settings', 'keys'].map(n => [n, () => page(p, n)]), ['menu', () => p.key('MENU')], ['subtitles', () => p.key('Ctrl+d')], ['signing in', sites]]) {
      await open(); const before = await opened(p); t.ok(before.length, name + ' is open');
      for (const k of ['`', 'Ctrl+p']) { await p.key(k); await sleep(80); t.ok(!await console_open(), `${k} on ${name}: no console`); }
      t.same(await opened(p), before, name + ' stays'); await p.key('ESC'); await p.until(async () => !(await opened(p)).length, 'closing');
    }
  });
  await t.guard('the card', async () => {
    const p = await Player.start(make('joined-card').dir, [A]); await plays(p); await p.until(async () => await p.get('playlist-count') > 1, 'the folder');
    const waits = async (what, close) => { await sleep(400); t.ok(!(await opened(p)).includes('next'), 'the card waits for ' + what); await close(); await t.soon(async () => (await opened(p)).includes('next'), true, 'and comes after ' + what); };
    const back = async () => { await p.send('seek', 5, 'absolute', 'exact'); await p.until(async () => !await p.get('eof-reached'), 'going back'); await p.settled(); };
    await p.key('Ctrl+d'); await p.until(async () => (await opened(p)).join() === 'subtitles', 'the panel'); await end(p);
    await waits('the subtitle search', () => p.key('ESC'));
    await p.key('Ctrl+d'); await t.soon(() => opened(p), ['subtitles'], 'the search over the card'); await p.key('ESC'); await t.soon(() => opened(p), ['next'], 'the card again');
    await back(); await p.send('script-message-to', 'subtitles', 'open-sites'); await p.until(async () => (await opened(p)).join() === 'subtitles', 'signing in'); await end(p);
    await waits('signing in', () => p.key('ESC'));
    await back(); const bound = key => p.until(async () => /stats/.test(await top(p, key)), key);
    await p.key('i'); await bound('4'); await p.key('4'); await bound('/'); await p.key('/'); await p.until(async () => /console/.test(await top(p, 'ESC')), 'the search of the info'); await end(p);
    await waits('the key search of the info', () => p.key('ESC')); t.same(await opened(p), ['next', 'info'], 'beside the info it may stand');
    await p.key('ESC'); await p.key('ESC'); await t.soon(() => opened(p), [], 'Esc closes both');
    await back(); await p.key('Shift+ENTER'); await p.until(async () => (await opened(p)).join() === 'playlist', 'the playlist'); await end(p); await waits('the playlist', () => p.key('ESC'));
  });
  await t.guard('keys taken by inputevent', async () => {
    const c = make('joined-taken');
    patch(c.dir, 'scripts/inputevent.lua', '"keys-taken")\n', '"keys-taken")\n    TOLD = (TOLD or 0) + 1; mp.set_property_native("user-data/told", TOLD)\n');
    const p = await Player.start(c.dir, [A]); await plays(p); await p.until(() => p.get('user-data/told'), 'inputevent');
    let ms = 310;
    const taken = async () => { const n = await p.get('user-data/told'); await p.set('input-doubleclick-time', ms++); await p.until(async () => await p.get('user-data/told') > n, 'inputevent'); };
    const has = async (who, what) => { await taken(); for (const k of ['MBTN_LEFT', 'MBTN_RIGHT']) await t.soon(async () => (await top(p, k)).match(/script-binding (\w+)/)[1], who, `${what}: ${k}`, 1500); };
    await p.key('Ctrl+d'); await p.until(async () => (await opened(p)).join() === 'subtitles', 'the panel'); await has('subtitles', 'the search'); await p.key('ESC');
    await p.key('F2'); await has('home', 'Settings'); await p.send('script-message-to', 'subtitles', 'open-sites'); await p.until(async () => (await opened(p)).includes('subtitles'), 'signing in');
    await has('subtitles', 'signing in over Settings'); await p.key('ESC'); await p.until(async () => (await opened(p)).join() === 'settings', 'Settings'); await sleep(50);
    t.ok((await top(p, 'MBTN_LEFT')).includes('home/'), 'Settings again');
  });
  await t.guard('the Keys page', async () => {
    const c = make('joined-keys'), conf = path.join(c.dir, 'input.conf');
    fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^#([iI] script-binding stats)/gm, '$1'));
    const p = await idle(c.dir); await page(p, 'keys'); const text = (await p.report()).text;
    t.same([(text.match(/Playback info/g) || []).length, /stays on/.test(text)], [1, false], 'the playback info has one line and one name');
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
