// Starts a test mpv on a copy of config/, talks to it over its pipe and always closes it again.
const { spawn, spawnSync, execFileSync } = require('child_process');
const fs = require('fs'), net = require('net'), path = require('path'), { isDeepStrictEqual } = require('util');
const ROOT = path.join(__dirname, '..'), OUT = path.join(__dirname, 'out');
const EXE = 'C:/Program Files/MPV/mpv.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let count = 0, camera;
const open = new Set();

// As on a screen at 100 %, or TEST_SCALE=1.5: the owner may plug in another one while the tests run.
function fixed_scale(dir) {
  for (const f of ['scripts/home/ui.lua', 'scripts/stats.lua']) if (fs.existsSync(path.join(dir, f)))
    patch(dir, f, 'mp.get_property_number("display-hidpi-scale", 1)', String(Number(process.env.TEST_SCALE || 1)));
}

function config(name) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(process.env.TEST_CONFIG || path.join(ROOT, 'config'), dir, { recursive: true, filter: f => !/[\\/](saved|cache|watch_later|persistent_config\.json)$/.test(f) });
  fixed_scale(dir);
  // No test asks a real service for a poster: nobody listens there. test/posters.js puts its own server in.
  fs.writeFileSync(path.join(dir, 'script-opts/home.conf'), 'poster_server=127.0.0.1:1\n');
  return dir;
}

class Player {
  static async start(dir, args = [], { size = '1280x720', wait = true } = {}) {
    const p = new Player();
    p.pipe = `\\\\.\\pipe\\mpvnew-pages-${process.pid}-${++count}`;
    p.waiting = new Map(); p.events = []; p.id = 0; p.marks = 0; p.script = 'home'; p.log = '';
    p.began = Date.now();
    p.child = spawn(EXE, [`--config-dir=${dir}`, '--focus-on=never', '--mute=yes', '--ao=null', `--input-ipc-server=${p.pipe}`,
      `--geometry=${size}+6000+100`, '--no-keepaspect-window', '--no-border', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    p.child.stdout.on('data', d => p.log += d); p.child.stderr.on('data', d => p.log += d);
    p.gone = new Promise(r => p.child.on('exit', c => { open.delete(p); r(c); }));
    open.add(p);
    for (let i = 0; !p.sock; i++) {
      if (i > 1500) throw new Error('mpv did not answer\n' + p.log);
      await new Promise(r => {
        const s = net.connect(p.pipe, () => { p.sock = s; r(); });
        s.on('error', () => setTimeout(r, 15));
      });
    }
    let rest = '';
    p.sock.on('error', () => { });
    p.sock.on('data', d => {
      rest += d;
      for (let i; (i = rest.indexOf('\n')) >= 0;) {
        const m = JSON.parse(rest.slice(0, i)); rest = rest.slice(i + 1);
        if (m.event === 'client-message' && m.args[0] === 'test-mark') p.marks++;
        else if (m.request_id && p.waiting.has(m.request_id)) { p.waiting.get(m.request_id)(m); p.waiting.delete(m.request_id); }
        else p.events.push(m);
      }
    });
    await p.send('define-section', 'test-mark', 'TABLET_TOOL_STYLUS_BTN3 script-message test-mark', 'force'); await p.send('enable-section', 'test-mark');
    if (wait) await p.until(async () => (await p.get('osd-width')) > 0, 'a window');
    return p;
  }
  send(...command) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      this.waiting.set(id, res);
      this.sock.write(JSON.stringify({ command: command.length === 1 && typeof command[0] === 'object' ? command[0] : command, request_id: id }) + '\n');
      setTimeout(() => this.waiting.has(id) && rej(new Error('no answer to ' + JSON.stringify(command))), 20000).unref();
    });
  }
  async get(name) { return (await this.send('get_property', name)).data; }
  set(name, value) { return this.send('set_property', name, value); }
  async until(fn, what = 'it', ms = 15000) {
    for (const end = Date.now() + ms; ;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('waited in vain for ' + what + '\n' + this.log.slice(-1500));
      await sleep(15);
    }
  }
  // Until mpv has worked off the keys sent so far, and then its script what came of them. Never a fixed time: the PC may be busy.
  async settled() {
    const n = this.marks;
    for (let i = 0; this.marks === n; i++) {
      if (i % 20 === 0) await this.send('keypress', 'TABLET_TOOL_STYLUS_BTN3');
      // The Keys page waits for a key and keeps every other one: then the click before it has been worked off.
      if (i % 20 === 19 && (await this.get('input-bindings')).some(b => b.section === 'home-key' && b.priority >= 0)) break;
      if (i > 1000) throw new Error('mpv does not take keys');
      await sleep(i < 5 ? 5 : 15);
    }
    if (this.script) await this.report(this.script);
  }
  async key(name) { this.send('keypress', name); await this.settled(); }
  // mpv takes no picture of a window without a video, so Windows does it.
  async picture(name) {
    await sleep(150);
    const file = path.join(OUT, name + '.png');
    camera = camera || spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'shot.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
    const answer = new Promise(r => camera.stdout.once('data', d => r(String(d).trim())));
    camera.stdin.write(`${await this.get('window-id')} ${file}\n`);
    const said = await answer;
    if (said !== 'ok') throw new Error('no picture ' + name + ': ' + said);
    return file;
  }
  // What the home script shows: page, count of draws, things to click with their place, texts.
  async report(script = this.script) {
    await this.set('user-data/report', '');
    await this.send('script-message-to', script, 'report');
    return JSON.parse(await this.until(() => this.get('user-data/report'), 'a report'));
  }
  async point(id, script) {
    const h = await this.until(async () => (await this.report(script)).hits.find(h => h.id === id), 'item ' + id);
    // A pointer that does not move reaches nothing: one pixel aside when it is there already.
    const x = Math.round(h.x + h.w / 2), y = Math.round(h.y + h.h / 2);
    this.at = this.at === `${x} ${y}` ? `${x + 1} ${y}` : `${x} ${y}`;
    await this.send('mouse', ...this.at.split(' ').map(Number));
    for (let i = 0; i < 60 && (await this.report(script)).hot !== id; i++) await sleep(10);
    return h;
  }
  async click(id, script) { await this.point(id, script); await this.key('MBTN_LEFT'); }
  async stop() {
    if (!open.has(this)) return;
    try { this.sock && this.sock.write('{"command":["quit"]}\n'); } catch { }
    if (await Promise.race([this.gone.then(() => true), sleep(3000).then(() => false)])) return;
    spawnSync('taskkill', ['/pid', String(this.child.pid), '/t', '/f']);
  }
}
const rivals = [];
async function stopAll() { for (const w of rivals) w.stdin.end(); for (const p of [...open]) await p.stop(); if (camera) { camera.stdin.end(); camera = null; } }

