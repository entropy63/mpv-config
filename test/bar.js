// node test/bar.js : ModernZ's bar always gets its clicks. mpv's own bar uses the same names for its keys: loaded and taken away
// again at the same moment, it took ModernZ's with it in 15 of 80 starts.
const { Player, clip, sleep, stopAll, suite, make, bar_places, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now();
(async () => {
  await t.guard('the bar', async () => {
    const f = clip(path.join(OUT, 'menus-videos', 'Episode 1.mkv'), { hue: 70 }), c = make('bar'), log = path.join(c.dir, 'log.txt');
    for (let i = 1; i <= 8; i++) {
      const p = await Player.start(c.dir, ['--pause', `--log-file=${log}`, f]); await p.until(async () => (await p.get('time-pos')) != null, 'the file'); await p.settled();
      const own = [...new Set((await p.get('input-bindings')).filter(b => b.owner === 'modernz').map(b => b.section))], said = fs.readFileSync(log, 'utf8');
      t.ok(/modernz\.lua/.test(said) && !/@osc\.lua/.test(said), `start ${i}: mpv's own bar is not loaded`);
      t.same(['input', 'showhide', 'window-controls'].filter(s => !own.includes(s)), [], `start ${i}: the keys of the bar are there`);
      await p.stop();
    }
  });
  // Scripts load side by side. Whoever claims the left button last lies on top: inputevent.lua after ModernZ, as on a busy disk.
  await t.guard('inputevent.lua loads last', async () => {
    const f = clip(path.join(OUT, 'menus-videos', 'Episode 1.mkv'), { hue: 70 }), c = make('bar-last'); bar_places(c.dir);
    const late = path.join(c.dir, 'scripts', 'inputevent.lua'), code = fs.readFileSync(late, 'utf8'); fs.writeFileSync(late, 'mp.add_timeout(0.7, function()\n' + code + '\nend)\n');
    const p = await Player.start(c.dir, ['--pause', f]);
    const left = async who => Math.max(-1, ...(await p.get('input-bindings')).filter(b => b.key === 'MBTN_LEFT' && b.owner === who && /input$|inputevent$/.test(b.section)).map(b => b.priority));
    await p.until(async () => await left('inputevent') >= 0, 'the late script'); await p.settled();
    await t.soon(async () => await left('modernz') > await left('inputevent'), true, 'the bar lies on top of it');
    const at = await p.until(async () => { await p.set('user-data/places', {}); await p.send('script-message-to', 'modernz', 'bar-places'); await p.settled(); return (await p.get('user-data/places') || {}).tog_playlist; }, 'the bar'); await p.send('mouse', Math.round(at.x + at.w / 2), Math.round(at.y + at.h / 2)); await sleep(100);
    await p.send('keydown', 'MBTN_LEFT'); await sleep(20); await p.send('keyup', 'MBTN_LEFT'); await t.soon(async () => (await p.report()).open, 'menu', 'a click on its button opens the menu'); await p.stop();
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
