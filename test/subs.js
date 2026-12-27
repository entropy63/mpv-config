// The subtitle search against made-up sites on this computer. No real site is asked.
//   pwsh -NoProfile -File test/hidden.ps1 90 node test/subs.js [windows]
// Without 'windows' no window is opened. The parts run two at a time, each with its own folder in test/out/subs.
const {spawn} = require('child_process'), path = require('path');
const parts = ['ask', 'take', ...(process.argv.includes('windows') ? ['window'] : [])], began = Date.now();
let passed = 0, failed = 0;

async function next() {
  for (let part; (part = parts.shift());) await new Promise(done => {
    const child = spawn(process.execPath, [path.join(__dirname, `subs-${part}.js`), part]);
    let said = '';
    child.stdout.on('data', d => said += d); child.stderr.on('data', d => said += d);
    child.on('exit', code => {
      const m = said.match(/(\d+) passed, (\d+) failed\s*$/);
      passed += m ? Number(m[1]) : 0; failed += m ? Number(m[2]) : 1;
      console.log(`${part}: ${said.trim() || 'ended without a word, code ' + code}`);
      done();
    });
  });
}
Promise.all([next(), next()]).then(() => {
  console.log(`${passed} passed, ${failed} failed, ${((Date.now() - began) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
});