// A short clip with moving colours; made once.
function clip(file, { secs = 20, hue = 0, extra = [] } = {}) {
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const plain = path.join(OUT, `made-${hue}-${secs}.mkv`);
  if (!fs.existsSync(plain)) execFileSync(EXE, ['--no-config', '--msg-level=all=error',
    `av://lavfi:gradients=s=640x360:r=24:d=${secs}:speed=0.02:c0=0x27405e:c1=0xd9b48a:x0=0:y0=0:x1=640:y1=360,hue=h=${hue}`,
    '--audio-file=av://lavfi:sine=f=300:d=' + secs, '--ovc=mpeg4', '--oac=aac', `--o=${plain}.${process.pid}`, '--of=matroska', ...extra], { stdio: 'inherit' }), fs.existsSync(plain) || fs.renameSync(`${plain}.${process.pid}`, plain);
  fs.copyFileSync(plain, file);
  return file;
}

// Changes a file of a test config, for what cannot be brought about from outside.
function patch(dir, file, from, to) {
  const f = path.join(dir, file), was = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (was.split(from).length !== 2) throw new Error(file + ' does not have once: ' + from);
  fs.writeFileSync(f, was.replace(from, () => to));
}
// Counts how often ModernZ's bar is drawn: user-data/bar.
const count_bar = dir => patch(dir, 'scripts/modernz.lua', '    state.osd:update()\nend', "    state.osd:update()\n    BAR = (BAR or 0) + 1; mp.set_property_native('user-data/bar', BAR)\nend");
// Lets ModernZ's bar say where its buttons are, in pixels of the window: message bar-places, answer in user-data/places.
const bar_places = dir => patch(dir, 'scripts/modernz.lua', 'mp.register_script_message("osc-visibility", visibility_mode)\n', `mp.register_script_message("osc-visibility", visibility_mode)
mp.register_script_message("bar-places", function()
    local sx, sy = get_virt_scale_factor()
    local out = {}
    for _, e in ipairs(elements) do
        if e.layout and e.enabled and e.hitbox and state.osc_visible then
            local x1, y1, x2, y2 = get_element_hitbox(e)
            out[e.name] = { x = x1 / sx, y = y1 / sy, w = (x2 - x1) / sx, h = (y2 - y1) / sy }
        end
    end
    mp.set_property_native("user-data/places", out)
end)
`);
// Keeps a file open so that nobody else can open it. Returns a function that lets go.
async function hold(file) {
  const p = spawn('powershell.exe', ['-NoProfile', '-Command', "$f=[IO.File]::Open($env:HELD,'Open','ReadWrite','None');'held';[Console]::In.ReadLine();$f.Close()"],
    { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, HELD: file } });
  await new Promise((r, no) => { p.stdout.once('data', r); p.on('exit', () => no(new Error('not held'))); });
  return () => new Promise(r => { p.on('exit', r); p.stdin.end('\n'); });
}

