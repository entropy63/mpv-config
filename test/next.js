// node test/next.js : the next-video card, and when there must be none.
const { Player, config, clip, sleep, stopAll, suite, patch, EXE, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const t = suite(), since = Date.now(), V = path.join(OUT, 'next-videos'), dir = config('next-config'), saved = path.join(dir, 'saved');
const video = n => path.join(V, n);
for (const n of ['Show/E1.mkv', 'Show/E2.mkv', 'Show/E3.mkv', 'Other/X.mkv']) clip(video(n));
for (const n of ['1.mka', '2.mka']) if (!fs.existsSync(video('Music/' + n))) { fs.mkdirSync(video('Music'), { recursive: true }); execFileSync(EXE, ['--no-config', '--msg-level=all=error', 'av://lavfi:sine=f=300:d=20', '--oac=aac', '--o=' + video('Music/' + n)]); }
const set = v => { fs.mkdirSync(saved, { recursive: true }); fs.writeFileSync(path.join(saved, 'settings.json'), JSON.stringify(v)); };
const name = async p => path.basename(await p.get('path') || '');
const plays = (p, n) => p.until(async () => await name(p) === n && await p.get('time-pos') != null, n + ' to play');
const shown = async p => (await p.report()).open;
const end = async p => { await p.set('pause', false); await p.send('seek', 19.5, 'absolute', 'exact'); };
const back = async p => { await p.send('seek', 5, 'absolute', 'exact'); await p.until(async () => !await p.get('eof-reached') && Math.abs(await p.get('time-pos') - 5) < 3, 'going back'); };
const all3 = p => p.until(async () => await p.get('playlist-count') === 3, 'the folder');
const card = p => p.until(async () => await shown(p) === 'next', 'the card');
// At its end this one must go on to the next without a card and without a stop.
async function goes_on(what, args, then) {
  fs.rmSync(path.join(dir, 'watch_later'), { recursive: true, force: true }); // or mpv begins with the file it left last
  const p = await Player.start(dir, args); await plays(p, path.basename(args[0]));
  await p.until(async () => await p.get('playlist-count') > 1, 'the folder'); await end(p); const at = Date.now();
  let seen = false;
  try { await p.until(async () => { seen = seen || await shown(p) === 'next'; return await name(p) === then && await p.get('time-pos') != null; }, then, 8000); } catch { }
  t.same([await name(p), await p.get('pause'), seen], [then, false, false], what + ' (' + (Date.now() - at) + ' ms)');
  await p.stop();
}
(async () => {
  let p = await Player.start(dir, [video('Show/E1.mkv')]), r; await plays(p, 'E1.mkv'); await all3(p);
  await end(p); await card(p); await p.until(async () => /in [1-8] seconds/.test((await p.report()).text), 'the seconds to count down'); t.ok(true, 'counts down'); await p.picture('pages-next');
  await p.click('next:cancel'); t.same([await shown(p), await name(p)], ['', 'E1.mkv'], 'cancel stays');
  await back(p); await end(p); await card(p); await back(p); await t.soon(() => shown(p), '', 'going back hides it');
  await end(p); await card(p); await p.key('ENTER'); await plays(p, 'E2.mkv'); t.same(await p.get('pause'), false, 'play now');
  await p.send('loadfile', video('Other/X.mkv'), 'append'); await p.set('playlist-pos', 2); await plays(p, 'E3.mkv'); await end(p); await plays(p, 'X.mkv');
  t.same([await shown(p), await p.get('pause')], ['', false], 'what the owner added himself follows at once');
  t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l)), [], 'no errors'); await p.stop();

  for (const next of [true, false]) {
    set({ next }); const how = next ? ', setting on' : ', setting off';
    await goes_on('music goes on' + how, [video('Music/1.mka'), '--force-window=yes'], '2.mka');
    await goes_on('a playlist of the owner goes on' + how, [video('Show/E3.mkv'), video('Other/X.mkv')], 'X.mkv');
  }
  p = await Player.start(dir, [video('Show/E1.mkv')]); await plays(p, 'E1.mkv'); await all3(p); await end(p); await p.until(() => p.get('eof-reached'), 'the end'); await sleep(900);
  t.same([await shown(p), await name(p)], ['', 'E1.mkv'], 'switched off: a video from a folder stops at its end'); await p.stop();

  set({}); fs.rmSync(path.join(dir, 'scripts/autoload.lua'));
  p = await Player.start(dir, [video('Show')]); await plays(p, 'E1.mkv'); await end(p); await card(p); t.ok((await p.report()).text.includes('E2.mkv'), 'a folder that was opened'); await p.stop();
  p = await Player.start(dir, [video('Show/E2.mkv'), '--start=19.5']); await card(p); t.ok((await p.report()).text.includes('E3.mkv'), 'next one without autoload.lua');
  await p.until(async () => await name(p) === 'E3.mkv', 'the next one by itself', 14000); t.ok(true, 'plays by itself after 10 s'); await p.stop();
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
