// Builds dist/copause-<version>.zip for the Chrome Web Store: only the files the extension runs.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const source = new URL('extension/', root);
const { version } = JSON.parse(readFileSync(new URL('manifest.json', source), 'utf8'));
const allowed = /^(manifest\.json|(background|content|i18n|net|popup)\.js|popup\.(html|css)|icons\/\d+\.png)$/;

const names = readdirSync(source, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => `${e.parentPath}/${e.name}`.replaceAll('\\', '/').split('/extension/').pop().replace(/^\/+/, '').replace(/\/+/g, '/'))
  .sort();
const extra = names.filter((n) => !allowed.test(n));
if (extra.length) throw new Error(`Unexpected files in extension/: ${extra.join(', ')}`);

const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // fixed, so the same files give the same zip
const files = [];
const index = [];
let offset = 0;
for (const name of names) {
  const data = readFileSync(new URL(name, source));
  const packed = deflateRawSync(data, { level: 9 });
  const title = Buffer.from(name);
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt16LE(8, 4);
  common.writeUInt16LE(DATE, 8);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(title.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, title, packed]);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, title]));
  files.push(local);
  offset += local.length;
}
const directory = Buffer.concat(index);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(names.length, 8);
end.writeUInt16LE(names.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);

mkdirSync(new URL('dist/', root), { recursive: true });
const zip = Buffer.concat([...files, directory, end]);
writeFileSync(new URL(`dist/copause-${version}.zip`, root), zip);
console.log(`dist/copause-${version}.zip, ${names.length} files, ${(zip.length / 1024).toFixed(1)} KB`);
