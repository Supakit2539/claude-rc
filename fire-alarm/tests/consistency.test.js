// The copies of the app agree: index.html = wiring.html, facp-offline.html and sw.js follow it (tools/sync.js fixes them)
'use strict';
const fs = require('fs'), path = require('path');
const {suite, APP, tmpDir} = require('./lib/harness');
const sync = require('./tools/sync');
(async () => {
  const T = await suite('consistency');
  const rd = f => fs.readFileSync(path.join(APP, f), 'utf8'), want = sync.expected();
  const fix = ' → run: node fire-alarm/tests/tools/sync.js';
  T.ok('index.html is the same as wiring.html', rd('index.html') === want['index.html'], 'index.html differs' + fix);
  T.ok('facp-offline.html is wiring.html with fonts and three.js inside', rd('facp-offline.html') === want['facp-offline.html'], 'facp-offline.html is out of date' + fix);
  T.ok('sw.js cache name follows index.html (installed apps update)', rd('sw.js') === want['sw.js'], 'sw.js cache name is old' + fix);
  const files = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(rd('sw.js'))[1]);
  const missing = files.filter(f => f !== './' && !fs.existsSync(path.join(APP, f)));
  T.ok(`every file the service worker caches exists (${files.length})`, !missing.length, missing);
  const man = JSON.parse(rd('manifest.webmanifest'));
  const icons = (man.icons || []).map(i => i.src).filter(s => !fs.existsSync(path.join(APP, s)));
  T.ok('manifest: valid, start page and icons present', man.name && man.start_url && man.icons.length && !icons.length, icons);
  // the download page of the Windows program (downloads/, made by desktop/build.js --publish) offers this version's exe
  const DL = path.join(APP, '..', 'downloads');
  if (fs.existsSync(path.join(DL, 'facp-wiring-lab.json'))) {
    const info = JSON.parse(fs.readFileSync(path.join(DL, 'facp-wiring-lab.json'), 'utf8')), ver = require(path.join(APP, 'desktop', 'package.json')).version;
    const exe = path.join(DL, String(info.file)), page = fs.readFileSync(path.join(DL, 'index.html'), 'utf8');
    const intact = fs.existsSync(exe) && fs.statSync(exe).size === info.size && require('crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex') === info.sha256;
    const others = fs.readdirSync(DL).filter(f => /\.exe$/i.test(f) && f !== info.file);
    T.ok(`download page: version ${info.version} = desktop/package.json, its exe there and intact, the page links it` + (info.version === ver ? '' : ' → run: node build.js --publish (fire-alarm/desktop)'),
      info.version === ver && info.file === `FACP-Wiring-Lab-Portable-${ver}.exe` && intact && page.includes(`href="${info.file}"`) && !/{{\w+}}/.test(page) && !others.length, {info, ver, intact, others});
  }
  const off = rd('facp-offline.html');
  T.ok('offline file needs no files next to it', !/href="fonts\/|src="three\.min\.js"|url\((?!data:)[^)]*\.woff2\)/.test(off));
  T.ok('offline file has no install tags (it is opened from disk)', !off.includes('rel="manifest"'));
  // the claude.ai page built from wiring.html (tools/sync.js --artifact): no install tags, web fonts, three.js from a CDN; it runs
  const art = sync.artifactCopy(rd('wiring.html'));
  T.ok('claude.ai page: built from wiring.html, no install tags, three.js from the CDN', !art.includes('rel="manifest"') && art.includes("THREE_SRC = 'https://cdn.jsdelivr.net/") && art.startsWith('<!doctype html><html><head>'));
  const {pathToFileURL} = require('url'), dir = tmpDir('facp-art-');
  fs.writeFileSync(path.join(dir, 'index.html'), art);
  const B = await T.open({url:'about:blank'});
  await B.ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());   // no internet in the test: fonts fall back
  await B.page.goto(pathToFileURL(path.join(dir, 'index.html')).href); await B.wait(800);
  await B.page.evaluate(() => document.getElementById('runBtn').click()); await B.wait(800);
  T.ok('claude.ai page: opens and runs (panel shows SYSTEM NORMAL)', /SYSTEM NORMAL/.test(await B.page.evaluate(() => document.getElementById('lcd').textContent)));
  await B.close();
  await T.done();
})();
