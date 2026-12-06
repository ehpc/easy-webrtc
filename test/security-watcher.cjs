'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawn} = require('child_process');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trading-watch-'));
  const fixture = path.join(dir, 'watch.js');
  fs.writeFileSync(fixture, "console.log('fixture-start'); setInterval(() => {}, 1000);\n");
  const child = spawn(process.execPath, [require.resolve('nodemon/bin/nodemon.js'), '--quiet', '--watch', fixture, '--exec', process.execPath, fixture], {cwd: dir, stdio: ['ignore', 'pipe', 'pipe']});
  let output = '', errors = '', starts = 0, timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`nodemon restart timed out: ${errors}`)), 12000);
      child.stderr.on('data', chunk => { errors += chunk; });
      child.stdout.on('data', chunk => {
        output += chunk;
        const found = (output.match(/fixture-start/g) || []).length;
        if (found > starts) {
          starts = found;
          if (starts === 1) setTimeout(() => fs.appendFileSync(fixture, '// changed\n'), 500);
          if (starts >= 2) { clearTimeout(timer); resolve(); }
        }
      });
      child.once('error', reject);
      child.once('exit', code => { if (starts < 2) reject(new Error(`nodemon exited before restart: ${code}; ${errors}`)); });
    });
    assert.ok(starts >= 2, 'nodemon did not restart after a file change');
    console.log('Actual nodemon CLI started and restarted its isolated watched program.');
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(dir, {recursive: true, force: true});
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
