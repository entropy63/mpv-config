// node test/inside.js : folder cards know the videos in all their subfolders.
const { clip, sleep, stopAll, suite, make, idle, page, text, shows, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'inside-videos'), video = n => path.join(V, n);
(async () => {
  fs.rmSync(V, { recursive: true, force: true });
  for (const n of ['Series/Season 2/E1.mkv', 'Series/Season 10/E1.mkv', 'Series/Season 2/Extras/Making of.mkv', 'One/deep/deeper/film.mkv', 'Mixed/own.mkv', 'Mixed/more/two.mkv']) clip(video(n), { hue: 100 });
  fs.mkdirSync(video('Papers/old'), { recursive: true }); fs.writeFileSync(video('Papers/old/notes.txt'), 'x');
  // A link that leads back into itself: must end.
  fs.mkdirSync(video('Round')); fs.symlinkSync(video('Round'), video('Round/again'), 'junction');
  // Large: behind the limit the count is open.
  for (let i = 0; i < 3100; i++) fs.mkdirSync(video('Zz many/' + i), { recursive: true });
  for (let i = 0; i < 3; i++) clip(video(`Zz many/a${i}.mkv`), { hue: 100 });
  const c = make('inside-config'); c.write('settings.json', { folder: V });
  try {
    const p = await idle(c.dir);
    const ask = async () => { const r = await p.report(); return r.text; };
    await shows(p, '3 videos'); await shows(p, '3+ videos', 20000);
    const all = await ask();
    t.ok(/Mixed\s+2 videos/.test(all), 'own videos and those below: ' + all);
    t.ok(/One\s+1 video\n/.test(all), 'three folders deep');
    t.ok(/Papers\s+No videos/.test(all), 'nothing to watch in there');
    t.ok(!/\d folders?\b/.test(all), 'no card speaks of folders only');
    await p.until(() => fs.existsSync(path.join(c.saved, 'pictures')) && fs.readdirSync(path.join(c.saved, 'pictures')).filter(f => !/\.json|new/.test(f)).length >= 4, 'pictures of videos below');
    await p.picture('inside');
    // Found once, it is there at once when the page opens again.
    await page(p, 'folder'); t.ok((await text(p)).includes('3 videos'), 'still known on My folder');
    // Closing in the middle leaves nothing running.
    await p.send('script-message-to', 'home', 'page', 'home'); await p.settled();
    const bad = p.log.split('\n').filter(l => /\[home\]|stack traceback/.test(l)); t.same(bad.slice(0, 3), [], 'no errors');
  } catch (e) { t.ok(false, String(e.message).slice(0, 600)); }
  await stopAll(); fs.rmSync(V, { recursive: true, force: true });
  t.end(since);
})();
