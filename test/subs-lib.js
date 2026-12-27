// What the parts of test/subs.js share: made-up sign-ins, one mpv asked over its pipe, the made-up sites.
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto');
const {spawn, spawnSync} = require('child_process');
const sites = require('./fake-sites.js');

const MPV = 'C:/Program Files/MPV/mpv.com', ROOT = path.join(__dirname, '..').replace(/\\/g, '/');
const part = process.argv[2];
const OUT = ROOT + '/test/out/subs/' + part, LOG = OUT + '/mpv.log', CONFIG = OUT + '/config', VIDEOS = OUT + '/videos', TEMP = OUT + '/temp';
const wait = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, ok, more) {
  ok ? passed++ : failed++;
  if (!ok) console.log('FAILED  ' + name + (more === undefined ? '' : '\n        ' + hide(JSON.stringify(more))));
}

// Made-up sign-ins. They are looked for in the log, the command lines and the output at the end.
const odd = () => crypto.randomBytes(12).toString('hex');
const secrets = {
  opensubtitles: {key: 'KEYOS' + odd(), user: 'user' + odd(), password: 'p"w\\ {é}' + odd()},
  subdl: {key: 'KEYDL' + odd()}, subsource: {key: 'KEYSS' + odd()},
};
const token = 'TOKEN.' + odd();
const every = [secrets.opensubtitles.key, secrets.opensubtitles.user, secrets.opensubtitles.password, secrets.opensubtitles.password.slice(-24), secrets.subdl.key, secrets.subsource.key, token];
const hide = t => every.reduce((s, x) => s.split(x).join('<SECRET>'), String(t));

