// node test/pick.js : Windows' own dialogs, on a hidden desktop: the chosen path must come back whole.
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const { suite, clip, ROOT, OUT } = require('./lib');
const t = suite(), since = Date.now(), dir = path.join(OUT, 'pick', "مجلد 'الأفلام' & 😀");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'رحلة الصحراء.mkv'), sub = path.join(dir, 'ترجمة.srt');
clip(file); fs.writeFileSync(sub, '');
for (const [kind, want] of [['folder', dir], ['video', file], ['subtitle', sub]]) {
  const out = path.join(OUT, 'pick', kind + '.txt');
  const said = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'pick-test.ps1'),
    path.join(ROOT, 'config/scripts/home/pick.ps1'), kind, want, out]).toString().trim();
  t.same(fs.readFileSync(out, 'utf8'), want, `${kind} (${said})`);
}
t.end(since);
