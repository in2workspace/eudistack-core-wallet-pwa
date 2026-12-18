/// <reference types="node" />
import { readdirSync, readFileSync, type Dirent } from 'fs';
import { join } from 'path';

// Every key used in the code exists in the three dictionaries, and they all have the same keys.

type Dictionary = Record<string, unknown>;

const APP_DIR = join(__dirname, '..', '..');
const I18N_DIR = join(APP_DIR, '..', 'assets', 'i18n');
const LANGUAGES = ['es', 'en', 'ca'] as const;

// Literals ending in '-' are prefixes completed at run time and are skipped.
const KEY_LITERAL = /['"`]([a-z][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)+)['"`]/g;
// File names such as 'auth.service.ts' look like keys too.
const FILE_NAME = /\.(ts|js|json|html|s?css|svg|png|jpe?g)$/;

function loadDictionary(language: string): Dictionary {
  return JSON.parse(readFileSync(join(I18N_DIR, `${language}.json`), 'utf8')) as Dictionary;
}

function flatten(dictionary: Dictionary, prefix = ''): string[] {
  return Object.entries(dictionary).flatMap(([key, value]) =>
    value !== null && typeof value === 'object'
      ? flatten(value as Dictionary, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry: Dirent) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    const isSource = (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) || entry.name.endsWith('.html');
    return isSource ? [path] : [];
  });
}

describe('translation keys', () => {
  const dictionaries = Object.fromEntries(LANGUAGES.map((l) => [l, new Set(flatten(loadDictionary(l)))]));
  const namespaces = new Set(flatten(loadDictionary('es')).map((key) => key.split('.')[0]));

  const usedKeys = new Map<string, string>();
  for (const file of sourceFiles(APP_DIR)) {
    for (const match of readFileSync(file, 'utf8').matchAll(KEY_LITERAL)) {
      const key = match[1];
      if (key.endsWith('-') || FILE_NAME.test(key) || !namespaces.has(key.split('.')[0])) continue;
      if (!usedKeys.has(key)) usedKeys.set(key, file.slice(APP_DIR.length + 1));
    }
  }

  it.each(LANGUAGES)('every key used in the code exists in %s.json', (language) => {
    const missing = [...usedKeys]
      .filter(([key]) => !dictionaries[language].has(key) && ![...dictionaries[language]].some((k) => k.startsWith(`${key}.`)))
      .map(([key, file]) => `${key} (${file})`);

    expect(missing).toEqual([]);
  });

  it('the three languages have the same keys', () => {
    const all = new Set(LANGUAGES.flatMap((l) => [...dictionaries[l]]));
    const gaps = LANGUAGES.flatMap((l) => [...all].filter((key) => !dictionaries[l].has(key)).map((key) => `${l}: ${key}`));

    expect(gaps).toEqual([]);
  });
});
