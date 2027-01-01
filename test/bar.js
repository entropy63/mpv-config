// node test/bar.js : ModernZ's bar always gets its clicks. mpv's own bar uses the same names for its keys: loaded and taken away
// again at the same moment, it took ModernZ's with it in 15 of 80 starts.
const { Player, clip, stopAll, suite, make, OUT } = require('./lib');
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
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
