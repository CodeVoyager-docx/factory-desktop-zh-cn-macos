#!/usr/bin/env node
import { readFile, writeFile, mkdir, copyFile, cp, rm, rename, stat, chmod, symlink, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const UPSTREAM_REPO = 'https://github.com/hxx344/factory-desktop-zh-cn.git';
export const DEFAULT_APP_PATH = '/Applications/Factory.app';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const REPO_ROOT = resolve(__dirname, '..');
export const DATA_DIR = process.env.FACTORY_ZH_DATA_DIR ? resolve(process.env.FACTORY_ZH_DATA_DIR) : REPO_ROOT;
export const UPSTREAM_DIR = join(DATA_DIR, 'upstream');
export const BACKUPS_DIR = join(DATA_DIR, 'backups');
export const ENTITLEMENTS_PATH = join(REPO_ROOT, 'lib', 'entitlements.plist');

export function resolveExtraDictPath() {
  const modern = join(REPO_ROOT, 'dictionaries', 'local-extra-zh-CN.json');
  if (existsSync(modern)) return modern;
  const legacy = join(DATA_DIR, 'local-extra-zh-CN.json');
  if (existsSync(legacy)) return legacy;
  return modern;
}

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function extractPlaceholders(text) {
  return [...text.matchAll(/\{\{[^}]+\}\}|<\/?[\p{L}\p{N}]+(?:\s[^>]*)?\s*\/?>|\$\{[^}]+\}/gu)]
    .map(match => match[0])
    .sort();
}

export function parseArgs(argv) {
  const opts = {
    command: 'status',
    app: DEFAULT_APP_PATH,
    quit: false,
    launch: false,
    dryRun: false,
    sign: '-',
    out: null,
    binDir: join(homedir(), '.local', 'bin'),
  };
  let commandSet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--app') {
      const val = argv[++i];
      if (!val) throw new Error('--app 需要指定 Factory.app 路径');
      opts.app = resolve(val);
    } else if (arg === '--out') {
      const val = argv[++i];
      if (!val) throw new Error('--out 需要指定输出文件路径');
      opts.out = resolve(val);
    } else if (arg === '--sign') {
      const val = argv[++i];
      if (!val) throw new Error('--sign 需要指定签名身份（默认为 "-" 表示 ad-hoc 本地签名）');
      opts.sign = val;
    } else if (arg === '--bin-dir') {
      const val = argv[++i];
      if (!val) throw new Error('--bin-dir 需要指定安装目录');
      opts.binDir = resolve(val);
    } else if (arg === '--quit') {
      opts.quit = true;
    } else if (arg === '--launch') {
      opts.launch = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '-h' || arg === '--help') {
      opts.command = 'help';
      commandSet = true;
    } else if (arg === '-v' || arg === '--version') {
      opts.command = 'version';
      commandSet = true;
    } else if (!arg.startsWith('-') && !commandSet) {
      opts.command = arg;
      commandSet = true;
    } else {
      throw new Error(`未知参数：${arg}（运行 factory-zh --help 查看用法）`);
    }
  }
  return opts;
}

function assertMacAndNode() {
  if (process.platform !== 'darwin') {
    throw new Error(`本工具仅支持 macOS（当前平台：${process.platform}）`);
  }
  const major = Number(process.versions.node.split('.')[0]);
  if (!Number.isFinite(major) || major < 22) {
    throw new Error(`需要 Node.js >= 22（当前版本：v${process.versions.node}）`);
  }
}

export function ensureUpstream({ pull = false } = {}) {
  const gitDir = join(UPSTREAM_DIR, '.git');
  const packFile = join(UPSTREAM_DIR, 'pack', 'zh-CN.json');
  const acornDir = join(UPSTREAM_DIR, 'node_modules', 'acorn');

  if (!existsSync(gitDir) || !existsSync(packFile)) {
    console.log('首次运行：正在稀疏克隆上游词典与引擎 (hxx344/factory-desktop-zh-cn)...');
    execFileSync('git', [
      'clone', '--depth', '1', '--filter=blob:none', '--no-checkout',
      UPSTREAM_REPO, UPSTREAM_DIR,
    ], { stdio: 'inherit' });
    execFileSync('git', ['-C', UPSTREAM_DIR, 'sparse-checkout', 'init', '--no-cone'], { stdio: 'inherit' });
    execFileSync('git', [
      '-C', UPSTREAM_DIR, 'sparse-checkout', 'set',
      '/package.json', '/package-lock.json', '/README.md', '/LICENSE',
      '/tools/', '/pack/zh-CN.json', '/profiles/',
    ], { stdio: 'inherit' });
    execFileSync('git', ['-C', UPSTREAM_DIR, 'checkout'], { stdio: 'inherit' });
  } else if (pull) {
    console.log('正在同步上游 hxx344/factory-desktop-zh-cn 最新词典与引擎...');
    execFileSync('git', ['-C', UPSTREAM_DIR, 'pull', '--ff-only'], { stdio: 'inherit' });
  }

  if (!existsSync(acornDir)) {
    console.log('正在安装 AST 解析依赖 (acorn)...');
    execFileSync('npm', [
      '--prefix', UPSTREAM_DIR, 'ci', '--ignore-scripts', '--no-audit', '--no-fund',
    ], { stdio: 'inherit' });
  }
}

