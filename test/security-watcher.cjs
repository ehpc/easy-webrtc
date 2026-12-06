'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawn} = require('child_process');
const {createRequire} = require('module');
const notifierRequire = createRequire(require.resolve('simple-update-notifier/package.json'));
const semver = notifierRequire('semver');
assert.equal(semver.gt('1.2.0', '1.1.9'), true);
assert.equal(semver.gt('1.2.0', '1.2.0'), false);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trading-watch-'));
  const fixture = path.join(dir, 'watch.js');
  const stop = path.join(dir, 'stop');
  fs.writeFileSync(fixture, `const fs = require('fs'); console.log('fixture-start'); const interval = setInterval(() => { if (fs.existsSync(${JSON.stringify(stop)})) clearInterval(interval); }, 100);\n`);
  const child = spawn(process.execPath, [require.resolve('nodemon/bin/nodemon.js'), '--quiet', '--watch', fixture, '--exec', process.execPath, fixture], {cwd: dir, stdio: ['ignore', 'pipe', 'pipe']});
  const closed = new Promise(resolve => child.once('close', resolve));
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
    fs.writeFileSync(stop, 'stop');
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    let cleanupTimer;
    try {
      await Promise.race([closed, new Promise((_, reject) => { cleanupTimer = setTimeout(() => reject(new Error('nodemon fixture did not shut down')), 5000); })]);
    } finally {
      clearTimeout(cleanupTimer);
    }
    fs.rmSync(dir, {recursive: true, force: true});
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