// --- one mpv, asked over its pipe
class Player {
  async start(name, args = [], log = LOG) {
    this.log = log; this.pipe = '\\\\.\\pipe\\mpvnew-subs-' + name + process.pid;
    this.answers = {}; this.n = 0; this.socket = null;
    this.process = spawn(MPV, ['--config-dir=' + CONFIG, '--idle=yes', ...(args.length ? [] : ['--force-window=no', '--vo=null']), '--ao=null', '--mute=yes', '--focus-on=never', '--pause',
      '--input-ipc-server=' + this.pipe, '--log-file=' + log, '--msg-level=all=trace', '--script=' + ROOT + '/test/drive.lua',
      `--script-opts=drive-root=${ROOT},drive-server=127.0.0.1:${sites.port},subtitles-test_server=127.0.0.1:${sites.port}`, ...args], {stdio: 'ignore', env: {...process.env, TEMP: TEMP.replace(/\//g, '\\'), TMP: TEMP.replace(/\//g, '\\')}});
    for (let i = 0; i < 100 && !this.socket; i++) {
      await wait(50);
      await new Promise(done => { const s = net.connect(this.pipe); s.on('connect', () => { this.socket = s; done() }); s.on('error', () => done()) });
    }
    let rest = '';
    this.socket.on('error', () => {});
    this.socket.on('data', d => {
      const lines = (rest + d).split('\n'); rest = lines.pop();
      for (const line of lines) {
        const m = JSON.parse(line);
        if (m.event === 'client-message' && m.args[0] === 'answer') { this.answers[m.args[1]]?.(JSON.parse(m.args[2])); delete this.answers[m.args[1]] }
        if (m.event === 'file-loaded') this.loaded?.();
        if (m.request_id) { this.answers['g' + m.request_id]?.(m.data); delete this.answers['g' + m.request_id] }
      }
    });
    await wait(200);
  }
  send(...command) { this.socket.write(JSON.stringify({command}) + '\n') }
  get(name) { const id = ++this.n; return new Promise(done => { this.answers['g' + id] = done; this.socket.write(JSON.stringify({command: ['get_property', name], request_id: id}) + '\n') }) }
  // what is on the screen, out of mpv's own log: the texts of the last drawing
  screen() {
    const drawn = fs.readFileSync(this.log, 'utf8').split('\n').filter(l => /Run command: osd-overlay/.test(l) && /data="[^"]/.test(l) && !/compute_bounds="yes"|hidden="yes"/.test(l));
    const data = /data="(.*)", res_x/.exec(drawn.pop() || '')?.[1] || '';
    return data.replace(/\\"/g, '"').split('\\n').map(l => l.replace(/^\{[^}]*\}/, '')).filter(l => !/^m -?\d/.test(l)).join(' | ').replace(/\u2060/g, '');
  }
  async sees(...all) { for (let i = 0; i < 160; i++) { const now = this.screen(); if (all.every(x => x.test(now))) return true; await wait(50) } return false }
  // a few at a time: mpv drops keys when more than 7 are waiting (--input-key-fifo-size)
  async keys(...all) { for (const [i, k] of all.entries()) { if (i && i % 4 === 0) await wait(20); this.send('keypress', k) } await wait(150) }
  async type(text) { await this.keys(...[...text].map(c => ({' ': 'SPACE', '#': 'SHARP'}[c] || c))) }
  async click(x, y) { this.send('mouse', Math.round(x * this.scale), Math.round(y * this.scale)); await wait(80); this.send('mouse', Math.round(x * this.scale), Math.round(y * this.scale), 0, 'single'); await wait(200) }
  async picture(name) { const file = OUT + '/' + name + '.png'; await wait(100); this.send('screenshot-to-file', file, 'window'); for (let i = 0; i < 40 && !fs.existsSync(file); i++) await wait(25) }
  open(file) { return new Promise(done => { this.loaded = done; this.send('loadfile', file) }) }
  ask(what, more = {}) {
    const id = String(++this.n);
    return new Promise((done, no) => {
      const timer = setTimeout(() => { this.answers[id] = null; done({crash: 'no answer'}) }, 20000);
      this.answers[id] = v => { clearTimeout(timer); done(v) };
      this.send('script-message-to', 'drive', 'ask', id, JSON.stringify({do_: what, ...more}));
    });
  }
  stop() {
    const one = this.process;
    if (!one || one.exitCode !== null || one.signalCode !== null) return;
    return new Promise(done => {
      const late = setTimeout(() => one.kill(), 3000);
      one.on('exit', () => { clearTimeout(late); done() });
      this.send('quit');
    });
  }
}

function hashOf(file) { // a second way to count it, with BigInt
  const f = fs.openSync(file), size = fs.fstatSync(f).size, b = Buffer.alloc(65536); let sum = BigInt(size);
  for (const at of [0, size - 65536]) { fs.readSync(f, b, 0, 65536, at); for (let i = 0; i < 65536; i += 8) sum += b.readBigUInt64LE(i) }
  fs.closeSync(f); return (sum & 0xffffffffffffffffn).toString(16).padStart(16, '0');
}
const line = (r, id) => r.sites?.find(s => s.id === id)?.line;
const names = r => r.rows?.map(x => `${x.name} ${x.language} ${x.from}`);
const arabic1256 = t => Buffer.from([...t].map(c => { const i = 'ءآأؤإئابةتثجحخدذرزسشصض'.indexOf(c); if (i >= 0) return 0xC1 + i; const j = {ط: 0xD8, ظ: 0xD9, ع: 0xDA, غ: 0xDB, ل: 0xE1, م: 0xE3, ن: 0xE4, ه: 0xE5, و: 0xE6, ي: 0xED, ى: 0xEC, ك: 0xDF, ف: 0xDD, ق: 0xDE}[c]; return j || c.charCodeAt(0) }));


const video = name => { const f = VIDEOS + '/' + name; fs.mkdirSync(path.dirname(f), {recursive: true}); fs.copyFileSync(OUT + '/base.mkv', f); return f };
const beside = file => fs.readdirSync(path.dirname(file)).filter(f => /\.(srt|ass|ssa|vtt|sub|part)$/.test(f)).sort();
const count = (site, part) => sites.log.filter(l => l.site === site && l.path.includes(part)).length;
const secret = text => every.some(s => String(text).includes(s));
const errors = log => fs.readFileSync(log, 'utf8').split('\n').filter(l => /\[[ef]\]\[(subtitles|drive)\]/.test(l) && !l.includes('made by the test'));

// Runs one part: test(player) with its own folder, mpv and made-up sites, and looks for leaks at the end.
async function run(test, args) {
  const write = process.stdout.write.bind(process.stdout); let leaked = false;
  process.stdout.write = (s, ...a) => { if (secret(s)) leaked = true; return write(hide(s), ...a) };
  const p = new Player();
  try {
    fs.rmSync(OUT, {recursive: true, force: true});
    for (const dir of [CONFIG + '/scripts', VIDEOS, TEMP]) fs.mkdirSync(dir, {recursive: true});
    for (const one of ['subtitles', 'home']) fs.cpSync(ROOT + '/config/scripts/' + one, CONFIG + '/scripts/' + one, {recursive: true});
    require('./lib').fixed_scale(CONFIG);
    spawnSync(MPV, ['--no-config', '--ovc=mpeg4', '--ovcopts=b=2M', '--no-audio', '--o=' + OUT + '/base.mkv', 'av://lavfi:testsrc2=size=320x240:rate=10:duration=4,format=yuv420p']);
    sites.hash = hashOf(OUT + '/base.mkv');
    Object.assign(sites.keys, secrets, {token});
    await sites.start();
    const keys = OUT + '/keys.json';
    fs.writeFileSync(keys, JSON.stringify({...secrets, wrong: {key: 'WRONGKEY'}, badlogin: {...secrets.opensubtitles, password: 'nope'},
      copied: {key: secrets.opensubtitles.key + '\r\n', user: ' ' + secrets.opensubtitles.user + ' \n', password: secrets.opensubtitles.password + '\r\n'}}));
    await p.start(part, args);
    await test(p, keys);
  } catch (e) { failed++; console.log('STOPPED ' + e.stack) } finally {
    await p.stop();
    sites.stop();
    fs.rmSync(OUT + '/keys.json', {force: true});
  }
  const log = fs.readFileSync(LOG);
  check('the log is at its fullest', log.includes('[t][') && log.includes('Run command: subprocess'));
  for (const s of every) for (const form of [s, encodeURIComponent(s), JSON.stringify(s).slice(1, -1), Buffer.from(s).toString('base64')]) check('no secret in the log', !log.includes(form));
  check('no error of ours in the log', errors(LOG).length === 0, errors(LOG));
  check('no secret in the output of this test', !leaked);
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
module.exports = {fs, path, net, crypto, spawnSync, sites, MPV, ROOT, OUT, LOG, CONFIG, VIDEOS, TEMP, wait, same, check, secrets, token, every, secret, hide, Player, hashOf, line, names, arabic1256, video, beside, count, run};
