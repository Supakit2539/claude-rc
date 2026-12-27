#!/usr/bin/env node
// Keeps the copies of the app in step with fire-alarm/wiring.html (the file you edit):
//   index.html         = wiring.html (installable phone app, PWA)
//   facp-offline.html  = one file with fonts and three.js inside, no PWA tags (opens from disk without internet)
//   sw.js              = cache name follows index.html, so installed apps pick up the new version
// Usage: node fire-alarm/tests/tools/sync.js                  write the copies
//        node fire-alarm/tests/tools/sync.js --check          only report what is out of date (exit 1 if anything is)
//        node fire-alarm/tests/tools/sync.js --artifact FILE  write the claude.ai page (web fonts, three.js from a CDN, no install tags)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.resolve(__dirname, '..', '..');
const rd = f => fs.readFileSync(path.join(APP, f), 'utf8');

function offlineCopy(src) {
  const a = src.indexOf('<link rel="manifest"'), b = src.indexOf('\n', src.indexOf('<meta name="description"'));
  if (a < 0 || b < 0) throw new Error('wiring.html: PWA tags not found');
  let s = src.slice(0, a) + src.slice(b + 1);
  const css = rd('fonts/fonts.css').trim().replace(/\s*\n\s*/g, '').replace(/url\(([^)]+\.woff2)\)/g, (m, f) =>
    `url(data:font/woff2;base64,${fs.readFileSync(path.join(APP, 'fonts', f)).toString('base64')})`);
  const link = '<link rel="stylesheet" href="fonts/fonts.css">';
  if (s.split(link).length !== 2) throw new Error('wiring.html: fonts link not found once');
  s = s.replace(link, () => `<style>${css}</style>\n<script>${rd('three.min.js')}</script>`);
  const t = "const THREE_SRC = 'three.min.js';";
  if (s.split(t).length !== 2) throw new Error('wiring.html: THREE_SRC line not found once');
  return s.replace(t, "const THREE_SRC = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';");
}
// the claude.ai page (the artifact): the publishing tool's skeleton, then the app with web fonts and three.js from a CDN
const SKELETON = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>';
function artifactCopy(src) {
  const t = src.indexOf('<title>'), h = src.indexOf('</head>\n<body>\n'), e = src.lastIndexOf('</body>');
  if (t < 0 || h < 0 || e < 0) throw new Error('wiring.html: <title> / </head><body> / </body> not found');
  const fonts = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=VT323&display=swap">';
  const head = src.slice(t, h).replace('<link rel="stylesheet" href="fonts/fonts.css">', () => fonts);
  const body = src.slice(h + '</head>\n<body>\n'.length, e).replace("const THREE_SRC = 'three.min.js';", "const THREE_SRC = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';");
  return SKELETON + '\n' + head + '\n' + body + '</body></html>';
}
const cacheName = index => 'facp-lab-' + crypto.createHash('sha1').update(index).digest('hex').slice(0, 10);
function swCopy(sw, index) {
  if (!/const CACHE = 'facp-lab-[0-9a-f]+';/.test(sw)) throw new Error('sw.js: CACHE line not found');
  return sw.replace(/const CACHE = 'facp-lab-[0-9a-f]+';/, `const CACHE = '${cacheName(index)}';`);
}
function expected() {
  const src = rd('wiring.html');
  return {'index.html': src, 'facp-offline.html': offlineCopy(src), 'sw.js': swCopy(rd('sw.js'), src)};
}
module.exports = {expected, offlineCopy, artifactCopy, cacheName};

if (require.main === module) {
  const ai = process.argv.indexOf('--artifact');
  if (ai > 0) { const out = process.argv[ai + 1]; if (!out) { console.log('usage: --artifact <file>'); process.exit(1); } fs.writeFileSync(out, artifactCopy(rd('wiring.html'))); console.log('wrote the claude.ai page to ' + out); process.exit(0); }
  const check = process.argv.includes('--check'), want = expected(), stale = [];
  for (const [f, body] of Object.entries(want)) {
    if (rd(f) === body) continue;
    stale.push(f);
    if (!check) fs.writeFileSync(path.join(APP, f), body);
  }
  if (check) { console.log(stale.length ? 'out of date: ' + stale.join(', ') : 'all copies match wiring.html'); process.exit(stale.length ? 1 : 0); }
  console.log(stale.length ? 'updated: ' + stale.join(', ') : 'nothing to update');
}
