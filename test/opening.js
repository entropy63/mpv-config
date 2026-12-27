// node test/opening.js : "Skip the opening", its seconds in Settings, and that it never skips into the next video.
const { Player, config, clip, sleep, stopAll, suite, read_json, line, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'opening-videos'), film = clip(path.join(V, 'One.mkv'), { secs: 400 }), next = clip(path.join(V, 'Two.mkv'), { secs: 60 });
const start = async (dir, args = [film], o) => { const p = await Player.start(dir, ['--pause', '--start=0', ...args], o); await p.until(async () => await p.get('time-pos') != null, 'the video'); return p; };
const near = (what, is, to, by = 1.5) => t.ok(Math.abs(is - to) <= by, `${what}: ${is} instead of ${to}`);
const at = async (p, to) => { await p.send('seek', to, 'absolute+exact'); await p.until(async () => !await p.get('seeking') && Math.abs(await p.get('time-pos') - to) < 0.5, 'at ' + to); };
const after = async (p, key) => { await p.key(key); await sleep(80); await p.until(async () => !await p.get('seeking'), 'the jump'); await sleep(60); return p.get('time-pos'); };
const said = p => p.log.split('\n').filter(l => /Skipped \d+ s|seconds left/.test(l)).length;
const errors = p => t.same(p.log.split('\n').filter(l => /\[home\]|stack traceback|Lua error/.test(l)).slice(0, 3), [], 'no errors');
const input = (dir, fn) => { const f = path.join(dir, 'input.conf'); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
// The one before it would come back.
const gone = file => { fs.rmSync(file, { force: true }); fs.rmSync(file + '.old', { force: true }); };
const settings = async p => { await p.key('F2'); await p.until(async () => (await p.report()).page === 'settings', 'Settings'); };

(async () => {
  await t.guard('the seconds', async () => {
    const dir = config('opening'), conf = fs.readFileSync(path.join(dir, 'input.conf'), 'utf8'), file = path.join(dir, 'saved/settings.json'); let p = await start(dir, ['--msg-level=cplayer=trace', film]);
    near('85 at first', await after(p, 'UP'), 85); t.ok(said(p) > 0 && p.log.includes('Skipped 85 s'), 'it says so'); await p.picture('opening-said');
    await settings(p); let r = await p.report(); t.ok(r.text.includes('Skip the opening') && r.text.includes('85 s'), 'the row'); await line(p, 'settings:opening:plus'); await p.click('settings:opening:plus'); await t.soon(() => read_json(file).opening, 95, 'saved'); await p.picture('settings-opening');
    await p.click('settings:opening:minus'); await t.soon(() => read_json(file).opening, 90, 'and less'); await p.key('F1'); await p.until(async () => (await p.report()).text.includes('Skip the opening (90 seconds)'), 'the Keys page shows it');
    await p.key('ESC'); await at(p, 0); near('at once', await after(p, 'UP'), 90); await p.key('F1'); await line(p, 'keys:opening'); await p.key('k'); await p.key('ESC'); await at(p, 0); near('on another key', await after(p, 'k'), 90); near('the old key is free', await after(p, 'UP'), 90); errors(p); await p.stop();
    p = await start(dir); near('after a restart', await after(p, 'k'), 90); await settings(p); await line(p, 'settings:opening:minus');
    // The ends, holding, and by keyboard.
    for (const [from, id, to] of [[300, 'plus', 300], [5, 'minus', 5], [10, 'minus', 5]]) { await p.stop(); fs.writeFileSync(file, JSON.stringify({ opening: from })); p = await start(dir); await settings(p); await line(p, 'settings:opening:' + (id === 'plus' ? 'minus' : 'plus')); await p.click('settings:opening:' + (id === 'plus' ? 'plus' : 'minus')).catch(() => { }); await t.soon(() => read_json(file).opening, id === 'plus' ? 300 : from, `${id} at ${from}`); }
    await p.point('settings:opening:plus'); await p.send('keydown', 'MBTN_LEFT'); await sleep(1100); await p.send('keyup', 'MBTN_LEFT'); const before = read_json(file).opening; await p.until(() => read_json(file).opening !== before, 'one saving after the steps', 6000); const held = read_json(file).opening; t.ok(held >= 25 && held <= 65, 'holding goes on: ' + held); await sleep(300); t.same(read_json(file).opening, held, 'and ends');
    // Closed right after a press: saved all the same.
    { const q = await start(config('opening-quit')), f = path.join(OUT, 'opening-quit/saved/settings.json'); await settings(q); await line(q, 'settings:opening:plus'); await q.stop(); t.same(read_json(f).opening, 90, 'closed at once: saved'); }
    await p.key('RIGHT'); await p.key('LEFT'); t.ok(/settings:opening/.test((await p.report()).hot), 'the arrow keys reach it'); await p.key('ENTER'); await t.soon(() => Math.abs(read_json(file).opening - held), 5, 'Enter: one step'); errors(p); await p.stop();
    for (const bad of [7, 'x', 4, 1000]) { fs.writeFileSync(file, JSON.stringify({ opening: bad })); p = await start(dir); near('a file with ' + bad, await after(p, 'UP'), bad === 7 ? 7 : 85); await p.stop(); }
    gone(file); t.same(fs.readFileSync(path.join(dir, 'input.conf'), 'utf8'), conf, 'input.conf is as it was');
    // The person's own line: another number, another key, two keys, none.
    input(dir, s => s.replace(/^UP .*$/m, 'UP seek 87 # mine\nCtrl+o no-osd seek 87')); p = await start(dir); near('an own number', await after(p, 'UP'), 87); await at(p, 0); near('on both keys', await after(p, 'Ctrl+o'), 87); await settings(p); await line(p, 'settings:opening:plus'); await t.soon(() => read_json(file).opening, 90, 'the next step from 87'); await p.key('ESC'); await at(p, 0); near('both follow', await after(p, 'Ctrl+o'), 90); errors(p); await p.stop(); gone(file);
    input(dir, s => s.replace(/^UP .*$/m, 'UP seek 30').replace(/^Ctrl\+o .*$/m, '')); p = await start(dir); near('an own jump of another kind stays one', await after(p, 'UP'), 30); await p.key('F1'); await p.until(async () => (await p.report()).text.includes('Forward 30 seconds'), 'its line'); t.ok((await p.report()).text.includes('Skip the opening (85 seconds)'), 'and the opening waits for a key'); errors(p); await p.stop();
  });

  await t.guard('the end of a video', async () => {
    const dir = config('opening-end'), p = await start(dir, ['--msg-level=cplayer=trace', film, next]);
    for (const from of [390, 330, 316, 398]) { await at(p, from); near(`from ${from} of 400: it stays`, await after(p, 'UP'), from, 0.6); t.same(await p.get('playlist-pos'), 0, 'the same video'); }
    t.ok(/Only \d+ seconds left/.test(p.log), 'it says why'); await at(p, 300); near('from 300 it still goes', await after(p, 'UP'), 385); t.same(await p.get('playlist-pos'), 0, 'the same video');
    // Twice in a row, faster than mpv follows; and held down.
    await at(p, 0); await p.send('keypress', 'UP'); await p.send('keypress', 'UP'); await sleep(500); near('two quick presses', await p.get('time-pos'), 170, 3); for (let r = 0; r < 5; r++) { await p.send('seek', 10 * r, 'absolute+exact'); p.send('keypress', 'UP'); for (let i = 0; i < 8; i++) p.send('keypress', 'UP'); await sleep(300); } await sleep(700); t.same(await p.get('playlist-pos'), 0, 'eight quick presses stay in the video'); t.ok(await p.get('time-pos') < 398, 'before its end');
    await at(p, 0); await p.send('keydown', 'UP'); await sleep(900); await p.send('keyup', 'UP'); await sleep(200); near('held down: once', await p.get('time-pos'), 85, 2);
    await p.send('playlist-play-index', 1); await p.until(async () => await p.get('duration') < 100 && await p.get('time-pos') != null, 'the short one'); await at(p, 1); near('a video shorter than the opening', await after(p, 'UP'), 1, 0.6); errors(p); await p.stop();
  });
  await stopAll(); t.end(since);
})();
