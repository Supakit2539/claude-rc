// Installable app and offline use: the real index.html from a local web server, service worker caches every file,
// the app reloads and runs with the network off (3D included); facp-offline.html opens from disk with no network at all
'use strict';
const fs = require('fs'), path = require('path');
const {suite, serve, APP} = require('./lib/harness');
(async () => {
  const T = await suite('offline');
  const S = await serve();
  const cache = /const CACHE = '([^']+)'/.exec(fs.readFileSync(path.join(APP, 'sw.js'), 'utf8'))[1];
  const files = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(fs.readFileSync(path.join(APP, 'sw.js'), 'utf8'))[1]);
  for (const phone of [false, true]) {
    const L = phone ? 'phone' : 'computer';
    const A = await T.open({phone, url:S.url('index.html')});
    const sw = await A.page.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(ok => setTimeout(() => ok(false), 10000))]); return r; });
    T.ok(`${L}: service worker installed and ready`, sw);
    await A.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:10000}).catch(() => {});
    const c = await A.page.evaluate(async name => { const keys = await caches.keys(); if (!keys.includes(name)) return {keys}; const c = await caches.open(name); return {keys, n:(await c.keys()).length}; }, cache);
    T.ok(`${L}: cache ${cache} holds every app file (${files.length})`, c.n >= files.length, c);
    await A.ctx.setOffline(true);
    await A.page.reload(); await A.wait(1200);
    const st = await A.page.evaluate(() => ({title:document.title, lcd:!!document.getElementById('lcd'), font:document.fonts.check('16px "IBM Plex Sans Thai"'), online:navigator.onLine}));
    T.ok(`${L}: network off → app still opens from the cache, Thai font loaded`, /FACP/.test(st.title) && st.lcd && st.font && !st.online, st);
    await A.page.evaluate(() => document.getElementById('runBtn').click()); await A.wait(800);
    T.ok(`${L}: offline: simulation runs, panel shows SYSTEM NORMAL`, /SYSTEM NORMAL/.test(await A.page.evaluate(() => document.getElementById('lcd').textContent)));
    await A.page.evaluate(() => document.getElementById('v3Btn').click());
    const v3 = await A.page.waitForFunction(() => !document.getElementById('v3d').hidden && document.getElementById('v3msg').textContent === '' && document.getElementById('v3c').width > 0, null, {timeout:15000}).then(() => true).catch(() => false);
    T.ok(`${L}: offline: 3D view opens (three.js from the cache)`, v3, await A.page.evaluate(() => document.getElementById('v3msg') && document.getElementById('v3msg').textContent));
    await A.close();
  }
  // the one-file version, opened from disk with every network request refused
  const B = await T.open({url:'about:blank'});
  await B.ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  const blocked = []; B.page.on('requestfailed', r => blocked.push(r.url()));
  await B.page.goto('file://' + path.join(APP, 'facp-offline.html')); await B.wait(1200);
  const st = await B.page.evaluate(() => ({title:document.title, font:document.fonts.check('16px "IBM Plex Sans Thai"'), three:!!window.THREE, sw:!!document.querySelector('link[rel=manifest]')}));
  T.ok('facp-offline.html from disk: opens with fonts and three.js inside, no network needed', /FACP/.test(st.title) && st.font && st.three && !blocked.length, {st, blocked});
  await B.page.evaluate(() => document.getElementById('runBtn').click()); await B.wait(800);
  T.ok('facp-offline.html: simulation runs', /SYSTEM NORMAL/.test(await B.page.evaluate(() => document.getElementById('lcd').textContent)));
  await B.page.evaluate(() => document.getElementById('v3Btn').click());
  T.ok('facp-offline.html: 3D view opens', await B.page.waitForFunction(() => !document.getElementById('v3d').hidden && document.getElementById('v3msg').textContent === '' && document.getElementById('v3c').width > 0, null, {timeout:15000}).then(() => true).catch(() => false));
  await B.close(); await S.close();
  await T.done();
})();
