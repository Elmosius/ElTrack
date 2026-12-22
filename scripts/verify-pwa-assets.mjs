import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.join('=') || true];
}));
const isVercel = args.vercel === true || process.env.NITRO_PRESET === 'vercel' || process.env.VERCEL === '1';
const target = path.resolve(root, args.target || (isVercel ? '.vercel/output/static' : '.output/public'));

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
  try {
    await access(filePath);
  } catch {
    throw new Error(`${label} is missing: ${relativePath}`);
  }
  return filePath;
}

const swPath = await requireFile(target, 'sw.js', 'PWA deploy target');
await requireFile(target, 'push-sw.js', 'PWA deploy target');
const manifestPath = await requireFile(target, 'manifest.json', 'PWA deploy target');
const swSource = await readFile(swPath, 'utf8');
const { imports, precache } = referencedFiles(swSource);
if (!imports.includes('push-sw.js')) throw new Error('Generated sw.js does not import push-sw.js.');
if (!imports.some((file) => /^workbox-[\w-]+\.js$/.test(file))) {
  throw new Error('Generated sw.js does not reference its Workbox runtime.');
}

if (!precache.some((file) => file.startsWith('assets/') && file.endsWith('.js'))) {
  throw new Error('Generated sw.js does not precache the application bundle.');
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const icon of manifest.icons ?? []) {
  await requireFile(target, icon.src, 'PWA manifest');
}
for (const importedFile of imports) {
  await requireFile(target, importedFile, 'PWA service worker import');
}
for (const precacheFile of precache) {
  await requireFile(target, precacheFile, 'PWA precache');
}

if (isVercel) {
  const configPath = await requireFile(path.resolve(root, '.vercel/output'), 'config.json', 'Vercel output');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  for (const route of config.routes ?? []) {
    if (route.headers?.['cache-control']?.includes('immutable') && route.src !== '/assets/(.*)') {
      throw new Error(`Vercel immutable cache rule may affect root PWA assets: ${route.src}`);
    }
  }
}

console.log(`PWA assets verified in ${path.relative(root, target)} (${imports.length} worker imports, ${precache.length} precache assets).`);
