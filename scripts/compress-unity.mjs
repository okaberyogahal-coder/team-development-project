import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {readdir, readFile, rename, stat, unlink, writeFile} from 'node:fs/promises';
import {availableParallelism} from 'node:os';
import {extname, join, resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {constants as zlibConstants, createBrotliCompress, createGzip} from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const unityRoot = resolve(root, 'public/unity');
const targetExtensions = new Set(['.data', '.wasm', '.js']);
const excludedBuildDirs = new Set(['AvatarV3World20261104', 'AvatarPreview']);
const minBytes = 16 * 1024;
const defaultBrotliQuality = process.env.RAILWAY_ENVIRONMENT || process.env.CI ? '9' : '5';
const brotliQuality = Math.min(11, Math.max(1, Number.parseInt(process.env.UNITY_BROTLI_QUALITY || defaultBrotliQuality, 10) || 5));
const concurrency = Math.max(1, Math.min(4, availableParallelism()));

async function statOrNull(filePath) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function compressFile(sourcePath, targetPath, createCompressor) {
  const tempPath = `${targetPath}.${process.pid}.${Math.random().toString(16).slice(2, 8)}.tmp`;
  try {
    await pipeline(createReadStream(sourcePath), createCompressor(), createWriteStream(tempPath));
    await rename(tempPath, targetPath);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}

async function collectTargets() {
  const entries = await readdir(unityRoot, {withFileTypes: true}).catch(() => []);
  const targets = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || excludedBuildDirs.has(entry.name)) continue;
    const buildDir = join(unityRoot, entry.name, 'Build');
    const files = await readdir(buildDir, {withFileTypes: true}).catch(() => []);
    for (const file of files) {
      if (!file.isFile()) continue;
      if (file.name.endsWith('.br') || file.name.endsWith('.gz') || file.name.endsWith('.tmp')) continue;
      if (!targetExtensions.has(extname(file.name).toLowerCase())) continue;
      const fullPath = join(buildDir, file.name);
      const info = await statOrNull(fullPath);
      if (info && info.isFile() && info.size >= minBytes) {
        targets.push({fullPath, relPath: `${entry.name}/Build/${file.name}`, info});
      }
    }
  }
  return targets;
}

async function runPool(items, limit, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  const runners = Array.from({length: Math.min(limit, items.length)}, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

async function hashFile(filePath) {
  const hash = createHash('sha256');
  await new Promise((resolvePromise, rejectPromise) => {
    const stream = createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', rejectPromise);
    stream.on('end', resolvePromise);
  });
  return hash.digest('hex');
}

async function stampBuildVersions(targets) {
  const byDir = new Map();
  for (const target of targets) {
    const dirName = target.relPath.split('/')[0];
    const list = byDir.get(dirName) || [];
    list.push(target);
    byDir.set(dirName, list);
  }
  for (const [dirName, items] of byDir.entries()) {
    const indexPath = join(unityRoot, dirName, 'index.html');
    const html = await readFile(indexPath, 'utf8').catch(() => null);
    if (!html) continue;
    const versionHash = createHash('sha256');
    const sorted = [...items].sort((a, b) => a.relPath.localeCompare(b.relPath));
    for (const item of sorted) {
      if (item.relPath.endsWith('.loader.js')) continue;
      versionHash.update(item.relPath);
      versionHash.update(':');
      versionHash.update(await hashFile(item.fullPath));
      versionHash.update('\n');
    }
    const tag = versionHash.digest('hex').slice(0, 12);
    let updated = html.replace(
      /(Build\/[A-Za-z0-9._-]+\.(?:data|wasm|framework\.js))(?:\?v=[a-f0-9]+)?/g,
      `$1?v=${tag}`,
    );
    for (const shellScript of ['session.js', 'avatar.js', 'bridge.js']) {
      const scriptPath = join(unityRoot, dirName, shellScript);
      const scriptInfo = await statOrNull(scriptPath);
      if (!scriptInfo?.isFile()) continue;
      const scriptTag = (await hashFile(scriptPath)).slice(0, 12);
      const escaped = shellScript.replace('.', '\\.');
      updated = updated.replace(
        new RegExp(`(src=["'])(${escaped})(?:\\?v=[a-f0-9]+)?(["'])`, 'g'),
        `$1$2?v=${scriptTag}$3`,
      );
    }
    if (updated !== html) {
      await writeFile(indexPath, updated, 'utf8');
      console.log(`compress-unity: stamped ${dirName}/index.html -> ?v=${tag}`);
    }
  }
}

async function main() {
  const targets = await collectTargets();
  if (!targets.length) {
    console.log('compress-unity: no Unity Build artifacts found under public/unity.');
    return;
  }

  const results = await runPool(targets, concurrency, async ({fullPath, relPath, info}) => {
    const brPath = `${fullPath}.br`;
    const gzPath = `${fullPath}.gz`;
    let updated = 0;

    let brStat = await statOrNull(brPath);
    if (!brStat || brStat.size === 0 || brStat.mtimeMs < info.mtimeMs) {
      await compressFile(fullPath, brPath, () => createBrotliCompress({
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: brotliQuality,
          [zlibConstants.BROTLI_PARAM_SIZE_HINT]: info.size,
        },
      }));
      brStat = await stat(brPath);
      updated++;
    }

    let gzStat = await statOrNull(gzPath);
    if (!gzStat || gzStat.size === 0 || gzStat.mtimeMs < info.mtimeMs) {
      await compressFile(fullPath, gzPath, () => createGzip({level: 6}));
      gzStat = await stat(gzPath);
      updated++;
    }

    return {relPath, raw: info.size, br: brStat.size, gz: gzStat.size, updated};
  });

  let totalRaw = 0;
  let totalBr = 0;
  let totalGz = 0;
  let generated = 0;

  for (const {relPath, raw, br, gz, updated} of results) {
    totalRaw += raw;
    totalBr += br;
    totalGz += gz;
    generated += updated;
    const brPct = ((1 - br / raw) * 100).toFixed(1);
    const gzPct = ((1 - gz / raw) * 100).toFixed(1);
    console.log(
      `compress-unity: ${relPath}  raw=${(raw / 1048576).toFixed(2)}MB  br=${(br / 1048576).toFixed(2)}MB (-${brPct}%)  gz=${(gz / 1048576).toFixed(2)}MB (-${gzPct}%)`,
    );
  }

  console.log(
    `compress-unity: total raw=${(totalRaw / 1048576).toFixed(2)}MB -> br=${(totalBr / 1048576).toFixed(2)}MB (-${((1 - totalBr / totalRaw) * 100).toFixed(1)}%), gz=${(totalGz / 1048576).toFixed(2)}MB (-${((1 - totalGz / totalRaw) * 100).toFixed(1)}%) [updated ${generated} files, concurrency=${concurrency}]`,
  );
  await stampBuildVersions(targets);
}

main().catch(error => {
  console.error('compress-unity failed:', error);
  process.exitCode = 1;
});
