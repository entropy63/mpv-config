// node test/held.js [fresh] [closed] [faster] [card] : the held right button, strictly. 30 presses in each state; the time is taken inside
// inputevent.lua. A miss leaves its bindings and mpv's own input log in test/out/held-miss-*.
const { Player, config, clip, sleep, stopAll, suite, patch, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), N = 30, given = process.argv.slice(2), film = clip(path.join(OUT, 'held/a.mkv'), { secs: 60 });
const times = {}; let misses = 0;

function made(name) {
  const dir = config(name);
  patch(dir, 'scripts/inputevent.lua', '    if event == "down" then\n', '    if event == "down" then\n        DOWN = mp.get_time()\n');
  patch(dir, 'scripts/inputevent.lua', '    command(cmd)\nend\n\nfunction InputEvent:handler', '    command(cmd)\n    if event == "press" then mp.set_property_native("user-data/held", (mp.get_time() - DOWN) * 1000) end\nend\n\nfunction InputEvent:handler');
  return dir;
}
async function start(dir) {
  const p = await Player.start(dir, [film, '--loop-file=inf', '--msg-level=input=trace', `--log-file=${dir}/log.txt`]);
  await p.until(async () => await p.get('time-pos') > 0, 'playing'); return p;
}
async function press(p, dir, state, i, speed) {
  await p.set('user-data/held', 0);
  await p.send('keydown', 'MBTN_RIGHT');
  let ms = 0; for (const end = Date.now() + 1500; !ms && Date.now() < end; await sleep(10)) ms = await p.get('user-data/held');
  const during = await p.get('speed'), bindings = await p.get('input-bindings');
  await p.send('keyup', 'MBTN_RIGHT'); await sleep(70);
  const after = await p.get('speed'), open = (await p.report()).open;
  const fine = ms >= 280 && ms <= 450 && during === speed && after === 1 && open === '';
  (times[state] = times[state] || []).push(ms);
  if (!fine) {
    const to = path.join(OUT, `held-miss-${++misses}`); fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(to + '/bindings.json', JSON.stringify(bindings, null, 1)); fs.copyFileSync(dir + '/log.txt', to + '/log.txt');
  }
  t.ok(fine, `${state}, press ${i}: ${ms.toFixed(0)} ms, ${during}x, then ${after}x, open "${open}"`);
  await p.set('speed', 1);
}
const STATES = {
  async fresh() {
    const dir = made('held-fresh');
    for (let i = 0; i < N; i++) { const p = await start(dir); await p.send('mouse', 640, 300); await press(p, dir, 'fresh start', i, 2); await p.stop(); }
  },
  closed: () => settings('held-closed', async () => { }, 'page just closed', 2),
  async faster() {
    const pick = async (p, n) => { await p.click('settings:hold'); await p.click('popup:' + n); };
    const p = await settings('held-faster', async (p, i) => { await pick(p, i % 2 ? 4 : 5); await pick(p, 6); }, 'just set to 3x', 3);
    // A new setting while the button is down.
    for (const wait of [80, 250, 290, 305, 320, 450]) {
      await p.send('keydown', 'MBTN_RIGHT'); await sleep(wait);
      await p.send('script-message-to', 'inputevent', 'bind', 'MBTN_RIGHT', '{"press":"no-osd set speed 2; set pause no"}');
      await sleep(500 - wait); await p.send('keyup', 'MBTN_RIGHT'); await sleep(100);
      t.same([await p.get('speed'), (await p.report()).open], [1, ''], `a new setting ${wait} ms after pressing`); await p.set('speed', 1);
    }
  },
  card: () => settings('held-card', p => p.click('settings:hwdec'), 'graphics card just switched', 2),
};
// Something done on the Settings page, Esc, and a press right after it or up to 100 ms later.
async function settings(name, act, state, speed) {
  const dir = made(name), p = await start(dir);
  for (let i = 0; i < N; i++) {
    await p.key('F2'); await p.until(async () => (await p.report()).open === 'page', 'the page'); await act(p, i);
    await p.send('keypress', 'ESC'); await sleep(Math.max(0, i - 9) * 5); await press(p, dir, state, i, speed);
  }
  return p;
}
(async () => {
  for (const s of given.length ? given : Object.keys(STATES)) { await STATES[s](); await stopAll(); }
})().then(() => {
  for (const [s, a] of Object.entries(times)) { a.sort((x, y) => x - y); console.log(`  ${s}: ${a.length} presses, ${a[0].toFixed(0)} to ${a[a.length - 1].toFixed(0)} ms`); }
  t.end(since);
}).catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
