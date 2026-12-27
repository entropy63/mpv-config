// node test/settings.js : the Settings and Keys pages, now and after a restart.
const { Player, config, clip, sleep, stopAll, suite, OUT, read_json, line } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'settings-videos'), dir = config('settings-config'), saved = path.join(dir, 'saved');
const read = f => read_json(path.join(saved, f));
const film = clip(path.join(V, 'Film.mkv'), { secs: 60 });
fs.writeFileSync(path.join(V, 'Film.srt'), '1\n00:00:00,000 --> 00:01:00,000\nHello\n');
fs.writeFileSync(path.join(OUT, 'late.lua'), 'mp.add_key_binding("y", "wave", function() end)');
async function shut(p, what) { t.same(p.log.split('\n').filter(l => /\[home\]|stack traceback/.test(l)).slice(0, 3), [], what + ': no errors'); await p.stop(); }
const open = async () => { const p = await Player.start(dir, [film]); await p.until(async () => await p.get('time-pos') > 0, 'playing'); return p; };

(async () => {
  let p = await open(), r;
  // Settings: at once, and after a restart. The page waits over the video and gives it back.
  await p.key('F2'); r = await p.report(); t.ok(r.page === 'settings' && await p.get('pause') === true, 'F2: settings, the video waits');
  await p.click('settings:hold'); await p.picture('pages-pick'); await p.click('popup:6');
  await p.click('settings:size'); await p.click('popup:10');
  t.same(await p.get('sub-font-size'), 57, 'subtitle size at once');
  await p.click('settings:subs'); await p.click('popup:1'); await p.click('popup:1'); await p.key('ESC');
  t.ok((await p.get('slang')).join().startsWith('en,'), 'subtitle languages in the new order: ' + (await p.get('slang')).join().slice(0, 30));
  await p.click('settings:next'); await p.click('settings:hwdec');
  t.same([String(await p.get('hwdec')), read('settings.json').next], ['no', false], 'switches');
  await p.picture('pages-settings');
  await p.key('ESC'); t.same([(await p.report()).open, await p.get('pause')], ['', false], 'back to the video');
  await p.send('keydown', 'MBTN_RIGHT'); await t.soon(() => p.get('speed'), 3, 'held right button: 3x now'); await p.send('keyup', 'MBTN_RIGHT'); await t.soon(() => p.get('speed'), 1, 'and back');

  // Keys.
  await p.key('F1'); r = await p.report(); for (const w of ['Skip the opening (85 seconds)', 'Shift+T', 'Much faster']) t.ok(r.text.includes(w), 'keys page: ' + w); await p.key('PGDWN'); t.ok((await p.report()).text.includes('Wheel up'), 'further down: the wheel');
  await line(p, 'keys:faster'); r = await p.report(); t.ok(r.text.includes('press a key'), 'waits for a key'); await p.picture('pages-keys');
  await p.key('k'); await line(p, 'keys:mute'); await p.key('s'); r = await p.report();
  t.ok(r.text.includes('S is already in use') && r.text.includes('Take a picture'), 'a used key asks'); await p.picture('pages-clash');
  await p.key('ESC'); t.same(read('settings.json').keys, { faster: 'k' }, 'leaving it changes nothing');
  await line(p, 'keys:mute'); await p.key('s'); await p.key('ENTER');
  t.same(Object.entries(read('settings.json').keys).sort(), [['faster', 'k'], ['mute', 's'], ['picture', '']], 'taking it');
  await shut(p, 'long session');

  p = await open();
  t.same([await p.get('subs-fallback'), await p.get('sid')], [true, 1], 'a subtitle that does not tell its language still shows');
  t.same([await p.get('sub-font-size'), String(await p.get('hwdec')), (await p.get('slang'))[0]], [57, 'no', 'en'], 'settings after a restart');
  await p.key('k'); const fast = await p.get('speed'); await p.key(']'); t.same([fast, await p.get('speed')], [1.5, 1.5], 'changed key after a restart, the old one is free');
  await p.key('BS'); await p.set('mute', false); await p.key('s'); t.same(await p.get('mute'), true, 'taken key after a restart');
  await p.key('F1'); r = await p.report(); await p.key('PGDWN'); r.text += '\n' + (await p.report()).text;
  for (const [id, k] of [['Home', 'H'], ['All keys', 'F1'], ['Settings', 'F2'], ['Find subtitles online', 'Ctrl+D']]) t.ok(new RegExp('(^|\\n)' + k.replace('+', '\\+') + '\\n+(or .*\\n+)?' + id + '\\n').test(r.text + '\n'), 'after a restart ' + id + ' still shows ' + k + ': ' + JSON.stringify(r.text.slice(-60)));
  await p.click('keys:all'); await p.key('ENTER'); await p.key('ESC');
  await p.key(']'); await p.key('k'); t.same([await p.get('speed'), read('settings.json').keys], [1.5, []], 'reset all');
  await p.key('BS');

  // Home on another key, and a script that was loaded later.
  await p.key('F1'); await line(p, 'keys:home'); await p.key('g'); await p.key('ESC'); await p.stop();
  p = await open();
  await p.key('h'); t.same((await p.report()).open, '', 'H no longer opens Home');
  await p.key('MENU'); r = await p.report(); t.ok(/\nG\n+Home/.test(r.text) && /F1\n+All keys/.test(r.text) && /F2\n+Settings/.test(r.text), 'the menu names the keys: ' + JSON.stringify(r.text.slice(-90))); await p.key('ESC');
  await p.key('F1'); await p.key('ESC'); await p.send('load-script', path.join(OUT, 'late.lua'));
  await p.until(async () => (await p.get('input-bindings')).some(b => b.owner === 'late'), 'the other script');
  await p.key('F1'); await line(p, 'keys:mute'); await p.key('y'); t.ok((await p.report()).text.includes('Y is already in use'), 'a key of a script that was loaded later asks too'); await p.key('ESC'); await p.key('ESC');
  await p.key('g'); await p.until(async () => (await p.report()).page === 'home', 'G opens Home'); await p.stop();
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
