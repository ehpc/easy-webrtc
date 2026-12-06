'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const {execFileSync} = require('child_process');
const {CLIEngine} = require('eslint');
const httpProxy = require('http-proxy');
const {createRequire} = require('module');
const proxyRequire = createRequire(require.resolve('http-proxy/package.json'));
const redirectVersion = proxyRequire('follow-redirects/package.json').version.split('.').map(Number);
assert.ok(redirectVersion[0] === 1 && (redirectVersion[1] > 16 || (redirectVersion[1] === 16 && redirectVersion[2] >= 3)), 'http-proxy must use patched follow-redirects');

async function listen(server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-security-'));
  let upstream, gateway;
  try {
    fs.writeFileSync(path.join(tmp, '.eslintrc.yml'), 'root: true\nenv:\n  es6: true\nparserOptions:\n  ecmaVersion: 2018\nrules:\n  no-undef: error\n');
    const eslint = new CLIEngine({cwd: tmp});
    const lint = eslint.executeOnText('missingGlobal = 1;', path.join(tmp, 'fixture.js'));
    assert.equal(lint.errorCount, 1);
    assert.equal(lint.results[0].messages[0].ruleId, 'no-undef');
    const dir = path.join(tmp, 'made', 'nested');
    execFileSync(process.execPath, [require.resolve('mkdirp/bin/cmd.js'), '--mode=700', dir], {cwd: tmp});
    assert.ok(fs.statSync(dir).isDirectory());
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);

    upstream = http.createServer((req, res) => {
      if (req.url === '/redirect') { res.writeHead(302, {location: '/final'}); res.end(); }
      else if (req.url === '/final') { res.writeHead(200, {'content-type': 'text/plain'}); res.end('local redirect response'); }
      else { res.writeHead(404); res.end(); }
    });
    const target = await listen(upstream);
    const proxy = httpProxy.createProxyServer({target, followRedirects: true});
    gateway = http.createServer((req, res) => proxy.web(req, res));
    const address = await listen(gateway);
    const result = await new Promise((resolve, reject) => {
      const req = http.get(`${address}/redirect`, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {body += chunk;});
        res.on('end', () => resolve({status: res.statusCode, body}));
      });
      req.setTimeout(5000, () => req.destroy(new Error('proxy timed out')));
      req.on('error', reject);
      proxy.once('error', reject);
    });
    assert.deepEqual(result, {status: 200, body: 'local redirect response'});
    console.log('Actual ESLint YAML configuration, mkdirp CLI and local HTTP proxy redirect passed.');
  } finally {
    if (gateway) await new Promise(resolve => gateway.close(resolve));
    if (upstream) await new Promise(resolve => upstream.close(resolve));
    fs.rmSync(tmp, {recursive: true, force: true});
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
