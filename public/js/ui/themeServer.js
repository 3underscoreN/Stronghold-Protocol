import { importThemeZip } from '../uiTheme.js';
import { THEME_LIMITS } from '../../../shared/uiTheme.js';

const ZIP_NAME = /^[^/\\\0-\x1f]{1,180}\.zip$/i;

export class ThemeServerError extends Error {
  /** @param {'catalog'|'download'|'too-big'|'bad-entry'} code */
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function isThemeEntry(value) {
  return value && typeof value === 'object'
    && typeof value.filename === 'string' && !value.filename.startsWith('.') && ZIP_NAME.test(value.filename)
    && typeof value.label === 'string' && Number.isSafeInteger(value.size) && value.size >= 0;
}

export async function fetchServerThemeCatalog(fetchImpl = globalThis.fetch) {
  const response = await fetchImpl('/theme-packs/index.json', { cache: 'no-store' });
  if (!response.ok) throw new ThemeServerError('catalog');
  const doc = await response.json();
  if (doc?.version !== 1 || !Array.isArray(doc.themes) || !doc.themes.every(isThemeEntry)) {
    throw new ThemeServerError('catalog');
  }
  return doc.themes;
}

export async function importServerThemePack(entry, { fetchImpl = globalThis.fetch, importZip = importThemeZip } = {}) {
  if (!isThemeEntry(entry)) throw new ThemeServerError('bad-entry');
  const response = await fetchImpl(`/theme-packs/${encodeURIComponent(entry.filename)}`, { cache: 'no-cache' });
  if (response.status === 413) throw new ThemeServerError('too-big');
  if (!response.ok) throw new ThemeServerError('download');
  const length = response.headers.get('content-length');
  if (length !== null && Number(length) > THEME_LIMITS.pack) throw new ThemeServerError('too-big');
  const blob = await response.blob();
  if (blob.size > THEME_LIMITS.pack) throw new ThemeServerError('too-big');
  return importZip(new File([blob], entry.filename, { type: 'application/zip' }));
}
