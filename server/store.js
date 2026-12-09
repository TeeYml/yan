// One JSON file, written whole and swapped in, so a crash never leaves half a file
import fs from 'node:fs'; import path from 'node:path';
export function store(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = { links: {}, accounts: {}, gifts: {}, bounties: {}, pending: {}, posts: {}, water: { SUI: '0', LOFI: '0' }, since: null };
  if (fs.existsSync(file)) data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; // a broken file must stop us, not start us from zero
  return { data, save() { const t = file + '.new', f = fs.openSync(t, 'w', 0o600); fs.writeSync(f, JSON.stringify(data)); fs.fsyncSync(f); fs.closeSync(f); fs.renameSync(t, file); } };
}