// Scrolls a page until an item is seen, then clicks it.
async function line(p, id) {
  await p.key('HOME');
  for (let i = 0; i < 14; i++) {
    const r = await p.report(), h = r.hits.find(h => h.id === id);
    if (h && h.y > 69 * r.s && h.y + h.h < (r.h - 8) * r.s) return p.click(id);
    await p.key('PGDWN');
  }
  throw new Error('never seen: ' + id);
}

// The bar takes clicks only once it has drawn itself; before that they go to the video.
const bar_takes_clicks = p => p.until(async () => (await p.get('input-bindings')).some(b => b.owner === 'modernz' && (b.section === 'input' || b.section === 'window-controls') && b.priority >= 0), 'the bar to take clicks', 10000);

// Another window that takes the focus from this mpv: see focus.ps1.
async function rival(p) {
  const w = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
  rivals.push(w);
  let gone; w.once('exit', () => gone && gone(new Error('the other window has gone')));
  // Whole lines: an answer and its line end may come apart.
  const lines = require('readline').createInterface({ input: w.stdout });
  const said = () => new Promise((r, no) => { gone = no; lines.once('line', l => r(l.trim())); });
  await said();
  const id = await p.get('window-id');
  // Windows does not give the focus while another window is just being made or closed: a moment later it does.
  const say = (what, now, ...more) => again(what, now, more, 0);
  const again = async (what, now, more, tries) => { const s = said(); w.stdin.write([what, id, ...more].join(' ') + '\n'); if (await s !== 'ok') { if (tries < 5) { await sleep(100); return again(what, now, more, tries + 1); } throw new Error('no focus: ' + what); } if (now != null) await p.until(async () => await p.get('focused') === now, 'the focus: ' + what, 3000); };
  // Mouse messages as Windows sends them, also from outside the window while the button is down.
  const move = (x, y, down) => say('post', null, x, y, 0x200, down ? 1 : 0), down = (x, y) => say('post', null, x, y, 0x201, 1), up = (x, y) => say('post', null, x, y, 0x202, 0);
  return { move, down, up, take: () => say('take', false), give: () => say('give', true), right: (x, y) => say('right', true, x, y), end: () => w.stdin.end() };
}

// Windows takes the old file away a moment before the new one stands in its place.
function read_json(file) {
  for (let i = 0; i < 50 && !fs.existsSync(file); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
  // Another program (a virus scanner) may hold the new one for a moment.
  for (let i = 0; ; i++) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { if (e.code !== 'EBUSY' || i >= 100) throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  }
}
function written_at(file) {
  for (let i = 0; i < 50; i++) { const s = fs.statSync(file, { throwIfNoEntry: false }); if (s) return s.mtimeMs; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2); }
  throw new Error('no ' + file);
}
// A config of its own with things already saved in it.
function make(name) {
  const dir = config(name), saved = path.join(dir, 'saved'); fs.mkdirSync(saved);
  return { dir, saved, file: f => path.join(saved, f), read: f => read_json(path.join(saved, f)),
    write: (f, v) => fs.writeFileSync(path.join(saved, f), typeof v === 'string' ? v : JSON.stringify(v)), names: () => fs.readdirSync(saved).sort() };
}
const IDLE = ['--idle', '--force-window=yes'];
const idle = async dir => { const p = await Player.start(dir, IDLE); await p.until(async () => (await p.report()).open === 'page', 'Home'); return p; };
const page = (p, name) => p.send('script-message-to', 'home', 'page', name).then(() => p.settled());
const text = async p => { const r = await p.report(); return r.open === 'page' ? r.text || '' : ''; };
const shows = (p, what, ms) => p.until(async () => (await text(p)).includes(what), 'the text ' + what, ms);
const plays = p => p.until(async () => await p.get('time-pos') > 0, 'playing');

function suite() {
  let good = 0; const bad = [];
  process.exitCode = 1; // until the end is reached: node also stops, without a word, when mpv has gone and nothing is left to wait for
  return {
    ok(cond, what) { if (cond) good++; else { bad.push(what); console.log('  WRONG ' + what); } },
    same(a, b, what) { this.ok(isDeepStrictEqual(a, b), `${what}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`); },
    async guard(what, fn) { try { await fn(); } catch (e) { this.ok(false, what + ': ' + String(e.message).split('\n')[0]); } finally { await stopAll(); } },
    // What comes after a while: right as soon as it is there.
    async soon(fn, b, what, ms = 8000) {
      let a;
      for (const end = Date.now() + ms; !isDeepStrictEqual(a = await fn(), b) && Date.now() < end;) await sleep(20);
      this.same(a, b, what);
    },
    end(since) { console.log(`${good} right, ${bad.length} wrong, ${((Date.now() - since) / 1000).toFixed(1)} s`); process.exitCode = bad.length ? 1 : 0; },
  };
}
module.exports = { line, bar_takes_clicks, rival, written_at, fixed_scale, bar_places, make, read_json, IDLE, idle, page, text, shows, plays, patch, count_bar, hold, Player, config, clip, sleep, stopAll, suite, ROOT, OUT, EXE };
