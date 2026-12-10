import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {copyFile, cp, mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, extname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectId = process.env.RAILWAY_PROJECT_ID || 'f8bbd994-ee65-474b-936b-34823a83d7ff';
const service = process.env.RAILWAY_SERVICE || 'web';
const environment = process.env.RAILWAY_ENVIRONMENT || 'production';

const rootFiles = [
  'next-env.d.ts',
  'next.config.mjs',
  'package.json',
  'package-lock.json',
  'postcss.config.mjs',
  'prisma.config.ts',
  'railway.json',
  'tailwind.config.ts',
  'tsconfig.json',
];

const rootDirs = [
  'app',
  'certificates',
  'data',
  'prisma',
  'public',
  'scripts',
  'server',
  'shared',
];

const unityShellFiles = [
  'index.html',
  'session.js',
  'avatar.js',
  'Build/FutureCity.framework.js',
  'Build/FutureCity.loader.js',
];

const excludedUnityBinaryExts = new Set(['.data', '.wasm', '.br', '.gz', '.tmp']);

function findRailwayBinary() {
  const candidates = [
    process.env.RAILWAY_CLI,
    join(root, '.worktrees', 'railway-transfer', 'cli-5.77.1', process.platform === 'win32' ? 'railway.exe' : 'railway'),
    'railway',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === 'railway' || existsSync(candidate)) {
      const check = spawnSync(candidate, ['--version'], {encoding: 'utf8'});
      if (check.status === 0) return candidate;
    }
  }
  throw new Error('Railway CLI が見つかりません。RAILWAY_CLI 環境変数または PATH を確認してください。');
}

async function resolveFutureCityShell(expectedWasmSize) {
  const candidates = [
    process.env.RAILWAY_UNITY_SHELL_DIR,
    join(root, 'public', 'unity', 'FutureCity'),
  ].filter(Boolean);

  for (const dir of candidates) {
    const loaderPath = join(dir, 'Build', 'FutureCity.loader.js');
    if (!existsSync(loaderPath)) continue;
    const loader = await readFile(loaderPath, 'utf8');
    const match = loader.match(/wasmFileSize\s*:\s*(\d+)/);
    const loaderSize = match ? Number(match[1]) : null;
    if (loaderSize === expectedWasmSize && unityShellFiles.every(rel => existsSync(join(dir, rel)))) {
      return dir;
    }
  }
  throw new Error(
    `scripts/railway-webgl-assets.json の FutureCity.wasm (${expectedWasmSize} bytes) と一致する FutureCity.loader.js が見つかりません。` +
    ' RAILWAY_UNITY_SHELL_DIR で対応する FutureCity ディレクトリを指定してください。',
  );
}

function shouldCopy(src) {
  const rel = relative(root, src).replace(/\\/g, '/');
  if (!rel || rel === '.') return true;
  if (rel === 'data/material-uploads' || rel.startsWith('data/material-uploads/')) return false;
  if (rel === 'public/unity/FutureCity' || rel.startsWith('public/unity/FutureCity/')) return false;
  if (rel === 'public/unity/AvatarV3World20261104' || rel.startsWith('public/unity/AvatarV3World20261104/')) return false;
  if (rel === 'public/unity/AvatarFaceSeed20261103' || rel.startsWith('public/unity/AvatarFaceSeed20261103/')) return false;
  if (rel === 'public/unity/AvatarPreview' || rel.startsWith('public/unity/AvatarPreview/')) return false;
  if (rel.startsWith('public/unity/') && rel.includes('/Build/') && excludedUnityBinaryExts.has(extname(rel).toLowerCase())) {
    return false;
  }
  return true;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const detach = args.includes('--detach');
  const msgIdx = args.indexOf('--message');
  const message = msgIdx !== -1 && args[msgIdx + 1] ? args[msgIdx + 1] : undefined;

  const manifest = JSON.parse(await readFile(join(root, 'scripts', 'railway-webgl-assets.json'), 'utf8'));
  const futureWasm = manifest.find(item => item.path === 'public/unity/FutureCity/Build/FutureCity.wasm');
  if (!futureWasm) throw new Error('scripts/railway-webgl-assets.json に FutureCity.wasm がありません。');

  const futureShellDir = await resolveFutureCityShell(futureWasm.size);
  console.log(`deploy-railway: FutureCity shell verified (${futureShellDir}, wasmFileSize=${futureWasm.size})`);

  const v3Wasm = manifest.find(item => item.path === 'public/unity/AvatarV3Unified20261104/Build/AvatarV3Unified20261104.wasm');
  if (v3Wasm) {
    const v3LoaderPath = join(root, 'public', 'unity', 'AvatarV3Unified20261104', 'Build', 'AvatarV3Unified20261104.loader.js');
    if (existsSync(v3LoaderPath)) {
      const v3Loader = await readFile(v3LoaderPath, 'utf8');
      const v3Match = v3Loader.match(/wasmFileSize\s*:\s*(\d+)/);
      const v3LoaderSize = v3Match ? Number(v3Match[1]) : null;
      if (v3LoaderSize !== v3Wasm.size) {
        throw new Error(`AvatarV3Unified20261104.loader.js の wasmFileSize (${v3LoaderSize}) が scripts/railway-webgl-assets.json (${v3Wasm.size}) と一致しません。`);
      }
      console.log(`deploy-railway: AvatarV3 shell verified (wasmFileSize=${v3Wasm.size})`);
    }
  }

  const stageDir = await mkdtemp(join(tmpdir(), 'melife-railway-stage-'));
  try {
    for (const file of rootFiles) {
      const src = join(root, file);
      if (existsSync(src)) await copyFile(src, join(stageDir, file));
    }
    for (const dir of rootDirs) {
      const src = join(root, dir);
      if (existsSync(src)) await cp(src, join(stageDir, dir), {recursive: true, filter: shouldCopy});
    }
    for (const rel of unityShellFiles) {
      const target = join(stageDir, 'public', 'unity', 'FutureCity', rel);
      await mkdir(dirname(target), {recursive: true});
      await copyFile(join(futureShellDir, rel), target);
    }

    if (dryRun) {
      console.log(`deploy-railway: dry-run staging succeeded (verified and will clean up ${stageDir})`);
      return;
    }

    const railway = findRailwayBinary();
    const railwayArgs = [
      'up', stageDir,
      '--path-as-root',
      '--no-gitignore',
      '--project', projectId,
      '--service', service,
      '--environment', environment,
      ...(detach ? ['--detach'] : ['--ci']),
      ...(message ? ['--message', message] : []),
    ];
    console.log(`deploy-railway: running ${railway} up -> project=${projectId} service=${service} env=${environment}`);
    const result = spawnSync(railway, railwayArgs, {cwd: root, stdio: 'inherit'});
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  } finally {
    await rm(stageDir, {recursive: true, force: true});
  }
}

main().catch(error => {
  console.error('deploy-railway failed:', error.message);
  process.exitCode = 1;
});
