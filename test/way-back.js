// node test/way-back.js : a page over a video has a button back to it; small subtitle sizes.
const { clip, stopAll, suite, make, idle, page, plays, Player, OUT } = require('./lib');
const path = require('path');
const t = suite(), since = Date.now(), V = clip(path.join(OUT, 'way-back.mkv'), { hue: 200 });
const has = async p => (await p.report()).hits.some(h => h.id === 'nav:video');
(async () => {
  const c = make('way-back-config');
  await t.guard('without a video', async () => { const p = await idle(c.dir); t.ok(!await has(p) && (await p.report()).text.includes('mpv'), 'Home without a video has the name, no way back'); await p.stop(); });
  await t.guard('over a video', async () => {
    const p = await Player.start(c.dir, [V]); await plays(p);
    for (const name of ['settings', 'keys', 'history', 'folder', 'home']) {
      await page(p, name); await p.until(() => has(p), 'the button on ' + name);
      if (name === 'settings') await p.picture('way-back');
      await p.click('nav:video');
      await t.soon(async () => [(await p.report()).open === 'page', await p.get('path') === V, await p.get('pause')], [false, true, false], name + ': back to the playing video');
    }
    await p.set('pause', true); await page(p, 'settings'); await p.until(() => has(p), 'the button'); await p.click('nav:video');
    await t.soon(async () => [(await p.report()).open === 'page', await p.get('pause')], [false, true], 'a paused video stays paused');
    await page(p, 'settings'); await p.click('settings:size'); await p.settled(); await p.picture('way-back-sizes');
    const r = await p.report(); t.ok(['16', '20', '24', '28'].every(n => new RegExp('(^|\\D)' + n + '(\\D|$)').test(r.text)), 'small sizes are offered');
    const all = r.hits.filter(h => /size/.test(h.id)); t.ok(all.every(h => h.y >= 0 && h.y + h.h <= (r.h || 720) * r.s + 1), 'the list fits in the window');
    console.log(JSON.stringify(all.map(h => h.id)));
    const bad = p.log.split('\n').filter(l => /\[home\]|stack traceback/.test(l)); t.same(bad.slice(0, 3), [], 'no errors');
  });
  await stopAll(); t.end(since);
})();
