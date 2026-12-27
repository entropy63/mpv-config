// node test/pages.js : Home, History, My folder and the menu in a real mpv.
const { Player, config, clip, sleep, stopAll, suite, count_bar, OUT, read_json, written_at } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now();
const V = path.join(OUT, 'pages-videos'), dir = config('pages-config'), saved = path.join(dir, 'saved');
count_bar(dir);
const IDLE = ['--idle', '--force-window=yes'];
const read = f => read_json(path.join(saved, f));
const write = (f, v) => { fs.mkdirSync(saved, { recursive: true }); fs.writeFileSync(path.join(saved, f), typeof v === 'string' ? v : JSON.stringify(v)); };
const video = n => path.join(V, n);
const names = ['Part 2.mkv', 'Part 10.mkv', 'رحلة الصحراء.mkv', "{b1}bold{r} 'one' ;quit.mkv", '😀 party.mkv', 'Mountain trip.mkv',
  'A very long name that goes on and on and on, longer than any card is wide, and then some.mkv'];

async function open(...args) { return Player.start(dir, args); }
async function shut(p, what) {
  const bad = p.log.split('\n').filter(l => /\[home\]|stack traceback/.test(l) && !/damaged/.test(l));
  t.same(bad.slice(0, 3), [], what + ': no errors');
  await p.stop();
}
const page = (p, name) => p.send('script-message-to', 'home', 'page', name).then(() => p.settled());
const playing = (p, file) => p.until(async () => await p.get('path') === file && await p.get('time-pos') != null && (await p.report()).open !== 'page', file + ' to play');
const at_home = p => p.until(async () => { const r = await p.report(); return r.open === 'page' && r.page === 'home' && r.text && r; }, 'Home');

