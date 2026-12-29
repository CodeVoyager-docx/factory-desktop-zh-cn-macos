import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import {
  REPO_ROOT,
  ENTITLEMENTS_PATH,
  resolveExtraDictPath,
  parseArgs,
  sha256,
  extractPlaceholders,
  applyExtraDictionary,
  makeSyntheticExeBinding,
} from '../lib/mac-patcher.mjs';

test('parseArgs handles defaults and flags correctly', () => {
  const def = parseArgs([]);
  assert.equal(def.command, 'status');
  assert.equal(def.app, '/Applications/Factory.app');
  assert.equal(def.sign, '-');
  assert.equal(def.dryRun, false);

  const custom = parseArgs(['install', '--app', '/tmp/Factory.app', '--quit', '--launch', '--dry-run', '--sign', 'MyCert']);
  assert.equal(custom.command, 'install');
  assert.equal(custom.app, '/tmp/Factory.app');
  assert.equal(custom.quit, true);
  assert.equal(custom.launch, true);
  assert.equal(custom.dryRun, true);
  assert.equal(custom.sign, 'MyCert');

  assert.throws(() => parseArgs(['--unknown-flag']), /未知参数/);
  assert.throws(() => parseArgs(['install', '--app']), /--app/);
});

test('local-extra-zh-CN.json is valid and preserves every placeholder/tag', async () => {
  const dictPath = resolveExtraDictPath();
  const raw = JSON.parse(await readFile(dictPath, 'utf8'));
  assert.equal(raw.format, 1);
  assert.ok(raw.byKey && typeof raw.byKey === 'object');

  const keys = Object.keys(raw.byKey);
  assert.ok(keys.length >= 300, `Expected >= 300 entries, got ${keys.length}`);

  for (const [key, entry] of Object.entries(raw.byKey)) {
    assert.ok(!key.split('.').some(seg => ['__proto__', 'constructor', 'prototype'].includes(seg)), `Unsafe key: ${key}`);
    assert.equal(typeof entry.source, 'string', `Missing source for ${key}`);
    assert.equal(typeof entry.target, 'string', `Missing target for ${key}`);
    assert.ok(entry.source.length > 0 && entry.target.length > 0, `Empty entry for ${key}`);
    assert.deepEqual(
      extractPlaceholders(entry.target),
      extractPlaceholders(entry.source),
      `Placeholder mismatch for ${key}: ${entry.source} => ${entry.target}`,
    );
  }
});

test('applyExtraDictionary overlays safely without overwriting upstream or mismatched sources', () => {
  const catalogs = {
    renderer: {
      a: { unchanged: 'Hello', moved: 'Save changes', mutated: 'New text', brokenPlaceholder: 'Hi {{name}}' },
    },
  };
  const baseline = {
    resources: { a: { unchanged: '你好' } },
    sourceHashes: { renderer: { 'a.unchanged': sha256(Buffer.from('Hello')) } },
  };
  const pack = {
    resources: structuredClone(catalogs.renderer),
    coverage: { renderer: { covered: 1, fallback: 3, total: 4 } },
    digest: 'old',
  };
  pack.resources.a.unchanged = '你好';

  const byKey = {
    'a.unchanged': { source: 'Hello', target: '不应覆盖上游' },
    'other.key': { source: 'Save changes', target: '保存更改' },
    'a.mutated': { source: 'Old text', target: '旧译文不应套用' },
    'a.brokenPlaceholder': { source: 'Hi {{name}}', target: '你好 {{wrong}}' },
  };
  const bySource = new Map([
    ['Hello', new Set(['不应覆盖上游'])],
    ['Save changes', new Set(['保存更改'])],
    ['Old text', new Set(['旧译文不应套用'])],
    ['Hi {{name}}', new Set(['你好 {{wrong}}'])],
  ]);

  const stats = applyExtraDictionary(pack, catalogs, baseline, { byKey, bySource });
  assert.equal(pack.resources.a.unchanged, '你好');
  assert.equal(pack.resources.a.moved, '保存更改');
  assert.equal(pack.resources.a.mutated, 'New text');
  assert.equal(pack.resources.a.brokenPlaceholder, 'Hi {{name}}');
  assert.equal(stats.appliedByKey, 0);
  assert.equal(stats.appliedBySource, 1);
  assert.equal(stats.skippedInvalid, 1);
  assert.equal(stats.remainingFallback, 2);
  assert.equal(pack.coverage.renderer.covered, 2);
  assert.equal(pack.coverage.renderer.fallback, 2);
});

test('entitlements.plist is valid XML plist without Apple TeamID-bound keys', async () => {
  const xml = await readFile(ENTITLEMENTS_PATH, 'utf8');
  assert.ok(!xml.includes('keychain-access-groups'));
  assert.ok(!xml.includes('com.apple.application-identifier'));
  assert.ok(!xml.includes('com.apple.developer.team-identifier'));
  assert.ok(xml.includes('com.apple.security.cs.allow-jit'));
  if (process.platform === 'darwin') {
    execFileSync('plutil', ['-lint', ENTITLEMENTS_PATH], { stdio: 'pipe' });
  }
});

test('makeSyntheticExeBinding matches Electron ASAR integrity format', () => {
  const hash = 'a'.repeat(64);
  const buf = makeSyntheticExeBinding(hash).toString('utf8');
  assert.ok(buf.includes('resources\\\\app.asar'));
  assert.ok(buf.includes(hash));
});

test('required release files exist in repo root', async () => {
  for (const rel of ['README.md', 'LICENSE', 'package.json', 'install.sh', 'restore.sh', 'bin/factory-zh']) {
    const data = await readFile(join(REPO_ROOT, rel), 'utf8');
    assert.ok(data.length > 0, `${rel} should not be empty`);
  }
});
