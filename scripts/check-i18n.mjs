#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const LOCALES_DIR = resolve(process.cwd(), 'apps/web/src/i18n/locales');
const SOURCE_LOCALE = 'en';
const NAMESPACES = [
  'common.json',
  'registry.json',
  'ui.json',
  'pages.json',
  'workflows.json',
  'tools-crypto.json',
  'tools-text.json',
  'tools-calc.json',
  'tools-dev.json',
  'tools-docs.json',
  'tools-image.json',
  'tools-media.json',
  'tools-pdf.json',
];
const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'];

function flattenKeys(obj, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flattenKeys(value, fullKey, out);
    } else if (typeof value === 'string') {
      out.set(fullKey, value);
    } else {
      throw new Error(`Invalid non-string leaf value at "${fullKey}"`);
    }
  }
  return out;
}

function stripPluralSuffix(key) {
  for (const suffix of PLURAL_SUFFIXES) {
    if (key.endsWith(suffix)) return key.slice(0, -suffix.length);
  }
  return key;
}

function extractPlaceholders(str) {
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  for (const m of str.matchAll(re)) found.add(m[1]);
  return found;
}

function validateNamespace(nsFile, locales) {
  const sourcePath = join(LOCALES_DIR, SOURCE_LOCALE, nsFile);
  if (!existsSync(sourcePath)) {
    console.error(`[FAIL] Missing source namespace: ${sourcePath}`);
    return true;
  }

  const sourceMap = flattenKeys(JSON.parse(readFileSync(sourcePath, 'utf8')));
  const sourceBaseKeys = new Map();
  for (const [key, val] of sourceMap.entries()) {
    const base = stripPluralSuffix(key);
    if (!sourceBaseKeys.has(base)) sourceBaseKeys.set(base, extractPlaceholders(val));
  }

  let hasError = false;
  for (const locale of locales) {
    const filePath = join(LOCALES_DIR, locale, nsFile);
    if (!existsSync(filePath)) {
      console.error(`[FAIL] ${locale}/${nsFile}: missing file`);
      hasError = true;
      continue;
    }

    let parsed;
    try {
      parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (err) {
      console.error(`[FAIL] ${locale}/${nsFile}: invalid JSON (${err.message})`);
      hasError = true;
      continue;
    }

    const localeMap = flattenKeys(parsed);
    const localeBaseKeys = new Set();
    const unknownKeys = [];
    const placeholderMismatches = [];

    for (const [key, val] of localeMap.entries()) {
      const base = stripPluralSuffix(key);
      localeBaseKeys.add(base);
      if (!sourceBaseKeys.has(base)) {
        unknownKeys.push(key);
        continue;
      }
      const expected = sourceBaseKeys.get(base);
      const actual = extractPlaceholders(val);
      const isNaturalCountForm =
        key.endsWith('_zero') || key.endsWith('_one') || key.endsWith('_two');
      const missingPh = [...expected].filter(
        (p) => !actual.has(p) && !(isNaturalCountForm && p === 'count'),
      );
      const extraPh = [...actual].filter((p) => !expected.has(p));
      if (missingPh.length > 0 || extraPh.length > 0) {
        placeholderMismatches.push({ key, missingPh, extraPh });
      }
    }

    const missingKeys = [...sourceBaseKeys.keys()].filter((b) => !localeBaseKeys.has(b));
    const coverage = Math.round(
      ((sourceBaseKeys.size - missingKeys.length) / sourceBaseKeys.size) * 100,
    );

    if (missingKeys.length > 0 || unknownKeys.length > 0 || placeholderMismatches.length > 0) {
      hasError = true;
      console.error(`[FAIL] ${locale}/${nsFile} (${coverage}% coverage):`);
      if (missingKeys.length > 0) {
        console.error(
          `  missing (${missingKeys.length}): ${missingKeys.slice(0, 10).join(', ')}${missingKeys.length > 10 ? '…' : ''}`,
        );
      }
      if (unknownKeys.length > 0) {
        console.error(
          `  unknown (${unknownKeys.length}): ${unknownKeys.slice(0, 10).join(', ')}${unknownKeys.length > 10 ? '…' : ''}`,
        );
      }
      for (const m of placeholderMismatches) {
        console.error(
          `  placeholders @ ${m.key}: missing=[${m.missingPh.join(',')}] extra=[${m.extraPh.join(',')}]`,
        );
      }
    } else {
      console.log(`[OK] ${locale}/${nsFile}: 100% (${localeMap.size} keys)`);
    }
  }

  return hasError;
}

function main() {
  const locales = readdirSync(LOCALES_DIR)
    .filter((name) => name !== SOURCE_LOCALE && statSync(join(LOCALES_DIR, name)).isDirectory())
    .sort();

  let hasError = false;
  for (const ns of NAMESPACES) {
    if (validateNamespace(ns, locales)) hasError = true;
  }

  console.log(`\nChecked ${locales.length} non-English locales across ${NAMESPACES.join(', ')}.`);
  if (hasError) process.exit(1);
}

main();