let upstreamModulesCache = null;
async function loadUpstreamModules() {
  if (upstreamModulesCache) return upstreamModulesCache;
  ensureUpstream({ pull: false });
  const [asarMod, catalogMod, compatMod, patchMod] = await Promise.all([
    import(pathToFileURL(join(UPSTREAM_DIR, 'tools', 'asar.mjs')).href),
    import(pathToFileURL(join(UPSTREAM_DIR, 'tools', 'catalog.mjs')).href),
    import(pathToFileURL(join(UPSTREAM_DIR, 'tools', 'compatibility.mjs')).href),
    import(pathToFileURL(join(UPSTREAM_DIR, 'tools', 'patch.mjs')).href),
  ]);
  upstreamModulesCache = {
    parseAsar: asarMod.parseAsar,
    parse: catalogMod.parse,
    placeholders: catalogMod.placeholders,
    analyzeOriginal: compatMod.analyzeOriginal,
    buildCompatibilityPack: compatMod.buildCompatibilityPack,
    patchClient: patchMod.patchClient,
  };
  return upstreamModulesCache;
}

function appLayout(appPath) {
  const contents = join(appPath, 'Contents');
  return {
    app: appPath,
    contents,
    infoPlist: join(contents, 'Info.plist'),
    asar: join(contents, 'Resources', 'app.asar'),
    binary: join(contents, 'MacOS', 'Factory'),
    codeSig: join(contents, '_CodeSignature'),
  };
}

function plistGet(plistPath, keyPath) {
  return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${keyPath}`, plistPath], { encoding: 'utf8' }).trim();
}

function plistSet(plistPath, keyPath, value) {
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Set :${keyPath} ${value}`, plistPath], { encoding: 'utf8' });
}

function getAppVersion(layout) {
  return {
    version: plistGet(layout.infoPlist, 'CFBundleShortVersionString'),
    build: plistGet(layout.infoPlist, 'CFBundleVersion'),
    bundleId: plistGet(layout.infoPlist, 'CFBundleIdentifier'),
  };
}

function getPlistAsarHash(plistPath) {
  try {
    return plistGet(plistPath, 'ElectronAsarIntegrity:Resources/app.asar:hash');
  } catch {
    return null;
  }
}

