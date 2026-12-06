'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');
const {createRequire} = require('module');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-cache-editor-'));
const eslint = require.resolve('eslint/bin/eslint.js');
const editorRequire = createRequire(require.resolve('external-editor/package.json'));
const cacheRequire = createRequire(require.resolve('file-entry-cache/package.json'));
const inquirerRequire = createRequire(require.resolve('inquirer/package.json'));
try {
  assert.equal(cacheRequire('flat-cache/package.json').version.split('.')[0], '4');
  assert.equal(editorRequire('tmp/package.json').version.split('.')[1], '2');
  assert.equal(inquirerRequire('strip-ansi')('\u001b[31mRed\u001b[0m'), 'Red');
  assert.equal(inquirerRequire('string-width')('\u001b[31mRed\u001b[0m'), 3);
  const XRegExp = require('xregexp');
  const named = XRegExp('(?<year>[0-9]{4})-(?<month>[0-9]{2})');
  assert.equal(XRegExp.replace('2026-12', named, '${month}/${year}'), '12/2026');
  const {CLIEngine} = require('eslint');
  const jsx = new CLIEngine({cwd: process.cwd(), useEslintrc: false, parserOptions: {ecmaVersion: 2018, ecmaFeatures: {jsx: true}}, plugins: ['jsx-a11y'], rules: {'jsx-a11y/alt-text': 'error'}});
  const jsxResult = jsx.executeOnText('const image = <img src=\"x\" />;', path.join(dir, 'jsx.js'));
  assert.equal(jsxResult.errorCount, 1);
  assert.equal(jsxResult.results[0].messages[0].ruleId, 'jsx-a11y/alt-text');
  const packageData = {name: 'fixture', version: '1.0.0', repository: 'github:fixture/example'};
  require('normalize-package-data')(packageData);
  assert.equal(packageData.repository.url, 'git+https://github.com/fixture/example.git');
  const source = path.join(dir, 'fixture.js');
  const cache = path.join(dir, 'eslint-cache');
  fs.writeFileSync(source, 'var answer = 42;\n');
  const lint = () => spawnSync(process.execPath, [eslint, '--no-eslintrc', '--env', 'node', '--rule', 'no-undef:error', '--cache', '--cache-location', cache, source], {encoding: 'utf8'});
  let result = lint();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  result = lint();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  fs.writeFileSync(source, 'missingFixtureName = 42;\n');
  result = lint();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /no-undef/);
  fs.writeFileSync(source, 'var answer = 43;\n');
  result = lint();
  assert.equal(result.status, 0, result.stdout + result.stderr);

  const editorScript = path.join(dir, 'edit.cjs');
  fs.writeFileSync(editorScript, "require('fs').writeFileSync(process.argv[2], 'edited fixture');\n");
  delete process.env.VISUAL;
  process.env.EDITOR = `${process.execPath} ${editorScript}`;
  assert.equal(require('external-editor').edit('original fixture', {tmpdir: dir}), 'edited fixture');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['edit.cjs', 'eslint-cache', 'fixture.js']);
  console.log('Actual ESLint cache persisted and invalidated changes; external editor edited and removed its temporary file.');
} finally {
  fs.rmSync(dir, {recursive: true, force: true});
}
