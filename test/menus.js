// node test/menus.js [bar | lists | away | long | small | words] : what opens from the bar over a video, the messages and the labels.
const { Player, clip, sleep, stopAll, suite, make, page, plays, patch, rival, bar_places, count_bar, bar_takes_clicks, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const t = suite(), since = Date.now(), V = path.join(OUT, 'menus-videos'), only = process.argv[2];
const part = async (name, what, fn) => { if (!only || only === name) await t.guard(what, fn); };
const film = (name, hue = 70) => clip(path.join(V, name), { hue });
fs.mkdirSync(V, { recursive: true });
const beside = (name, text) => { const f = path.join(V, name); fs.writeFileSync(f, text); return f; };
const CHAPTERS = beside('chapters.txt', ';FFMETADATA1\n' + ['Opening', '', 'مقدمة الفصل', 'The long way home through the mountains and all the way back again'].map((n, i) => `[CHAPTER]\nTIMEBASE=1/1\nSTART=${i * 5}\nEND=${i * 5 + 5}\ntitle=${n}\n`).join(''));
const srt = name => beside(name, '1\n00:00:00,000 --> 00:00:19,000\nHello\n');
const SUBS = [srt('a.srt'), srt('b.srt')].map(f => '--sub-file=' + f);

// The time from a click on the bar (or a message) to the list on the screen, as mpv's own clock has it: user-data/took.
function clock(dir) {
  patch(dir, 'scripts/modernz.lua', 'mp.command(string.format("%s %.1f %.1f %.1f", command', 'mp.set_property_native("user-data/clicked", mp.get_time()); mp.command(string.format("%s %.1f %.1f %.1f", command');
  patch(dir, 'scripts/home/ui.lua', '    ui.draws = ui.draws + 1\n', `    ui.draws = ui.draws + 1
    local from = mp.get_property_native("user-data/clicked")
    if from then mp.set_property_native("user-data/took", (mp.get_time() - from) * 1000); mp.del_property("user-data/clicked") end\n`);
  const at = '    left, right, top = tonumber(left), tonumber(right), tonumber(top)\n';
  patch(dir, 'scripts/home/main.lua', at, '    if not mp.get_property_native("user-data/clicked") then mp.set_property_native("user-data/clicked", mp.get_time()) end\n' + at);
}
function config(name, options = '') {
  const c = make(name); bar_places(c.dir); clock(c.dir);
  fs.appendFileSync(path.join(c.dir, 'script-opts/modernz.conf'), '\n' + options);
  return c;
}
const places = async p => { await p.set('user-data/places', {}); await p.send('script-message-to', 'modernz', 'bar-places'); await p.settled(); return await p.get('user-data/places') || {}; };
// Until the bar has taken in what the file has: its buttons move.
const ready = async p => { await p.until(async () => (await p.get('time-pos')) != null, 'the file'); for (let was, now = 1; was !== now;) { was = now; await sleep(200); now = JSON.stringify(await places(p)); } };
const mouse = async (p, x, y) => { await p.send('mouse', Math.round(x) + 1, Math.round(y)); await p.send('mouse', Math.round(x), Math.round(y)); await p.settled(); };
// Moves onto a button of the bar; its place.
async function over(p, name) {
  const { w, h } = await p.get('osd-dimensions');
  const at = await p.until(async () => { const b = (await places(p))[name]; if (!b) { await mouse(p, w / 2, h - 8); await sleep(30); } return b; }, 'the button ' + name, 4000);
  await mouse(p, at.x + Math.min(at.w / 2, 40), at.y + at.h / 2);
  await sleep(60); await bar_takes_clicks(p);
  return at;
}
const press = async (p, key) => { await p.send('keydown', key); await sleep(20); await p.send('keyup', key); await p.settled(); };
const open = async p => { const r = await p.report(); return r.open; };
const shut = async p => { await p.key('ESC'); await p.until(async () => !await open(p), 'closing', 2000); };
// What all open lists take of the window.
const box = r => ({ x: Math.min(...r.walls.map(w => w[0])), y: Math.min(...r.walls.map(w => w[1])), right: Math.max(...r.walls.map(w => w[2])), bottom: Math.max(...r.walls.map(w => w[3])) });
// One slow one is another program on this PC.
const quick = (ms, what) => { const all = [...ms].sort((a, b) => a - b), said = ms.map(n => n.toFixed(1)).join(' ') + ' ms'; t.ok(ms.length && all[Math.max(0, all.length - 2)] < 50 && all[all.length >> 1] < 50, what + ': ' + said); console.log(what + ': ' + said); };
const errors = p => t.same(p.log.split('\n').filter(l => /\[home\]|\[modernz\]|stack traceback|Lua error/.test(l)).slice(0, 3), [], 'no errors');

// The pixels of a picture that Windows took.
function pixels(file) {
  const b = fs.readFileSync(file), parts = []; let at = 8, w, h, n;
  while (at < b.length) {
    const size = b.readUInt32BE(at), kind = b.toString('latin1', at + 4, at + 8);
    if (kind === 'IHDR') { w = b.readUInt32BE(at + 8); h = b.readUInt32BE(at + 12); n = b[at + 17] === 6 ? 4 : 3; }
    if (kind === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * n, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const how = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? out[y * row + x - n] : 0, up = y ? out[(y - 1) * row + x] : 0, c = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c);
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][how];
    }
  }
  return { w, h, at: (x, y) => { const i = (y * w + x) * n; return [out[i], out[i + 1], out[i + 2]]; } };
}
// How many pixels differ outside of the given places, and where.
function differ(a, b, but = []) {
  let n = 0, most = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    if (but.some(r => x >= r[0] && x < r[2] && y >= r[1] && y < r[3])) continue;
    const q = b.at(x, y), d = Math.max(...a.at(x, y).map((v, i) => Math.abs(v - q[i])));
    if (d) { n++; most = Math.max(most, d); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return n ? `${n} pixels by up to ${most} of 255 in ${x0},${y0} to ${x1},${y1}` : 'none';
}

// The bar as it was before messages and labels had a box, or BAR_BEFORE=<folder of a config> from another version.
function before() {
  if (process.env.BAR_BEFORE) {
    const was = process.env.TEST_CONFIG; process.env.TEST_CONFIG = process.env.BAR_BEFORE;
    const c = make('menus-before'); bar_places(c.dir); process.env.TEST_CONFIG = was || ''; if (!was) delete process.env.TEST_CONFIG;
    return c;
  }
  const c = make('menus-before'); bar_places(c.dir);
  const conf = path.join(c.dir, 'mpv.conf');
  fs.writeFileSync(conf, fs.readFileSync(conf, 'utf8').replace(/^osd-(font=|color|border|back|shadow).*$/gm, '') + "\nosd-font='Source Sans Pro SemiBold'\nosd-color='#CCFFFFFF'\nosd-border-color='#DD322640'\n");
  patch(c.dir, 'script-opts/modernz.conf', '\nfont=Arial\n', '\nfont=mpv-osd-symbols\n');
  patch(c.dir, 'scripts/modernz.lua', '"{\\\\rDefault\\\\3c&H402632&}" .. element.layout.style', 'element.layout.style');
  return c;
}

(async () => {
  await part('bar', 'the bar is the same', async () => {
    const odd = film('Episode é ж 5 – حلقة طويلة 映画 한국 ♪ 😀 [x].mkv', 140), plain = film('Episode 1.mkv');
    const old = before(), now = config('menus-now');
    // ModernZ draws what is on one level in whatever order: where the glow of the title and the line below it meet, that shows.
    for (const c of [old, now]) patch(c.dir, 'scripts/modernz.lua', 'return a.layout.layer < b.layout.layer', 'if a.layout.layer == b.layout.layer then return a.name < b.name end return a.layout.layer < b.layout.layer');
    for (const [size, args, spots] of [
      ['1280x720', ['--start=6', plain, odd, '--chapters-file=' + CHAPTERS, ...SUBS], ['', 'play_pause', 'tog_fullscreen', 'title', 'chapter_title', 'time_codes', 'minimize', 'close', 'playlist_next', 'jump_forward', 'home', 'tog_info']],
      ['1000x600', ['--start=11', odd], ['', 'title']], ['480x270', [plain], ['']]]) {
      const two = await Promise.all([old, now].map(c => Player.start(c.dir, ['--pause', ...args], { size })));
      await Promise.all(two.map(ready));
      for (const spot of spots) {
        const at = await Promise.all(two.map(async p => spot ? over(p, spot) : (await places(p), mouse(p, 200, 200))));
        await sleep(100);
        const shot = async i => pixels(await two[i].picture(`menus-bar-${i ? 'now' : 'before'}-${size}-${spot || 'free'}`));
        let a = await shot(0), b = await shot(1);
        // A label may look different; it stands just above its button.
        const but = ['home', 'tog_info'].includes(spot) ? [[at[0].x - 60, at[0].y - 26, at[0].x + 160, at[0].y + 4]] : [];
        // The second may still be drawing what the pointer reached: a real difference stays.
        for (let i = 0; i < 3 && differ(a, b, but) !== 'none'; i++) { await sleep(400); a = await shot(0); b = await shot(1); }
        t.same(differ(a, b, but), 'none', `the bar at ${size}, pointer on ${spot || 'the video'}`);
        if (but.length) t.ok(differ(a, b) !== 'none', 'the label of ' + spot + ' has its box');
      }
      // The playback info draws its own frame: no box of a message behind its words.
      if (size === '1280x720') {
        let said;
        for (let i = 0; i < 4 && said !== 'none'; i++) {
          for (const p of two) { await mouse(p, 200, 400); await p.send('script-binding', 'stats/display-page-5'); }
          await sleep(400); const a = pixels(await two[0].picture('menus-info-before')), b = pixels(await two[1].picture('menus-info-now')); said = differ(a, b);
          await sleep(300);
        }
        t.same(said, 'none', 'the playback info');
      }
      errors(two[1]);
      await stopAll();
    }
  });
  await part('lists', 'each button and its list', async () => {
    const f = [1, 2, 3].map(i => film(`Episode ${i}.mkv`, i * 70));
    const p = await Player.start(config('menus-lists', 'volume_control=yes').dir, ['--start=6', '--pause', ...f, '--chapters-file=' + CHAPTERS, ...SUBS]);
    await ready(p);
    const took = [], has = (r, ...words) => words.filter(w => !(r.text || '').includes(w));
    // Clicks, and checks what stands there: the words, inside of the window, above the button, the bar still below it.
    const list = async (name, key, words) => {
      const at = await over(p, name); await press(p, key); for (let i = 0; i < 100 && !await open(p); i++) await sleep(10);
      const r = await p.report(), what = `${key} on ${name}`;
      t.same([r.open, has(r, ...words)], ['menu', []], what);
      if (r.open !== 'menu') return r;
      const b = box(r);
      t.ok(b.x >= 0 && b.y >= 0 && b.right <= 1280 && b.bottom <= at.y - 7 && b.bottom > at.y - 9, `${what}: just above the button: ${JSON.stringify([b, at])}`);
      t.ok(b.x <= at.x + at.w / 2 && b.right >= at.x + Math.min(at.w / 2, 20), what + ': over it');
      took.push(await p.get('user-data/took')); t.ok((await places(p)).play_pause, what + ': the bar stays');
      t.same(await p.get('user-data/open'), 'home', what + ': has the word');
      return r;
    };
    const PLAYLIST = ['Episode 1', 'Episode 2', 'Episode 3'], DEVICES = ['Play sound on', 'As Windows chooses'], NAMES = ['Opening', '0:00', 'Chapter 2', 'مقدمة', '0:15'];
    const ALL = [['tog_playlist', 'MBTN_LEFT', ['Subtitles', 'Sound and language', 'Playlist', 'Chapters', 'History', 'Settings']],
      ['sub_track', 'MBTN_LEFT', ['a.srt', 'b.srt', 'Off', 'Find subtitles online']], ['audio_track', 'MBTN_LEFT', ['Track 1', 'Off', ...DEVICES]],
      ['chapter_title', 'MBTN_LEFT', NAMES], ['chapter_title', 'MBTN_RIGHT', NAMES], ['tog_playlist', 'MBTN_RIGHT', PLAYLIST], ['vol_ctrl', 'MBTN_RIGHT', DEVICES],
      ...['chapter_backward', 'chapter_forward'].flatMap(n => ['MBTN_RIGHT', 'Shift+MBTN_LEFT'].map(k => [n, k, NAMES])),
      ['playlist_next', 'MBTN_RIGHT', PLAYLIST], ['playlist_next', 'Shift+MBTN_LEFT', PLAYLIST]];
    for (const [name, key, words] of ALL) {
      const r = await list(name, key, words);
      if (!r.text) continue; t.ok(!/wasapi|\.mkv/.test(r.text), name + ': plain names only');
      if (key === 'MBTN_LEFT') await p.picture('menus-' + name); else if (name === 'tog_playlist' || name === 'vol_ctrl') await p.picture('menus-right-' + name);
      await shut(p);
    }
    t.same([await p.get('playlist-pos'), await p.get('chapter'), await p.get('pause')], [0, 1, true], 'nothing else happened');
    quick(took, 'from the click to the list');
    // The title: History, and back.
    await over(p, 'title'); await press(p, 'MBTN_RIGHT'); await t.soon(async () => { const r = await p.report(); return [r.open, r.page]; }, ['page', 'history'], 'right click on the title'); await p.key('ESC');
    await p.until(async () => !(await open(p)).length || (await open(p)) !== 'page', 'the video');

    // A choice counts.
    const choose = async (name, key, id) => { await over(p, name); await press(p, key); await p.until(async () => (await open(p)) === 'menu', 'the list'); await p.click(id); };
    await choose('sub_track', 'MBTN_LEFT', 'list:2'); await t.soon(async () => [await p.get('sid'), await open(p)], [2, ''], 'another subtitle');
    await choose('sub_track', 'MBTN_LEFT', 'list:3'); await t.soon(() => p.get('sid'), false, 'subtitles off');
    await choose('audio_track', 'MBTN_LEFT', 'list:2'); await t.soon(() => p.get('aid'), false, 'sound off');
    await choose('chapter_title', 'MBTN_LEFT', 'list:3'); await t.soon(() => p.get('chapter'), 2, 'another chapter');
    const devices = (await p.get('audio-device-list')).filter(d => d.name !== 'auto');
    if (devices.length) {
      await choose('vol_ctrl', 'MBTN_RIGHT', 'list:3'); await t.soon(() => p.get('audio-device'), devices[0].name, 'the first device');
      await over(p, 'vol_ctrl'); await press(p, 'MBTN_RIGHT'); const r = await p.report(); t.ok(r.text.includes(devices[0].description), 'by its name: ' + devices[0].description); await p.click('list:2'); await t.soon(() => p.get('audio-device'), 'auto', 'as Windows chooses');
    }
    await choose('playlist_next', 'MBTN_RIGHT', 'list:3'); await t.soon(async () => [await p.get('playlist-pos'), await open(p)], [2, ''], 'another video'); await ready(p);
    // In the menu: the submenu.
    await over(p, 'tog_playlist'); await press(p, 'MBTN_LEFT'); await p.point('main:playlist'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'under:2'), 'the submenu'); await p.picture('menus-submenu');
    const s = box(await p.report()); t.ok(s.right <= 1280 && s.bottom <= 720, 'the submenu is inside'); await p.click('under:2'); await t.soon(() => p.get('playlist-pos'), 1, 'from the submenu'); await ready(p);

    // A click beside closes and does nothing else; also on another button, on the same one, and with the right button of nothing.
    await p.set('pause', true); const volume = await p.get('volume');
    for (const to of ['the video', 'play_pause', 'tog_playlist', 'seekbar']) {
      await over(p, 'tog_playlist'); const at = await places(p); await press(p, 'MBTN_LEFT'); await t.soon(() => open(p), 'menu', 'the menu again');
      const q = at[to], was = await p.get('time-pos'); if (q) await mouse(p, q.x + q.w * 0.7, q.y + q.h / 2); else await mouse(p, 900, 200);
      await press(p, 'MBTN_LEFT'); await sleep(60); t.same([await open(p), await p.get('pause'), await p.get('time-pos') === was, await p.get('volume')], ['', true, true, volume], 'a click beside, on ' + to);
    }
    // One thing at a time.
    for (const [key, who] of [['i', 'info'], ['Shift+ENTER', 'playlist'], ['Ctrl+d', 'subtitles'], ['F2', 'home']]) {
      await over(p, 'sub_track'); await press(p, 'MBTN_LEFT'); t.same(await open(p), 'menu', 'the list again'); await p.key(key);
      await t.soon(async () => [await p.get('user-data/open'), (await open(p)) === 'menu'], [who, false], key + ' takes its place'); await p.until(async () => { await p.key('ESC'); return !await p.get('user-data/open'); }, 'closing', 2000); await t.soon(() => p.get('user-data/open'), '', 'closed');
    }
    // mpv's own keys for its lists.
    for (const [keys, word] of [['g s', 'Find subtitles online'], ['g a', 'Play sound on'], ['g d', 'As Windows chooses'], ['g p', 'Episode 2'], ['g c', 'Chapter'], ['g m', 'Picture size'], ['Ctrl+p', 'Picture size']]) {
      for (const k of keys.split(' ')) await p.send('keypress', k); await p.settled(); const r = await p.report(); t.ok(r.open === 'menu' && r.text.includes(word), keys + ': ' + word); await shut(p);
    }
    errors(p);
  });
  await part('away', 'a click anywhere else', async () => {
    const c = config('menus-away'), f = [1, 2].map(i => film(`Episode ${i}.mkv`, i * 70));
    const p = await Player.start(c.dir, ['--start=6', '--pause', ...f, '--chapters-file=' + CHAPTERS, ...SUBS]); await ready(p);
    const other = await rival(p), now = async () => [await open(p), await p.get('user-data/open')];
    const still = async () => [await p.get('pause'), await p.get('time-pos'), await p.get('volume'), await p.get('playlist-pos'), await p.get('sid'), await p.get('fullscreen')], was = await still();
    // Another program, the desktop, the taskbar, a second monitor, Alt+Tab: for mpv it is always the lost focus.
    const gone = async what => { t.same(await open(p), 'menu', what + ': open'); await other.take(); await t.soon(now, ['', ''], what + ': closed by a click on another window', 6000); };
    const stays = async (what, is) => { await sleep(500); t.same(await now(), is, what); };
    await other.give(); await p.key('MENU'); await gone('the menu');
    await other.give(); await p.key('MENU'); for (const k of ['DOWN', 'RIGHT']) await p.key(k); t.ok((await p.report()).hits.some(h => /^under:/.test(h.id || '')), 'a list beside the menu'); await gone('the menu with a list');
    for (const [name, key] of [['tog_playlist', 'MBTN_LEFT'], ['sub_track', 'MBTN_LEFT'], ['audio_track', 'MBTN_LEFT'], ['chapter_title', 'MBTN_LEFT'], ['tog_playlist', 'MBTN_RIGHT'], ['playlist_next', 'MBTN_RIGHT']]) {
      await other.give(); await over(p, name); await press(p, key); await gone(`${key} on ${name}`);
    }
    // A right click into the window while another one has the focus: first the focus comes, then the button.
    for (let i = 0; i < 5; i++) {
      await other.take(); await other.right(400 + i * 20, 200); await p.until(async () => await open(p) === 'menu', 'the menu by a right click', 3000);
      await stays('a right click into a window without the focus: it stays', ['menu', 'home']); await gone('the menu of that click');
    }
    // Opened by a message while nothing has the focus: nothing was lost.
    await p.send('script-message-to', 'home', 'list', 'subs'); await stays('opened without the focus: it stays', ['menu', 'home']);
    await other.give(); await stays('the focus comes: it stays', ['menu', 'home']); await gone('the list that a message opened');
    // Pages, panels and cards stay.
    await other.give(); await p.send('script-message-to', 'home', 'page', 'settings'); await p.until(async () => await open(p) === 'page', 'the page'); await other.take(); await stays('Settings stays', ['page', 'home']);
    await other.give(); await p.key('ESC'); await p.until(async () => !await open(p), 'the video');
    for (const [key, who] of [['i', 'info'], ['Ctrl+d', 'subtitles'], ['Shift+ENTER', 'playlist']]) {
      await p.key(key); await t.soon(() => p.get('user-data/open'), who, who); await other.take(); await stays(who + ' stays', ['', who]); await other.give();
      await p.until(async () => { await p.key('ESC'); return !await p.get('user-data/open'); }, 'closing', 2000);
    }
    t.same(await still(), was, 'nothing else happened');

    // A click beside it in the window itself closes it, and nothing else: the wheel does not even that.
    for (const [button, after] of [['MBTN_LEFT', ''], ['MBTN_MID', ''], ['MBTN_RIGHT', 'menu'], ['WHEEL_UP', 'menu'], ['WHEEL_DOWN', 'menu']]) for (const list of ['menu', 'subs']) {
      await p.send('script-message-to', 'home', 'list', list); await p.until(async () => await open(p) === 'menu', 'the menu');
      const b = box(await p.report()), x = b.right < 1000 ? 1150 : 40; await mouse(p, x, 300);
      if (button[0] === 'W') await p.key(button); else await press(p, button);
      await sleep(80); t.same([await open(p), await still()], [after, was], `${button} beside ${list}`);
      if (button === 'MBTN_RIGHT') t.ok(box(await p.report()).right > b.right, 'and opens the menu there');
      if (after) await shut(p);
    }
    // On a line between the entries nothing happens, with any button.
    await p.send('script-message-to', 'home', 'list', 'subs'); await p.until(async () => await open(p) === 'menu', 'the list'); const b = box(await p.report());
    await mouse(p, b.x + 3, b.y + 3); for (const button of ['MBTN_LEFT', 'MBTN_MID']) { await press(p, button); t.same([await open(p), await still()], ['menu', was], button + ' on its edge'); } await shut(p);
    errors(p); await p.stop(); other.end();

    // A window that stays above all others. It is made so before focus.ps1 joins it: switching that while two windows share their input
    // makes mpv and the other window wait for each other, also without any of our scripts.
    { const q = await Player.start(c.dir, ['--ontop', '--start=6', '--pause', f[0]]); await ready(q); const o = await rival(q); await o.give(); await q.key('MENU'); t.same(await open(q), 'menu', 'above all others: open'); await o.take(); await t.soon(() => open(q), '', 'above all others: closed', 6000); errors(q); o.end(); await sleep(100); await q.stop(); }

    // The card with the question stays as well.
    c.write('history.json', { items: [{ path: f[0], length: 20, pos: 9, time: 1700000000 }] });
    const q = await Player.start(c.dir, [f[0]]); await q.until(async () => await open(q) === 'ask', 'the card'); const second = await rival(q);
    await second.give(); await second.take(); await sleep(500); t.same(await open(q), 'ask', '"Continue or start over" stays'); errors(q); second.end();
  });
  await part('long', 'a list of 3,000 videos', async () => {
    const many = beside('many.m3u', '#EXTM3U\n' + [film('Episode 1.mkv'), ...[...Array(2999)].map((_, i) => `C:/nowhere/${i % 7 === 3 ? 'حلقة' : 'Episode'} ${i + 2}${i % 5 ? '' : ' a long name that goes on and on until its end is nowhere to be seen'}.mkv`)].join('\n') + '\n');
    const c = config('menus-long'); count_bar(c.dir);
    const p = await Player.start(c.dir, ['--loop-file=inf', '--playlist=' + many]); await ready(p); t.same(await p.get('playlist-count'), 3000, 'all in the list');
    // The playing one is the first: number 1500 is only pretended.
    const took = [], number = async () => { const r = await p.report(); return [r.hot, r.hits.filter(h => /^(list|under):/.test(h.id || '')).length]; };
    for (let i = 0; i < 5; i++) { await over(p, 'playlist_next'); await press(p, 'MBTN_RIGHT'); await p.until(async () => await open(p) === 'menu', 'the list'); took.push(await p.get('user-data/took')); if (i < 4) await shut(p); }
    quick(took, '3,000 videos, from the click to the list');
    // Without the bar's own part. Asking mpv's window for something before the drawing costs a whole frame of the video: about 50 ms instead of 6.
    await shut(p); t.same(await p.get('pause'), false, 'it plays'); const alone = [];
    for (let i = 0; i < 9; i++) { await p.set('user-data/took', ''); await p.send('script-message-to', 'home', 'list', 'playlist', '900', '930', '680'); await p.until(async () => typeof await p.get('user-data/took') === 'number', 'the list alone'); alone.push(await p.get('user-data/took')); await sleep(60); await shut(p); await sleep(40); }
    const half = [...alone].sort((a, b) => a - b)[4]; t.ok(half < 25, 'the list alone does not wait for a frame: ' + alone.map(n => n.toFixed(1)).join(' ')); console.log('the list alone: ' + half.toFixed(1) + ' ms in the middle of nine');
    await over(p, 'playlist_next'); await press(p, 'MBTN_RIGHT'); await p.until(async () => await open(p) === 'menu', 'the list');
    const [, rows] = await number(); t.ok(rows > 5 && rows < 25, 'only what is seen is drawn: ' + rows); await p.picture('menus-long');
    await p.key('DOWN'); t.same((await number())[0], 'list:1', 'the arrow begins at the playing one'); await p.key('END'); t.same((await number())[0], 'list:3000', 'End'); await p.picture('menus-long-end');
    t.ok((await p.report()).text.includes('Episode 3000'), 'the last one is seen'); await p.key('UP'); await p.key('PGUP'); const [hot] = await number(); t.ok(+hot.split(':')[1] < 2995 && +hot.split(':')[1] > 2975, 'a page up: ' + hot);
    t.ok((await p.report()).hits.some(h => h.id === hot), 'and it is seen'); await p.key('HOME'); t.same((await number())[0], 'list:1', 'Home'); await p.key('UP'); t.same((await number())[0], 'list:1', 'no further than the first');
    // The wheel: how long a hundred steps take, drawing each.
    const first = (await p.report()).hits.find(h => h.id === 'list:3'); await mouse(p, first.x + 60, first.y + 10); const from = (await p.report()).draws, t0 = Date.now();
    for (let i = 0; i < 100; i++) { await p.send('keypress', 'WHEEL_DOWN'); await sleep(1); } const r = await p.report(), each = (Date.now() - t0) / Math.max(1, r.draws - from);
    t.ok(r.draws - from > 30 && each < 25, `the wheel: ${r.draws - from} drawings, ${each.toFixed(1)} ms each`); console.log(`the wheel: ${r.draws - from} drawings, ${each.toFixed(1)} ms each with the test's own waiting`);
    t.ok(!r.hits.some(h => h.id === 'list:1') && r.hits.some(h => +(h.id || '').split(':')[1] > 100), 'it went on');
    await shut(p);
    // In the menu, as a submenu, by keys.
    await p.key('MENU'); for (let i = 0; i < 4; i++) await p.key('DOWN'); t.same((await number())[0], 'main:playlist', 'down to the playlist'); await p.key('RIGHT'); t.same((await number())[0], 'under:1', 'into it'); await p.picture('menus-long-under');
    await p.key('LEFT'); t.same((await number())[0], 'main:playlist', 'and out'); await p.key('ENTER'); t.same((await number())[0], 'under:1', 'Enter too'); await p.key('ESC'); t.same([(await number())[0], await open(p)], ['main:playlist', 'menu'], 'Esc goes out of it'); await shut(p);
    // The playing one in the middle, when it is far down.
    await p.send('playlist-move', 0, 1501); await over(p, 'playlist_next'); await press(p, 'MBTN_RIGHT'); await p.until(async () => await open(p) === 'menu', 'the list'); const mid = await p.report(), it = mid.hits.find(h => h.id === 'list:1501');
    t.ok(it && it.y > 200 && it.y < 480, 'opens at the playing one: ' + JSON.stringify(it)); await p.picture('menus-long-middle'); await p.key('DOWN'); t.same((await number())[0], 'list:1501', 'and so do the keys'); await shut(p);
    // Closed: nothing is drawn, neither by the lists nor by the bar once it has gone; and an open list alone draws once.
    await p.set('pause', false); await mouse(p, 600, 200); await sleep(2500); const still = async () => [(await p.report()).draws, await p.get('user-data/bar')], a = await still(); await sleep(2000); t.same(await still(), a, 'closed, nothing is drawn in 2 s of playing');
    await p.send('script-message-to', 'home', 'list', 'playlist'); await sleep(300); const d = (await p.report()).draws; await sleep(1500); t.same((await p.report()).draws, d, 'open and left alone, it is not drawn again'); await shut(p);
    errors(p);
  });
  await part('small', 'small windows and videos with less', async () => {
    const p = await Player.start(config('menus-small').dir, ['--pause', film('مسلسل طويل الحلقة ١٢.mkv'), film('A very long name of a video that goes on and on, much further than any window of this size could show it.mkv'), '--sid=no', '--chapters-file=' + CHAPTERS], { size: '480x270' });
    await ready(p); const bar = await places(p), names = Object.keys(bar); console.log('at 480 wide the bar has ' + names.join(' '));
    const inside = async (what, w = 480, h = 270) => { await p.until(async () => await open(p) === 'menu', what); const b = box(await p.report()); t.ok(b.x >= 0 && b.y >= 0 && b.right <= w && b.bottom <= h, what + ' is inside: ' + JSON.stringify(b)); };
    for (const [name, key] of [['tog_playlist', 'MBTN_LEFT'], ['tog_playlist', 'MBTN_RIGHT'], ['sub_track', 'MBTN_LEFT'], ['audio_track', 'MBTN_LEFT'], ['chapter_title', 'MBTN_LEFT'], ['playlist_next', 'MBTN_RIGHT']]) if (bar[name]) {
      await over(p, name); await press(p, key); await inside(`480 wide, ${key} on ${name}`); await p.picture(`menus-480-${name}-${key === 'MBTN_LEFT' ? 'left' : 'right'}`); await shut(p);
    }
    for (const n of ['menu', 'subs', 'sound', 'playlist', 'chapters', 'devices', 'size', 'speed']) { await p.send('script-message-to', 'home', 'list', n); await inside('480 wide, ' + n); await shut(p); }
    await p.key('MENU'); for (const k of ['DOWN', 'RIGHT']) await p.key(k); await inside('480 wide, a submenu'); await p.picture('menus-480-submenu'); await p.key('LEFT'); await shut(p);
    errors(p); await p.stop();

    const q = await Player.start(config('menus-bare').dir, ['--pause', '--aid=no', '--sid=no', '--audio-file-auto=no', film('One.mkv')]); await ready(q); await q.until(async () => await q.get('playlist-count') > 1, 'the folder'); await q.send('playlist-clear'); await ready(q);
    t.same(Object.keys(await places(q)).filter(n => /sub_track|chapter_title/.test(n)), [], 'the bar has no button for what is not there');
    const says = async (name, key, word, then) => { if (key) { await over(q, name); await press(q, key); } else await q.send('script-message-to', 'home', 'list', name); await q.until(async () => await open(q) === 'menu', name); const r = await q.report(); t.ok(r.text.includes(word), `${name}: ${word}`); await q.picture('menus-bare-' + name); if (then) await then(r); await shut(q); };
    await says('subs', '', 'No subtitles in this video'); await says('chapters', '', 'No chapters in this video', async () => { for (const k of ['ENTER', 'DOWN', 'END', 'ENTER']) await q.key(k); t.same(await open(q), 'menu', 'nothing to choose, nothing happens'); });
    await says('tog_playlist', 'MBTN_LEFT', 'Settings', r => t.ok(!/Playlist|Chapters/.test(r.text), 'one video without chapters: neither has a line in the menu'));
    errors(q);
  });
  await part('words', 'messages and labels on white and on black', async () => {
    const c = config('menus-words', 'volume_control=yes');
    for (const colour of ['white', 'black']) {
      const p = await Player.start(c.dir, ['--pause', '--start=6', '--loop-file=inf', `av://lavfi:color=c=${colour}:s=640x360:r=24:d=20`, '--chapters-file=' + CHAPTERS, ...SUBS]); await ready(p);
      // How dark the box is and how light the letters in it, in a part of the window.
      const read = async (name, x0, y0, x1, y1) => {
        const px = pixels(await p.picture(`menus-words-${colour}-${name}`)); let dark = 0, light = 0, n = 0;
        for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) { const v = Math.max(...px.at(x, y)); n++; if (v < 45) dark++; if (v > 150) light++; }
        t.ok(dark / n > 0.5 && light / n > 0.02 && light / n < 0.45, `${name} on ${colour}: ${Math.round(dark / n * 100)} % dark, ${Math.round(light / n * 100)} % light`);
      };
      await mouse(p, 700, 300); await p.set('pause', false); await sleep(2300); await p.send('show-text', 'Speed: 1.50', 4000); await sleep(200); await read('message', 24, 22, 100, 44);
      await p.set('pause', true); await p.send('show-text', '', 1); await sleep(100);
      const label = async (name, wide) => { const at = await over(p, name); await read(name, at.x + Math.min(at.w / 2, 40) + 2 - (at.x > 640 ? wide : 0), at.y - 17, at.x + Math.min(at.w / 2, 40) + (at.x > 640 ? 0 : wide), at.y - 5); };
      await label('home', 24); await label('sub_track', 80); await label('tog_ontop', 30);
      for (const n of ['MBTN_LEFT', 'MBTN_RIGHT']) { const at = await over(p, 'chapter_backward'); await p.send('keydown', n === 'MBTN_LEFT' ? 'Shift+MBTN_LEFT' : n); await sleep(100); await p.send('keyup', n === 'MBTN_LEFT' ? 'Shift+MBTN_LEFT' : n); await p.until(async () => await open(p) === 'menu', 'the chapters'); await p.picture(`menus-words-${colour}-list`); await shut(p); t.ok(at, 'the list'); }
      errors(p); await p.stop();
    }
  });
  await stopAll(); t.end(since);
})();
