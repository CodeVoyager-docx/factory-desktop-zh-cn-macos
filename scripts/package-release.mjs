#!/usr/bin/env node
import { readFile, mkdir, rm, writeFile, cp, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
const RELEASE_NAME = `Factory-Desktop-zh-CN-macOS-v${pkg.version}`;
const STAGE_DIR = join(DIST, RELEASE_NAME);

const INCLUDE_FILES = [
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'package.json',
  'install.sh',
  'update.sh',
  'restore.sh',
  'status.sh',
  'bin/factory-zh',
  'lib/mac-patcher.mjs',
  'lib/entitlements.plist',
  'dictionaries/local-extra-zh-CN.json',
];

function sha256File(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

await rm(STAGE_DIR, { recursive: true, force: true });
await mkdir(STAGE_DIR, { recursive: true });

for (const rel of INCLUDE_FILES) {
  const src = join(ROOT, rel);
  if (!existsSync(src)) {
    throw new Error(`打包缺少必需文件：${rel}`);
  }
  const dest = join(STAGE_DIR, rel);
  await mkdir(dirname(dest), { recursive: true });
  await cp(src, dest, { preserveTimestamps: true });
}

const zipPath = join(DIST, `${RELEASE_NAME}.zip`);
const tarPath = join(DIST, `${RELEASE_NAME}.tar.gz`);
await rm(zipPath, { force: true });
await rm(tarPath, { force: true });

execFileSync('zip', ['-r', '-q', zipPath, RELEASE_NAME], { cwd: DIST });
execFileSync('tar', ['-czf', tarPath, RELEASE_NAME], { cwd: DIST });

const checksums = [];
for (const artifact of [zipPath, tarPath]) {
  const bytes = await readFile(artifact);
  const hash = sha256File(bytes);
  const name = artifact.split('/').at(-1);
  checksums.push(`${hash}  ${name}`);
  await writeFile(`${artifact}.sha256`, `${hash}  ${name}\n`);
  const sizeKb = ((await stat(artifact)).size / 1024).toFixed(1);
  console.log(`📦 ${name} (${sizeKb} KiB)  sha256=${hash.slice(0, 16)}...`);
}

await writeFile(join(DIST, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
await rm(STAGE_DIR, { recursive: true, force: true });
console.log(`\n✅ 打包完成，产物位于：${DIST}`);
