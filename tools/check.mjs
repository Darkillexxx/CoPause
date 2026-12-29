// Checks what can be checked without a browser: manifest, files, languages.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { LANGS, RTL, TEXT } from '../extension/i18n.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const problems = [];
const expect = (ok, text) => { if (!ok) problems.push(text); };

const manifest = JSON.parse(read('extension/manifest.json'));
expect(manifest.manifest_version === 3, 'manifest_version must be 3');
expect(manifest.version === JSON.parse(read('package.json')).version, 'manifest and package.json have different versions');
expect(read('CHANGELOG.md').includes(`## [${manifest.version}]`), `CHANGELOG.md has no entry for ${manifest.version}`);
expect(manifest.name.length <= 75, 'the name is longer than 75 characters');
expect(manifest.description.length <= 132, 'the description is longer than 132 characters');
for (const [size, path] of Object.entries(manifest.icons)) {
  const png = readFileSync(new URL(`extension/${path}`, root));
  expect(png.readUInt32BE(16) === Number(size) && png.readUInt32BE(20) === Number(size), `${path} is not ${size}x${size}`);
}

const scripts = readdirSync(new URL('extension/', root)).filter((f) => f.endsWith('.js'));
for (const file of scripts) {
  execFileSync(process.execPath, ['--check', new URL(`extension/${file}`, root).pathname.replace(/^\/([A-Z]:)/, '$1')], { stdio: 'inherit' });
  expect(!/\beval\(|new Function\(|innerHTML|https?:\/\/[^'"\s]+\.js/.test(read(`extension/${file}`)), `${file} has code the store does not accept`);
}

const html = read('extension/popup.html');
for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) expect(html.includes(`id="${id}"`), `popup.html uses a missing icon: ${id}`);
for (const [, path] of html.matchAll(/(?:src|href)="([\w./-]+\.\w+)"/g)) expect(existsSync(new URL(`extension/${path}`, root)), `popup.html uses a missing file: ${path}`);

const code = html + read('extension/popup.js') + read('extension/background.js');
const keys = Object.keys(TEXT.en);
for (const key of keys) expect(new RegExp(`["']${key}["']`).test(code), `the text "${key}" is never used`);
for (const [, key] of code.matchAll(/data-(?:t|ph|label|tip)="(\w+)"/g)) expect(keys.includes(key), `popup.html uses a missing text: ${key}`);

const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
expect(Object.keys(LANGS).join() === Object.keys(TEXT).join(), 'LANGS and TEXT list different languages');
for (const lang of Object.keys(LANGS)) {
  for (const key of keys) {
    expect(TEXT[lang][key]?.trim(), `${lang}.${key} is missing`);
    expect(holes(TEXT[lang][key] ?? '') === holes(TEXT.en[key]), `${lang}.${key} has different {placeholders}`);
  }
  expect(Object.keys(TEXT[lang]).length === keys.length, `${lang} has extra texts`);
}
for (const lang of RTL) expect(LANGS[lang], `unknown right-to-left language: ${lang}`);

if (problems.length) {
  console.error(problems.map((p) => `- ${p}`).join('\n'));
  process.exit(1);
}
console.log(`OK: version ${manifest.version}, ${Object.keys(LANGS).length} languages, ${keys.length} texts each`);
