// 深井 · DEEP SHAFT —— 零依赖本地服务器（ES Module，Node 16+）
//
// 为什么自带这个文件而不是让你 npx serve：
//   npx 首次运行要从 npm registry 下载包（需要联网、可能几十秒）；
//   本文件只用 Node 内置模块，离线可用。
//
// 为什么用 .mjs：目标机器的目录里可能有一个 package.json 写着
//   "type": "module"，那样 .js 会被当成 ESM，require 直接报错。
//   .mjs 永远按 ESM 解析，不受上层 package.json 影响。
//
// 用法：
//   node serve.mjs            → http://localhost:8080/
//   node serve.mjs 9000       → 换端口

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const START_PORT = parseInt(process.argv[2], 10) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('[错误] 当前目录下没有 index.html');
  console.error('       请把 serve.mjs 和 index.html 放在同一个目录里。');
  process.exit(1);
}

const rootResolved = path.resolve(ROOT);

const server = http.createServer((req, res) => {
  try {
    let rel = decodeURIComponent((req.url || '/').split('?')[0]);
    if (!rel || rel === '/') rel = '/index.html';

    // 目录穿越防护：解析后必须仍在 ROOT 之内
    const full = path.resolve(ROOT, '.' + rel);
    if (full !== rootResolved && !full.startsWith(rootResolved + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 forbidden');
      return;
    }

    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 not found: ' + rel);
        return;
      }
      const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = fs.createReadStream(full);
      stream.on('error', () => { try { res.destroy() } catch {} });
      stream.pipe(res);
    });
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('500 ' + e.message);
  }
});

let port = START_PORT;
let attempts = 0;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && attempts < 10) {
    attempts += 1;
    port += 1;
    server.listen(port, '127.0.0.1');
  } else {
    console.error('[错误] 启动失败: ' + err.message);
    process.exit(1);
  }
});

server.on('listening', () => {
  const url = 'http://localhost:' + port + '/';
  console.log('');
  console.log('  深井 · DEEP SHAFT');
  console.log('  打开地址: ' + url);
  console.log('  停止服务: Ctrl+C');
  console.log('');
  const cmd = process.platform === 'win32' ? 'start "" "' + url + '"'
    : process.platform === 'darwin' ? 'open "' + url + '"'
    : 'xdg-open "' + url + '"';
  try { exec(cmd, () => {}); } catch {}
});

server.listen(port, '127.0.0.1');
