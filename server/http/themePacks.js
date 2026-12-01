import fsp from 'node:fs/promises';
import path from 'node:path';
import { THEME_LIMITS } from '../../shared/uiTheme.js';
import { sendError, sendJson } from './common.js';
import { serveFile } from './files.js';

const ZIP_NAME = /^[^/\\\0-\x1f]{1,180}\.zip$/i;

function safeZipName(name) {
  return typeof name === 'string' && !name.startsWith('.') && ZIP_NAME.test(name) && path.basename(name) === name;
}

async function catalogOf(dir) {
  const root = path.resolve(dir);
  let entries;
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch (e) {
    if (e?.code === 'ENOENT') return [];
    throw e;
  }

  const themes = [];
  for (const entry of entries) {
    if (!entry.isFile() || !safeZipName(entry.name)) continue;
    const abs = path.join(root, entry.name);
    const stat = await fsp.lstat(abs).catch((e) => {
      if (e?.code === 'ENOENT') return null;
      throw e;
    });
    if (!stat?.isFile() || stat.isSymbolicLink()) continue;
    themes.push({
      filename: entry.name,
      label: entry.name.slice(0, -4),
      size: stat.size,
    });
  }
  themes.sort((a, b) => a.filename.localeCompare(b.filename));
  return themes;
}

async function fileOf(dir, filename) {
  if (!safeZipName(filename)) return null;
  const root = path.resolve(dir);
  const abs = path.join(root, filename);
  if (path.dirname(abs) !== root) return null;
  const stat = await fsp.lstat(abs).catch((e) => {
    if (e?.code === 'ENOENT') return null;
    throw e;
  });
  if (!stat?.isFile() || stat.isSymbolicLink()) return null;
  const realRoot = await fsp.realpath(root).catch((e) => {
    if (e?.code === 'ENOENT') return null;
    throw e;
  });
  const realFile = await fsp.realpath(abs).catch((e) => {
    if (e?.code === 'ENOENT') return null;
    throw e;
  });
  if (!realRoot || !realFile) return null;
  const relative = path.relative(realRoot, realFile);
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) return null;
  const current = await fsp.stat(realFile).catch((e) => {
    if (e?.code === 'ENOENT') return null;
    throw e;
  });
  return current?.isFile() ? { abs: realFile, stat: current } : null;
}

export async function serveThemePacks(req, res, rest, dir, query, gzipCache, log) {
  if (rest === 'index.json') {
    sendJson(req, res, 200, { version: 1, themes: await catalogOf(dir) });
    return;
  }
  const file = await fileOf(dir, rest);
  if (!file) {
    sendError(req, res, 404, '页面不存在 · Not found', `/theme-packs/${rest}`.slice(0, 200));
    return;
  }
  if (file.stat.size > THEME_LIMITS.pack) {
    sendError(req, res, 413, '主题包过大 · Theme pack too large');
    return;
  }
  await serveFile(req, res, file.abs, file.stat, 'theme-packs', [rest], query, gzipCache, log, { cacheControl: 'no-cache' });
}
