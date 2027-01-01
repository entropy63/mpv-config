// node test/all.js [part ...] : every test, one line for each part. Run it through hidden.ps1.
// Never more than two mpv at a time: a part that starts two of its own waits until it is alone.
const { spawn } = require('child_process'), path = require('path');
const PARTS = [ // name, file and what it is given, how many mpv at once
  ['info', 'info', [], 2], ['saved', 'saved', [], 2], ['subs: ask', 'subs-ask', ['ask'], 2], ['subs: take', 'subs-take', ['take'], 2],
  ['held: fresh start', 'held', ['fresh']], ['held: page closed', 'held', ['closed']], ['held: set to 3x', 'held', ['faster']],
  ['held: graphics card', 'held', ['card']], ['over', 'over'], ['joined', 'joined'], ['subs: window', 'subs-window', ['window']],
  ['disk', 'disk'], ['next', 'next'], ['pages', 'pages'], ['inside', 'inside'], ['way back', 'way-back'], ['bar', 'bar'], ['back', 'back'], ['sorted', 'sorted'], ['kinds', 'kinds'], ['thousands', 'thousands'], ['older', 'older'], ['folders: list', 'folders', ['list']], ['folders: home', 'folders', ['home']], ['folders: cards', 'folders', ['cards']], ['folders: away', 'folders', ['away']], ['folders: small', 'folders', ['small']], ['folders: twelve', 'folders', ['twelve']], ['folders: large', 'folders', ['large']],
  ['menus: bar', 'menus', ['bar'], 2], ['menus: lists', 'menus', ['lists']], ['menus: away', 'menus', ['away']], ['menus: long', 'menus', ['long']], ['menus: small', 'menus', ['small']], ['menus: words', 'menus', ['words']],
  ['posters: names', 'posters-names'], ['posters: cards', 'posters', ['cards']], ['posters: trouble', 'posters', ['trouble']], ['posters: odd', 'posters', ['odd']],
  ['posters: seasons', 'posters', ['seasons']], ['posters: private', 'posters', ['private']],
  ['sync: own', 'sync', ['own']], ['sync: series', 'sync', ['series']], ['sync: who', 'sync', ['who']], ['sync: store', 'sync', ['store'], 2],
  ['added: keep', 'added', ['keep']], ['added: choice', 'added', ['choice']], ['added: hard', 'added', ['hard']], ['added: store', 'added', ['store'], 2], ['added: list', 'added', ['list']],
  ['speed: pop-up', 'speed', ['pop']], ['speed: slider', 'speed', ['slider']], ['speed: bar', 'speed', ['bar']],
  ['ask: card', 'ask', ['card']], ['ask: who', 'ask', ['who']], ['ask: keep', 'ask', ['keep']], ['ask: look', 'ask', ['look']],
  ['posters: choose', 'posters', ['choose']], ['settings', 'settings'], ['keys: all', 'keys', ['all']], ['keys: change', 'keys', ['change']], ['opening', 'opening'], ['pick', 'pick'], ['kit', 'kit'],
];
const names = process.argv.slice(2), since = Date.now(), seconds = from => ((Date.now() - from) / 1000).toFixed(0) + ' s';
const todo = PARTS.filter(p => !names.length || names.includes(p[1]));
let used = 0, bad = 0;

function next() {
  while (todo.length && used + (todo[0][3] || 1) <= 2) {
    const [name, file, args = [], mpv = 1] = todo.shift(), from = Date.now();
    used += mpv;
    let said = '';
    const p = spawn(process.execPath, [path.join(__dirname, file + '.js'), ...args]);
    p.stdout.on('data', d => said += d); p.stderr.on('data', d => said += d);
    p.on('exit', code => {
      const lines = said.trim().split('\n'), right = !code && !/WRONG|FAILED/.test(said);
      if (!right) bad++;
      console.log(`${right ? 'fine ' : 'WRONG'}  ${name}: ${right ? lines.pop().trim() : said.trim()} [${seconds(from)}]`);
      used -= mpv;
      next();
    });
  }
  if (!todo.length && !used) { console.log(`${bad ? bad + ' parts WRONG' : 'all fine'}, ${seconds(since)}`); process.exitCode = bad ? 1 : 0; }
}
next();