(async () => {
  fs.rmSync(V, { recursive: true, force: true });
  names.forEach((n, i) => clip(video(n), { hue: i * 50 }));
  for (let i = 1; i <= 8; i++) clip(video(`Night train/Night train S01E0${i}.mkv`), { hue: 300 });
  clip(video('gone.mkv')); clip(video('فيلم/Kurz.mkv')); fs.writeFileSync(video('فيلم/Broken.mkv'), 'no video');

  // Nothing saved yet, then damaged files.
  let p = await open(...IDLE), r = await at_home(p);
  t.ok(r.text.includes('Videos you did not finish wait here.') && r.text.includes('Choose a folder'), 'empty Home');
  await p.picture('pages-empty');
  await p.key('RIGHT'); await p.key('DOWN');
  t.ok((await p.report()).hot, 'arrow keys begin somewhere');
  const pick = path.join(dir, 'scripts/home/pick.ps1'), real = fs.readFileSync(pick);
  fs.writeFileSync(path.join(dir, 'answer.txt'), video('فيلم'));
  fs.writeFileSync(pick, '[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; [Console]::Out.Write([IO.File]::ReadAllText("$PSScriptRoot/../../answer.txt"))');
  await p.click('home:choose');
  await p.until(async () => (await p.report()).text.includes('Kurz.mkv'), 'the chosen folder');
  t.same(read('settings.json').folder, video('فيلم'), 'choosing a folder keeps it');
  await p.click('folder:in1'); await p.until(async () => (await p.report()).text.includes('could not be played'), 'the note');
  t.ok(await p.until(() => p.get('idle-active'), 'idle') && (await p.report()).page === 'folder', 'a broken video says so and the page stays');
  await p.picture('pages-broken');
  fs.writeFileSync(pick, real);
  await shut(p, 'empty');
  write('settings.json', '{"folder": "C:\\\\x", "next": fal'); write('history.json', '[1, 2');
  p = await open(...IDLE); r = await at_home(p);
  t.ok(r.text.includes('Choose a folder') && fs.existsSync(path.join(saved, 'settings.json.broken')) && fs.existsSync(path.join(saved, 'history.json.broken')), 'damaged files count as empty and are kept aside');
  await shut(p, 'damaged');
  write('settings.json', { folder: 7, hold: 'fast', keys: [1, { a: 2 }], sound: ['Klingon'], next: 'yes' }); write('history.json', { items: [3, { path: 5 }, {}] });
  p = await open(...IDLE); await at_home(p); await page(p, 'settings');
  t.ok((await p.report()).text.includes('2x'), 'wrong values are left out');
  await shut(p, 'wrong values');

  // Going on, order, finished, removed.
  const now = Math.floor(Date.now() / 1000);
  write('settings.json', { folder: V });
  write('history.json', { items: [
    { path: video('gone.mkv'), length: 20, pos: 9, time: now - 100 }, { path: video(names[0]), length: 20, pos: 6, time: now - 200 },
    { path: video(names[2]), length: 20, pos: 12, time: now - 90000 }, { path: 'Z:\\not here\\Old film.mkv', length: 5400, pos: 1000, time: now - 400000 }] });
  fs.rmSync(video('gone.mkv'));
  p = await open(...IDLE); r = await at_home(p);
  t.ok(!r.text.includes('gone.mkv'), 'Home leaves out what is gone');
  await p.until(async () => (await p.report()).pictures >= 6, 'the pictures');
  await p.click('home:go1'); await playing(p, video(names[0]));
  t.ok(await p.get('time-pos') >= 5.9 && await p.get('time-pos') < 9, 'goes on at 6 s: ' + await p.get('time-pos'));
  t.same(await p.get('pause'), false, 'and plays');
  const wide = await p.get('osd-width');
  await p.set('pause', true); await p.send('seek', 11, 'absolute', 'exact'); await p.until(async () => Math.abs(await p.get('time-pos') - 11) < 0.3, 'the seek');
  await p.key('h'); r = await at_home(p);
  t.same(await p.get('osd-width'), wide, 'the window keeps its size at Home');
  t.ok(Math.abs(read('history.json').items[0].pos - 11) < 0.3, 'place kept when leaving: ' + read('history.json').items[0].pos);
  await p.key('ENTER'); await playing(p, video(names[0]));
  t.ok(Math.abs(await p.get('time-pos') - 11) < 2, 'Enter goes on with the last one');
  await p.send('seek', 19.8, 'absolute', 'exact');
  await p.until(async () => (await p.report()).open === 'next', 'the card'); await p.key('ESC');
  await p.key('h'); r = await at_home(p);
  t.ok(read('history.json').items[0].done === true && !r.text.slice(0, r.text.indexOf('My folder', 40)).includes('Part 2'), 'finished leaves Continue watching');
  await p.picture('pages-home');
  await page(p, 'history'); r = await p.report();
  const order = ['Part 2.mkv', 'gone.mkv', 'رحلة الصحراء.mkv', 'Old film.mkv'].map(n => r.text.indexOf(n));
  t.ok(order.every((v, i) => v >= 0 && (!i || v > order[i - 1])), 'newest first: ' + order);
  t.ok(r.text.includes('Watched to the end') && r.text.includes('Not found'), 'finished and removed are marked');
  await p.click('history:2'); r = await p.report();
  t.ok(r.text.includes('is not there any more') && await p.get('idle-active'), 'a removed file says so');
  await p.picture('pages-history');
  await p.click('history:2x'); t.same(read('history.json').items.length, 3, 'remove one');
  await p.click('history:clear'); await p.picture('pages-clear'); await p.key('ESC'); t.same(read('history.json').items.length, 3, 'clearing asks first');

  // The folder: order, difficult names, subfolder and back, opening.
  await page(p, 'folder'); r = await p.report();
  // The window holds the folders and two rows of videos: the rest comes with the wheel.
  await p.send('mouse', 640, 300); for (let i = 0; i < 12; i++) await p.key('WHEEL_DOWN');
  const lines = [r.text, (await p.report()).text].map(x => x.replace(/\u2060|\\(?=\{)/g, '').split('\n')), text = [...new Set(lines.flat())].join('\n');
  await p.picture('pages-folder-below'); for (let i = 0; i < 12; i++) await p.key('WHEEL_UP');
  t.ok(text.indexOf('Night train') < text.indexOf('Part 2.mkv') && text.indexOf('Part 2.mkv') < text.indexOf('Part 10.mkv'), 'folders first, 2 before 10');
  for (const n of names.slice(0, 6)) t.ok(text.includes(n), 'shown whole: ' + n);
  t.ok(text.includes('…'), 'the long name is cut');
  await p.picture('pages-folder');
  await p.click('folder:in1'); r = await p.report(); t.ok(r.text.includes('S01E08') && r.text.includes('Night train'), 'subfolder');
  await p.key('ESC'); r = await p.report(); t.ok(r.text.includes('Part 2.mkv'), 'Escape goes back up');
  const place = text.split('\n').filter(l => /\.mkv$|^A very long/.test(l)).findIndex(l => l.startsWith('{b1}'));
  await p.send('mouse', 640, 300); for (let i = 0; i < 12; i++) await p.key('WHEEL_DOWN');
  await p.click('folder:in' + (place + 3)); await playing(p, video(names[3]));
  t.ok(true, 'a name with braces, quotes and ;quit opens'); 

  // Everything closed: nothing drawn, nothing written for 5 s.
  await p.send('mouse', 640, 300); await sleep(300);
  const stamp = written_at(path.join(saved, 'history.json'));
  await p.send('seek', 3, 'absolute'); await p.until(() => written_at(path.join(saved, 'history.json')) > stamp, 'saving'); const written = written_at(path.join(saved, 'history.json'));
  { let n = -1; await p.until(async () => { const was = n; n = await p.get('user-data/bar'); await sleep(400); return n === was; }, 'the bar to go'); }
  const drawn = async () => [(await p.report()).draws, await p.get('user-data/bar')], before = await drawn();
  await sleep(5000);
  t.same(await drawn(), before, 'draws of the pages and of the bar in 5 s of playing');
  t.ok(written > stamp && written_at(path.join(saved, 'history.json')) === written, 'saved once after a jump, then not');

  // Short and held right click, the menu.
  await p.send('mouse', 420, 92);
  await p.send('keydown', 'MBTN_RIGHT'); await sleep(60); await p.send('keyup', 'MBTN_RIGHT');
  await p.until(async () => (await p.report()).open === 'menu', 'the menu'); r = await p.report(); t.ok(r.open === 'menu' && r.text.includes('Speed: normal') && r.text.includes('Shift') === false, 'short right click: menu');
  await p.point('main:subs'); await p.until(async () => (await p.report()).text.includes('Find subtitles online'), 'the submenu'); r = await p.report(); t.ok(r.text.includes('Find subtitles online') && r.text.includes('Ctrl+D'), 'submenu');
  await p.picture('pages-menu');
  await p.click('main:speed'); await p.until(async () => (await p.report()).text.includes('1.5'), 'the speeds'); await p.click('under:5'); t.same([await p.get('speed'), (await p.report()).open], [1.5, ''], 'speed from the menu');
  await p.set('speed', 1);
  await p.send('mouse', 640, 300); await p.send('keydown', 'MBTN_RIGHT'); await t.soon(() => p.get('speed'), 2, 'held right button: 2x'); await p.send('keyup', 'MBTN_RIGHT');
  await t.soon(async () => [await p.get('speed'), (await p.report()).open], [1, ''], 'held right button: 2x until let go, no menu'); // more in held.js
  await p.key('MENU'); for (const k of ['DOWN', 'RIGHT']) await p.key(k); r = await p.report();
  t.ok(r.open === 'menu' && r.hot === 'under:1', 'menu by keys: ' + r.hot); await p.key('LEFT'); await p.key('ESC'); t.same((await p.report()).open, '', 'Escape closes it');

  await shut(p, 'long session');
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
