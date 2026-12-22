import { copyFile, access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=') || true];
}));
const source = path.resolve(root, args.source || '.output/public');
const isVercel = args.vercel === true || process.env.NITRO_PRESET === 'vercel' || process.env.VERCEL === '1';
const target = path.resolve(root, args.target || (isVercel ? '.vercel/output/static' : '.output/public'));

async function exists(filePath) {
  try { await access(filePath); return true; } catch { return false; }
}

function referencedFiles(swSource) {
  const imports = [
    ...[...swSource.matchAll(/importScripts\(([^)]*)\)/g)]
      .flatMap((match) => [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((item) => item[1])),
    ...[...swSource.matchAll(/['"]\.\/(workbox-[\w-]+)['"]/g)].map((match) => `${match[1]}.js`),
  ];
  const precache = [...swSource.matchAll(/url:\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
  return { imports, precache };
}

async function requireFile(directory, relativePath, label) {
  const normalized = path.normalize(relativePath);
  if (path.isAbsolute(normalized) || normalized.startsWith('..')) {
    throw new Error(`${label} contains an unsafe asset path: ${relativePath}`);
  }
  const filePath = path.join(directory, normalized);
  if (!await exists(filePath)) throw new Error(`${label} is missing: ${relativePath}`);
  return filePath;
}

await requireFile(source, 'sw.js', 'PWA source');
await requireFile(source, 'push-sw.js', 'PWA source');
await requireFile(source, 'manifest.json', 'PWA source');
const swSource = await readFile(path.join(source, 'sw.js'), 'utf8');
const { imports, precache } = referencedFiles(swSource);
if (!imports.includes('push-sw.js')) throw new Error('Generated sw.js does not import push-sw.js.');
if (!imports.some((file) => /^workbox-[\w-]+\.js$/.test(file))) {
  throw new Error('Generated sw.js does not reference its Workbox runtime.');
}

if (isVercel) {
  await requireFile(path.resolve(root, '.vercel/output'), 'config.json', 'Vercel output');
  await copyFile(path.join(source, 'sw.js'), path.join(target, 'sw.js'));
  for (const importedFile of imports) {
    await requireFile(source, importedFile, 'PWA source');
    await copyFile(path.join(source, importedFile), path.join(target, importedFile));
  }
  for (const precacheFile of precache) {
    if (!await exists(path.join(target, precacheFile))) {
      await requireFile(source, precacheFile, 'PWA source precache');
      await copyFile(path.join(source, precacheFile), path.join(target, precacheFile));
    }
  }
}

await requireFile(target, 'sw.js', 'PWA deploy target');
await requireFile(target, 'push-sw.js', 'PWA deploy target');
await requireFile(target, 'manifest.json', 'PWA deploy target');
const manifest = JSON.parse(await readFile(path.join(target, 'manifest.json'), 'utf8'));
for (const icon of manifest.icons ?? []) {
  await requireFile(target, icon.src, 'PWA manifest');
}
const targetWorker = await readFile(path.join(target, 'sw.js'), 'utf8');
const targetReferences = referencedFiles(targetWorker);
for (const importedFile of targetReferences.imports) {
  await requireFile(target, importedFile, 'PWA service worker import');
}
for (const precacheFile of targetReferences.precache) {
  await requireFile(target, precacheFile, 'PWA precache');
}

if (isVercel) {
  const config = JSON.parse(await readFile(path.resolve(root, '.vercel/output/config.json'), 'utf8'));
  for (const route of config.routes ?? []) {
    if (route.headers?.['cache-control']?.includes('immutable') && route.src !== '/assets/(.*)') {
      throw new Error(`Vercel immutable cache rule may affect root PWA assets: ${route.src}`);
    }
  }
}

console.log(`PWA assets verified in ${path.relative(root, target)} (${imports.length} worker imports, ${precache.length} precache assets).`);
