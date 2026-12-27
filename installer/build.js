// node installer/build.js <folder with the official mpv 0.42.0> <version> <out folder>
// Makes the full package (zip folder "mpv") and the installer. Needs NSIS 3: MAKENSIS says where makensis.exe is.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const [official, version, out] = process.argv.slice(2), root = path.join(__dirname, '..');
const MPV = 'dd3e3adb8987bf88fc26'; // the start of the SHA-256 of mpv.exe in mpv-v0.42.0-x86_64-w64-mingw32-full.zip
if (!crypto.createHash('sha256').update(fs.readFileSync(path.join(official, 'mpv.exe'))).digest('hex').startsWith(MPV)) throw new Error('not the official mpv.exe');
const stage = path.join(out, 'stage');
fs.rmSync(stage, { recursive: true, force: true });
fs.cpSync(official, stage, { recursive: true });
// Only what git knows: nothing of a person's own can slip in.
for (const f of execFileSync('git', ['ls-files', '-z', 'config', 'licenses'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)) {
  const to = path.join(stage, f.replace(/^config\//, 'portable_config/'));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(root, f), to);
}
fs.writeFileSync(path.join(stage, 'about.txt'), fs.readFileSync(path.join(__dirname, 'about.txt'), 'utf8').replace(/\r?\n/g, '\r\n'));
const files = [], folders = [];
(function walk(at) {
  for (const e of fs.readdirSync(path.join(stage, at), { withFileTypes: true })) {
    const p = at ? at + '\\' + e.name : e.name;
    if (e.isDirectory()) { walk(p); folders.push(p); } else files.push(p);
  }
})('');
const list = path.join(out, 'files.nsh');
fs.writeFileSync(list, '\ufeff' + [...files.map(f => `Delete "$INSTDIR\\${f}"`), ...folders.filter(f => f !== 'portable_config').map(f => `RMDir "$INSTDIR\\${f}"`)].join('\r\n') + '\r\n');
const setup = path.join(out, `mpv-${version}-setup-windows-x64.exe`);
execFileSync(process.env.MAKENSIS || 'makensis', ['/V2', '/WX', `/DFILES=${stage}`, `/DVERSION=${version}`, `/DLIST=${list}`, `/DOUT=${setup}`, path.join(__dirname, 'mpv.nsi')], { stdio: 'inherit' });
console.log(files.length + ' files, ' + setup);
