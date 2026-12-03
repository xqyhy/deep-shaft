import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const dir = path.join(root, '.testbuild');

if (!fs.existsSync(dir)) {
  console.error('先跑 scripts/build-tests.ps1');
  process.exit(2);
}

globalThis.__vitestResults = [];

const bundles = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
for (const b of bundles) {
  try {
    await import(pathToFileURL(path.join(dir, b)).href);
  } catch (err) {
    console.log('IMPORT FAIL ' + b);
    console.log('  ' + String(err && err.message ? err.message : err).split('\n').slice(0, 4).join('\n  '));
  }
}

const list = globalThis.__vitestResults;
/* 0 条用例 = 打包根本没成功，绝不能被当成"全绿" */
if (list.length === 0) {
  console.error('没有收集到任何用例：先确认 scripts/build-tests.ps1 成功，且 .testbuild 不为空。');
  process.exit(3);
}
const failed = list.filter((r) => !r.ok);
for (const r of failed) {
  console.log('FAIL ' + r.name);
  console.log('     ' + r.error);
}
console.log('');
console.log('tests ' + list.length + '  passed ' + (list.length - failed.length) + '  failed ' + failed.length);
process.exit(failed.length ? 1 : 0);