function getRunningPids(layout) {
  try {
    const out = execFileSync('pgrep', ['-f', layout.binary], { encoding: 'utf8' }).trim();
    return out ? out.split(/\r?\n/).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function ensureStopped(layout, allowQuit) {
  let pids = getRunningPids(layout);
  if (!pids.length) return;
  if (!allowQuit) {
    throw new Error('Factory 正在运行。请先完全退出 Factory（Cmd+Q），或追加 --quit 参数自动优雅退出。');
  }
  console.log('检测到 Factory 正在运行，正在发送优雅退出指令...');
  try {
    execFileSync('osascript', ['-e', 'tell application id "com.electron.factory" to quit'], { stdio: 'ignore' });
  } catch {}
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    await delay(400);
    pids = getRunningPids(layout);
    if (!pids.length) {
      await delay(500);
      return;
    }
  }
  throw new Error('等待 Factory 优雅退出超时（15 秒）。请手动退出 Factory（Cmd+Q）后重试；未强制结束进程。');
}

function isPatchedAsar(parseAsar, asarBytes) {
  const archive = parseAsar(asarBytes);
  if (!archive.entries.has('factory-zh-CN.manifest.json')) return null;
  try {
    return JSON.parse(archive.read('factory-zh-CN.manifest.json').toString('utf8'));
  } catch {
    return { unknown: true };
  }
}

async function loadUpstreamPack() {
  const packPath = join(UPSTREAM_DIR, 'pack', 'zh-CN.json');
  if (!existsSync(packPath)) {
    throw new Error(`找不到上游语言包：${packPath}。请先运行 factory-zh update`);
  }
  const pack = JSON.parse(await readFile(packPath, 'utf8'));
  const { digest, ...contents } = pack;
  if (sha256(Buffer.from(JSON.stringify(contents))) !== digest) {
    throw new Error('上游语言包完整性校验失败');
  }
  return pack;
}

export async function loadExtraDict(extraPath = resolveExtraDictPath()) {
  if (!existsSync(extraPath)) return { byKey: {}, bySource: new Map(), path: extraPath };
  const raw = JSON.parse(await readFile(extraPath, 'utf8'));
  const byKey = raw.byKey ?? {};
  const bySource = new Map();
  for (const entry of Object.values(byKey)) {
    if (!entry?.source || !entry?.target) continue;
    if (!bySource.has(entry.source)) bySource.set(entry.source, new Set());
    bySource.get(entry.source).add(entry.target);
  }
  return { byKey, bySource, path: extraPath };
}

export function applyExtraDictionary(pack, catalogs, baseline, extra, placeholderFn = extractPlaceholders) {
  const stats = { appliedByKey: 0, appliedBySource: 0, remainingFallback: 0, skippedInvalid: 0 };
  if (!extra || !Object.keys(extra.byKey).length) return stats;

  function flattenEntries(value, segs = [], out = new Map()) {
    for (const [k, v] of Object.entries(value)) {
      const p = [...segs, k];
      const key = p.join('.');
      if (typeof v === 'string') out.set(key, { path: p, value: v });
      else if (v && typeof v === 'object') flattenEntries(v, p, out);
    }
    return out;
  }

  const curEntries = flattenEntries(catalogs.renderer);
  const baseHashes = baseline.sourceHashes?.renderer ?? {};
  const baseTargets = flattenEntries(baseline.resources);
  const baseByHash = new Map();
  for (const [k, h] of Object.entries(baseHashes)) {
    if (!baseByHash.has(h)) baseByHash.set(h, new Set());
    if (baseTargets.has(k)) baseByHash.get(h).add(baseTargets.get(k).value);
  }

  for (const [key, { path, value: source }] of curEntries) {
    const h = sha256(Buffer.from(source));
    const coveredByUpstream = baseHashes[key] === h || baseByHash.get(h)?.size === 1;
    if (coveredByUpstream) continue;

    let candidate = null;
    let mode = null;
    const keyEntry = extra.byKey[key];
    if (keyEntry && keyEntry.source === source && typeof keyEntry.target === 'string' && keyEntry.target.length > 0) {
      candidate = keyEntry.target;
      mode = 'key';
    } else if (extra.bySource.get(source)?.size === 1) {
      [candidate] = extra.bySource.get(source);
      mode = 'source';
    }

    if (!candidate) {
      stats.remainingFallback++;
      continue;
    }

    if (JSON.stringify(placeholderFn(source)) !== JSON.stringify(placeholderFn(candidate))) {
      stats.skippedInvalid++;
      stats.remainingFallback++;
      continue;
    }

    let node = pack.resources;
    for (const seg of path.slice(0, -1)) node = node[seg];
    node[path.at(-1)] = candidate;
    if (mode === 'key') stats.appliedByKey++;
    else stats.appliedBySource++;
  }

  const added = stats.appliedByKey + stats.appliedBySource;
  if (pack.coverage?.renderer && added > 0) {
    pack.coverage.renderer.localExtra = added;
    pack.coverage.renderer.covered += added;
    pack.coverage.renderer.fallback = Math.max(0, pack.coverage.renderer.fallback - added);
  }
  const { digest: _old, ...rest } = pack;
  pack.digest = sha256(Buffer.from(JSON.stringify(rest)));
  return stats;
}

export function makeSyntheticExeBinding(asarHeaderHash) {
  return Buffer.from(`{"file":"resources\\\\app.asar","alg":"sha256","value":"${asarHeaderHash}"}`);
}

function verifyCodesign(appPath, deep = false) {
  const args = ['--verify', '--strict'];
  if (deep) args.push('--deep');
  args.push(appPath);
  execFileSync('codesign', args, { stdio: 'pipe' });
}

function getCodesignSummary(appPath) {
  const res = spawnSync('codesign', ['-dv', '--verbose=2', appPath], { encoding: 'utf8' });
  const text = `${res.stderr ?? ''}\n${res.stdout ?? ''}`;
  if (text.includes('Signature=adhoc')) return 'ad-hoc 本地签名';
  const auth = text.match(/Authority=(.+)/);
  if (auth) return auth[1].trim();
  return text.trim().split('\n')[0] || '未知签名状态';
}

async function ensureBackup(parseAsar, layout, versionInfo, { allowCreate = true } = {}) {
  const backupDir = join(BACKUPS_DIR, versionInfo.version);
  const metaPath = join(backupDir, 'backup-meta.json');
  const currentAsar = await readFile(layout.asar);
  const patchedManifest = isPatchedAsar(parseAsar, currentAsar);

  if (existsSync(metaPath)) {
    const meta = JSON.parse(await readFile(metaPath, 'utf8'));
    const backupAsar = await readFile(join(backupDir, 'app.asar'));
    const backupPlist = await readFile(join(backupDir, 'Info.plist'));
    const backupBinary = await readFile(join(backupDir, 'Factory'));
    if (
      meta.version !== versionInfo.version ||
      sha256(backupAsar) !== meta.asarSha256 ||
      sha256(backupPlist) !== meta.infoPlistSha256 ||
      sha256(backupBinary) !== meta.binarySha256 ||
      !existsSync(join(backupDir, '_CodeSignature'))
    ) {
      throw new Error(`版本 ${versionInfo.version} 的原版备份校验失败，请检查 ${backupDir}`);
    }
    return { backupDir, meta, originalAsar: backupAsar, alreadyPatched: Boolean(patchedManifest) };
  }

  if (patchedManifest) {
    throw new Error(`检测到当前 Factory ${versionInfo.version} 已被汉化，但找不到对应的原版备份（${backupDir}）。请重新安装官方 Factory 后再试。`);
  }

  const archive = parseAsar(currentAsar);
  const actualHeaderHash = sha256(archive.rawHeader);
  const plistHash = getPlistAsarHash(layout.infoPlist);
  if (plistHash && plistHash !== actualHeaderHash) {
    throw new Error('当前 Factory.app 的 Info.plist 与 app.asar 完整性哈希不匹配，拒绝覆盖');
  }

  if (!allowCreate) {
    return {
      backupDir,
      meta: { version: versionInfo.version, build: versionInfo.build, asarHeaderSha256: actualHeaderHash },
      originalAsar: currentAsar,
      alreadyPatched: false,
    };
  }

  console.log(`正在备份原版 Factory ${versionInfo.version} 到 ${backupDir} ...`);
  await mkdir(backupDir, { recursive: true });
  const infoBytes = await readFile(layout.infoPlist);
  const binaryBytes = await readFile(layout.binary);
  await copyFile(layout.asar, join(backupDir, 'app.asar'));
  await copyFile(layout.infoPlist, join(backupDir, 'Info.plist'));
  await copyFile(layout.binary, join(backupDir, 'Factory'));
  const binStat = await stat(layout.binary);
  await chmod(join(backupDir, 'Factory'), binStat.mode);
  await rm(join(backupDir, '_CodeSignature'), { recursive: true, force: true });
  if (existsSync(layout.codeSig)) {
    await cp(layout.codeSig, join(backupDir, '_CodeSignature'), { recursive: true });
  }

  const meta = {
    format: 1,
    version: versionInfo.version,
    build: versionInfo.build,
    asarSha256: sha256(currentAsar),
    asarHeaderSha256: actualHeaderHash,
    infoPlistSha256: sha256(infoBytes),
    binarySha256: sha256(binaryBytes),
    createdAt: new Date().toISOString(),
  };
  await writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n');
  return { backupDir, meta, originalAsar: currentAsar, alreadyPatched: false };
}

async function restoreFilesFromBackup(layout, backupDir) {
  const tmpAsar = layout.asar + '.restore-tmp';
  const tmpPlist = layout.infoPlist + '.restore-tmp';
  const tmpBin = layout.binary + '.restore-tmp';

  await copyFile(join(backupDir, 'app.asar'), tmpAsar);
  await copyFile(join(backupDir, 'Info.plist'), tmpPlist);
  await copyFile(join(backupDir, 'Factory'), tmpBin);
  const binStat = await stat(join(backupDir, 'Factory'));
  await chmod(tmpBin, binStat.mode);

  await rename(tmpAsar, layout.asar);
  await rename(tmpPlist, layout.infoPlist);
  await rename(tmpBin, layout.binary);
  await rm(layout.codeSig, { recursive: true, force: true });
  if (existsSync(join(backupDir, '_CodeSignature'))) {
    await cp(join(backupDir, '_CodeSignature'), layout.codeSig, { recursive: true });
  }
}

async function cmdInstall(opts) {
  assertMacAndNode();
  const layout = appLayout(opts.app);
  if (!existsSync(layout.asar) || !existsSync(layout.infoPlist)) {
    throw new Error(`未找到有效的 Factory.app：${opts.app}`);
  }

  const { parseAsar, parse, placeholders, analyzeOriginal, buildCompatibilityPack, patchClient } = await loadUpstreamModules();
  if (!opts.dryRun) await ensureStopped(layout, opts.quit);

  const versionInfo = getAppVersion(layout);
  const { backupDir, meta, originalAsar, alreadyPatched } = await ensureBackup(
    parseAsar, layout, versionInfo, { allowCreate: !opts.dryRun },
  );
  if (alreadyPatched) {
    console.log(`检测到 Factory ${versionInfo.version} 已安装过汉化，将基于原版备份重新生成补丁...`);
  }

  console.log(`正在解析 Factory ${versionInfo.version}（Build ${versionInfo.build}）的原生 i18n 结构...`);
  const syntheticExe = makeSyntheticExeBinding(meta.asarHeaderSha256);
  const { profile, catalogs } = analyzeOriginal(originalAsar, syntheticExe);

  const baseline = await loadUpstreamPack();
  const pack = buildCompatibilityPack(profile, catalogs, baseline);
  const extra = await loadExtraDict();
  const extraStats = applyExtraDictionary(pack, catalogs, baseline, extra, placeholders);

  console.log('正在构建中文语言包并校验修改后的脚本语法...');
  const patched = patchClient(originalAsar, syntheticExe, profile, pack);
  const patchedArchive = parseAsar(patched.asar);
  parse(patchedArchive.read(profile.files.renderer.path).toString('utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  parse(patchedArchive.read(profile.files.main.path).toString('utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  const newHeaderHash = sha256(patchedArchive.rawHeader);

  const rc = pack.coverage.renderer;
  const dc = pack.coverage.desktop;
  const lc = pack.coverage.loader;

  if (opts.dryRun) {
    console.log('\n✅ Dry-run 预演全部通过（未修改任何应用文件）：');
    console.log(`- 客户端版本：Factory ${versionInfo.version} (Build ${versionInfo.build})`);
    console.log(`- 上游词典基线：v${baseline.version} (Factory ${baseline.clientVersion})`);
    console.log(`- 主界面词典：可覆盖 ${rc.covered}/${rc.total}（上游复用 ${rc.covered - (rc.localExtra ?? 0)}，本地增量 ${rc.localExtra ?? 0}，英文回退 ${rc.fallback}）`);
    console.log(`- 原生菜单词典：${dc.covered}/${dc.total}（英文回退 ${dc.fallback}）`);
    console.log(`- 启动页词典：${lc.covered}/${lc.total}（英文回退 ${lc.fallback}）`);
    console.log(`- 新 ASAR 头部 SHA256：${newHeaderHash}`);
    return;
  }

  await ensureStopped(layout, false);

  const tmpAsar = layout.asar + '.zh-tmp';
  const tmpPlist = layout.infoPlist + '.zh-tmp';
  let touchedOriginal = false;
  try {
    console.log('正在写入 app.asar 并更新 Info.plist ASAR 完整性哈希...');
    await writeFile(tmpAsar, patched.asar);
    await copyFile(join(backupDir, 'Info.plist'), tmpPlist);
    if (getPlistAsarHash(tmpPlist)) {
      plistSet(tmpPlist, 'ElectronAsarIntegrity:Resources/app.asar:hash', newHeaderHash);
    }

    touchedOriginal = true;
    await rename(tmpAsar, layout.asar);
    await rename(tmpPlist, layout.infoPlist);

    const signLabel = opts.sign === '-' ? 'ad-hoc 本地签名' : `证书「${opts.sign}」`;
    console.log(`正在执行 macOS 重签名（${signLabel}，不修改内部 Frameworks 签名）...`);
    execFileSync(
      'codesign',
      ['--force', '--sign', opts.sign, '--entitlements', ENTITLEMENTS_PATH, layout.app],
      { stdio: 'pipe' },
    );

    const verifyPlistHash = getPlistAsarHash(layout.infoPlist);
    const verifyActualHash = sha256(parseAsar(await readFile(layout.asar)).rawHeader);
    if (verifyActualHash !== newHeaderHash || (verifyPlistHash && verifyPlistHash !== newHeaderHash)) {
      throw new Error('安装后 ASAR 完整性哈希校验不一致');
    }
    verifyCodesign(layout.app, false);

    const receipt = {
      format: 1,
      clientVersion: versionInfo.version,
      clientBuild: versionInfo.build,
      upstreamPackVersion: baseline.version,
      upstreamBaselineVersion: baseline.clientVersion,
      signIdentity: opts.sign,
      packDigest: pack.digest,
      patchedAsarSha256: sha256(patched.asar),
      patchedHeaderSha256: newHeaderHash,
      coverage: pack.coverage,
      localExtra: extraStats,
      installedAt: new Date().toISOString(),
    };
    await writeFile(join(backupDir, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');

    console.log('\n✅ Factory macOS 汉化完成！');
    console.log(`- 客户端版本：Factory ${versionInfo.version} (Build ${versionInfo.build})`);
    console.log(`- 上游词典基线：v${baseline.version} (Factory ${baseline.clientVersion})`);
    console.log(`- 主界面词典：已覆盖 ${rc.covered}/${rc.total}（上游复用 ${rc.covered - (rc.localExtra ?? 0)}，本地增量补全 ${rc.localExtra ?? 0}，英文回退 ${rc.fallback}）`);
    console.log(`- 原生菜单词典：${dc.covered}/${dc.total}（英文回退 ${dc.fallback}）`);
    console.log(`- 启动页词典：${lc.covered}/${lc.total}（英文回退 ${lc.fallback}）`);
    console.log(`- ASAR 完整性校验：已更新并匹配（${newHeaderHash.slice(0, 12)}...）`);
    console.log(`- 代码签名：${signLabel}通过（codesign --verify --strict）`);
    console.log(`- 原版备份：${backupDir}`);
    console.log('\n使用提示：');
    console.log('1. 中文 macOS 系统启动后会自动使用简体中文；也可在 Settings → General → Language 中随时切换。');
    console.log('2. 首次重签后若遇到停在登录页或浏览器登录回调后仍要求登录，请按 Cmd+Q 彻底退出 Factory 再重新打开即可。');
  } catch (err) {
    await rm(tmpAsar, { force: true }).catch(() => {});
    await rm(tmpPlist, { force: true }).catch(() => {});
    if (touchedOriginal) {
      console.error(`\n⚠️ 安装过程中出现错误：${err.message}\n正在自动回滚至原版 Factory...`);
      await restoreFilesFromBackup(layout, backupDir);
      console.error('已回滚还原原版文件。');
    } else if (err.code === 'EPERM') {
      throw new Error(
        `写入 ${layout.app} 被 macOS「App 管理」隐私权限拦截（原版应用未改动）。\n` +
        `请在系统「终端 (Terminal.app)」中执行：\n  factory-zh install --quit --launch\n` +
        `或在「系统设置 → 隐私与安全性 → App 管理」中为当前终端宿主开启权限后重试。`,
      );
    }
    throw err;
  }

  if (opts.launch) {
    console.log('\n正在启动 Factory...');
    spawn('open', ['-a', layout.app], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function cmdRestore(opts) {
  assertMacAndNode();
  const layout = appLayout(opts.app);
  if (!existsSync(layout.asar) || !existsSync(layout.infoPlist)) {
    throw new Error(`未找到有效的 Factory.app：${opts.app}`);
  }
  const { parseAsar } = await loadUpstreamModules();
  const versionInfo = getAppVersion(layout);
  const currentAsar = await readFile(layout.asar);
  const patchedManifest = isPatchedAsar(parseAsar, currentAsar);
  const backupDir = join(BACKUPS_DIR, versionInfo.version);
  const metaPath = join(backupDir, 'backup-meta.json');

  if (!patchedManifest) {
    console.log(`当前 Factory ${versionInfo.version} 已是未汉化原版，无需恢复。`);
    return;
  }
  if (!existsSync(metaPath)) {
    throw new Error(`找不到 Factory ${versionInfo.version} 对应的原版备份（${backupDir}）；为避免误用旧版本备份，已拒绝恢复。`);
  }

  const meta = JSON.parse(await readFile(metaPath, 'utf8'));
  const backupAsar = await readFile(join(backupDir, 'app.asar'));
  if (sha256(backupAsar) !== meta.asarSha256) {
    throw new Error('原版备份 app.asar 校验失败，无法恢复');
  }

  await ensureStopped(layout, opts.quit);
  console.log(`正在恢复原版 Factory ${versionInfo.version} 及官方原始签名...`);
  try {
    await restoreFilesFromBackup(layout, backupDir);
  } catch (err) {
    if (err.code === 'EPERM') {
      throw new Error(
        `写入 ${layout.app} 被 macOS「App 管理」权限拦截。\n` +
        `请在系统「终端 (Terminal.app)」中执行 factory-zh restore --quit，或在「系统设置 → 隐私与安全性 → App 管理」中授权后重试。`,
      );
    }
    throw err;
  }
  verifyCodesign(layout.app, true);
  console.log(`✅ 已完整恢复 Factory ${versionInfo.version} 官方原版（codesign --verify --deep --strict 通过）！`);
}

async function cmdStatus(opts) {
  assertMacAndNode();
  const layout = appLayout(opts.app);
  if (!existsSync(layout.asar) || !existsSync(layout.infoPlist)) {
    throw new Error(`未找到有效的 Factory.app：${opts.app}`);
  }
  const { parseAsar } = await loadUpstreamModules();
  const versionInfo = getAppVersion(layout);
  const currentAsar = await readFile(layout.asar);
  const archive = parseAsar(currentAsar);
  const actualHeaderHash = sha256(archive.rawHeader);
  const plistHash = getPlistAsarHash(layout.infoPlist);
  const manifest = isPatchedAsar(parseAsar, currentAsar);
  const backupDir = join(BACKUPS_DIR, versionInfo.version);
  const hasBackup = existsSync(join(backupDir, 'backup-meta.json'));
  const receiptPath = join(backupDir, 'receipt.json');
  const receipt = existsSync(receiptPath) ? JSON.parse(await readFile(receiptPath, 'utf8')) : null;
  const baseline = await loadUpstreamPack().catch(() => null);
  const running = getRunningPids(layout).length > 0;

  let sigOk = false;
  try {
    verifyCodesign(layout.app, false);
    sigOk = true;
  } catch {}

  console.log(`应用路径：${layout.app}`);
  console.log(`客户端版本：Factory ${versionInfo.version} (Build ${versionInfo.build})`);
  console.log(`运行状态：${running ? '运行中' : '未运行'}`);
  console.log(`汉化状态：${manifest ? '已安装简体中文补丁' : '官方英文原版（未汉化）'}`);
  console.log(`ASAR 完整性：${!plistHash || plistHash === actualHeaderHash ? '正常匹配' : '⚠️ 不匹配'}`);
  console.log(`签名状态：${sigOk ? '有效' : '⚠️ 异常'}（${getCodesignSummary(layout.app)}）`);
  console.log(`当前版本原版备份：${hasBackup ? `存在（${backupDir}）` : '无'}`);
  if (baseline) {
    console.log(`上游语言包版本：v${baseline.version}（基线 Factory ${baseline.clientVersion}）`);
  }
  if (manifest && receipt?.coverage?.renderer) {
    const r = receipt.coverage.renderer;
    console.log(`本次汉化覆盖率：主界面 ${r.covered}/${r.total}（含本地增量 ${r.localExtra ?? 0}，英文回退 ${r.fallback}）`);
  }
}

async function cmdUpdate(opts) {
  assertMacAndNode();
  ensureUpstream({ pull: true });
  await cmdInstall(opts);
}

async function cmdReport(opts) {
  assertMacAndNode();
  const layout = appLayout(opts.app);
  if (!existsSync(layout.asar) || !existsSync(layout.infoPlist)) {
    throw new Error(`未找到有效的 Factory.app：${opts.app}`);
  }
  const { parseAsar, analyzeOriginal } = await loadUpstreamModules();
  const versionInfo = getAppVersion(layout);
  const backupAsarPath = join(BACKUPS_DIR, versionInfo.version, 'app.asar');
  const currentAsar = await readFile(layout.asar);
  const sourceAsar = isPatchedAsar(parseAsar, currentAsar)
    ? (existsSync(backupAsarPath) ? await readFile(backupAsarPath) : (() => { throw new Error('当前已汉化但找不到原版备份'); })())
    : currentAsar;

  const headerHash = sha256(parseAsar(sourceAsar).rawHeader);
  const { profile, catalogs } = analyzeOriginal(sourceAsar, makeSyntheticExeBinding(headerHash));
  const baseline = await loadUpstreamPack();
  const extra = await loadExtraDict();

  function flatten(value, segs = [], out = new Map()) {
    for (const [k, v] of Object.entries(value)) {
      const p = [...segs, k];
      const key = p.join('.');
      if (typeof v === 'string') out.set(key, v);
      else if (v && typeof v === 'object') flatten(v, p, out);
    }
    return out;
  }

  const curMap = flatten(catalogs.renderer);
  const baseHashes = baseline.sourceHashes?.renderer ?? {};
  const baseTargets = flatten(baseline.resources);
  const baseByHash = new Map();
  for (const [k, h] of Object.entries(baseHashes)) {
    if (!baseByHash.has(h)) baseByHash.set(h, new Set());
    if (baseTargets.has(k)) baseByHash.get(h).add(baseTargets.get(k));
  }

  const missing = [];
  for (const [key, source] of curMap) {
    const h = sha256(Buffer.from(source));
    if (baseHashes[key] === h || baseByHash.get(h)?.size === 1) continue;
    const ke = extra.byKey[key];
    if (ke && ke.source === source && ke.target) continue;
    if (extra.bySource.get(source)?.size === 1) continue;
    missing.push({ key, source });
  }

  console.log(`Factory ${profile.version}（基线 ${baseline.clientVersion}）：共 ${curMap.size} 条主界面词条，当前未翻译 ${missing.length} 条。`);
  if (opts.out) {
    await writeFile(opts.out, JSON.stringify(missing, null, 2) + '\n');
    console.log(`未翻译列表已写入：${opts.out}`);
  } else if (missing.length) {
    console.log(missing.slice(0, 20).map(x => `  - ${x.key}: ${JSON.stringify(x.source)}`).join('\n'));
    if (missing.length > 20) console.log(`  ... 其余 ${missing.length - 20} 条可用 --out <path> 导出`);
  }
}

async function cmdLink(opts) {
  const targetBin = join(REPO_ROOT, 'bin', 'factory-zh');
  await mkdir(opts.binDir, { recursive: true });
  const linkPath = join(opts.binDir, 'factory-zh');
  await unlink(linkPath).catch(err => { if (err.code !== 'ENOENT') throw err; });
  await symlink(targetBin, linkPath);
  console.log(`✅ 已安装全局命令：${linkPath} -> ${targetBin}`);
  const pathDirs = (process.env.PATH ?? '').split(':');
  if (!pathDirs.includes(opts.binDir)) {
    console.log(`提示：${opts.binDir} 尚未加入 PATH，可在 ~/.zshrc 中添加：\n  export PATH="${opts.binDir}:$PATH"`);
  }
}

async function printVersion() {
  const pkg = JSON.parse(await readFile(join(REPO_ROOT, 'package.json'), 'utf8'));
  console.log(`${pkg.name} v${pkg.version}`);
}

function printHelp() {
  console.log(`factory-zh — Factory Desktop macOS 简体中文汉化管理工具

用法：
  factory-zh status  [--app <Factory.app>]
      查看当前版本、汉化状态、ASAR 完整性校验与签名状态

  factory-zh install [--app <Factory.app>] [--quit] [--launch] [--sign <id>] [--dry-run]
      安装或重打简体中文补丁（首次运行自动拉取上游词典并完整备份原版）

  factory-zh update  [--app <Factory.app>] [--quit] [--launch] [--sign <id>]
      同步上游 hxx344/factory-desktop-zh-cn 最新词典并重新汉化

  factory-zh restore [--app <Factory.app>] [--quit]
      一键恢复当前版本的官方英文原版与 100% 原始公证签名

  factory-zh report  [--app <Factory.app>] [--out <file>]
      只读检测当前版本尚未翻译的英文词条

  factory-zh link    [--bin-dir ~/.local/bin]
      安装全局快捷命令 factory-zh

选项：
  --app <path>     指定 Factory.app 路径（默认 /Applications/Factory.app）
  --quit           若 Factory 正在运行，先通过 AppleScript 优雅退出
  --launch         汉化完成后自动重新启动 Factory
  --sign <id>      codesign 签名身份（默认 "-" 即 ad-hoc 本地签名）
  --dry-run        仅预演解析、词典构建与语法校验，不改动磁盘文件
  -v, --version    显示工具版本
  -h, --help       显示帮助信息

目录位置：
  项目目录：     ${REPO_ROOT}
  本地增量词典： ${resolveExtraDictPath()}
  原版备份目录： ${BACKUPS_DIR}`);
}

export async function runCli(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.command === 'install') await cmdInstall(opts);
  else if (opts.command === 'restore') await cmdRestore(opts);
  else if (opts.command === 'status') await cmdStatus(opts);
  else if (opts.command === 'update') await cmdUpdate(opts);
  else if (opts.command === 'report') await cmdReport(opts);
  else if (opts.command === 'link') await cmdLink(opts);
  else if (opts.command === 'version') await printVersion();
  else if (opts.command === 'help') printHelp();
  else throw new Error(`未知命令：${opts.command}（运行 factory-zh --help 查看用法）`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(__filename);
if (isMain) {
  runCli().catch(error => {
    console.error(`\n❌ 操作未完成：${error.message}`);
    process.exitCode = 1;
  });
}
