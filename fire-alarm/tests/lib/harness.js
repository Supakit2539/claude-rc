// Test harness for FACP Wiring Lab: opens a copy of wiring.html in Chromium (Playwright) with a hook that evaluates code
// inside the app's own scope, so tests can drive the simulator the way the UI does and read its state.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), {pathToFileURL} = require('url');
let chromium;
try { ({chromium} = require('playwright')); }
catch (e) { console.error('Playwright not found. In the repo folder run: npm install --no-save playwright && npx playwright install chromium'); process.exit(2); }
const APP = path.resolve(__dirname, '..', '..');

// wiring.html with a hook that evaluates code inside the app's scope; base = where its relative files load from
function instrument(base) {
  let s = fs.readFileSync(path.join(APP, 'wiring.html'), 'utf8');
  if (!s.includes('<head>')) throw new Error('wiring.html: <head> not found');
  if (base) s = s.replace('<head>', `<head><base href="${base}">`);
  const end = s.lastIndexOf('\n})();\n</script>');
  if (end < 0) throw new Error('wiring.html: end of the main script "})();" not found');
  return s.slice(0, end) + '\nwindow.__e = c => eval(c);' + s.slice(end);
}
// a temporary folder removed when the test process ends
function tmpDir(prefix = 'facp-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  process.on('exit', () => { try { fs.rmSync(dir, {recursive:true, force:true}); } catch (e) {} });
  return dir;
}
let pageURL = null;
function testPage() {   // file:// copy, fonts, icons and three.js from the app folder
  if (pageURL) return pageURL;
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'app.html'), instrument(pathToFileURL(APP).href + '/'));
  return (pageURL = pathToFileURL(path.join(dir, 'app.html')).href);
}
// a local web server for the app folder (service worker, fetch): /__test.html is the instrumented page
const MIME = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.png':'image/png', '.woff2':'font/woff2', '.svg':'image/svg+xml'};
function serve() {
  const http = require('http');
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let body = null, type = 'text/html; charset=utf-8';
    if (u === '/__test.html') body = instrument(null);
    else {
      const f = path.join(APP, u === '/' ? 'index.html' : u);
      if (f.startsWith(APP) && fs.existsSync(f) && fs.statSync(f).isFile()) { body = fs.readFileSync(f); type = MIME[path.extname(f)] || 'application/octet-stream'; }
    }
    if (body == null) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-cache'}); res.end(body);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({url:p => `http://127.0.0.1:${srv.address().port}/${p || ''}`, close:() => new Promise(c => srv.close(c))})));
}

const DESKTOP = {viewport:{width:1400, height:900}};
const PHONE = {viewport:{width:412, height:860}, hasTouch:true, isMobile:true, deviceScaleFactor:1};

class Suite {
  constructor(name) { this.name = name; this.pass = 0; this.fail = 0; this.errors = []; this.browser = null; }
  async start() {
    // UTF-8 locale so Chromium keeps Thai names of downloaded files
    this.browser = await chromium.launch({env:{...process.env, LANG:'C.UTF-8', LC_ALL:'C.UTF-8'}});
    return this;
  }
  ok(name, cond, info) {
    if (cond) this.pass++; else this.fail++;
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && info !== undefined ? '  ← ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
    return !!cond;
  }
  // a fresh browser context (own localStorage) with the app loaded
  async open({phone = false, url = null, context = {}} = {}) {
    const ctx = await this.browser.newContext({...(phone ? PHONE : DESKTOP), acceptDownloads:true, ...context});
    const page = await ctx.newPage();
    page.on('pageerror', e => { this.errors.push(e.message); console.log('PAGE ERROR', e.message, (e.stack || '').split('\n').slice(1, 3).join(' | ')); });
    await page.goto(url || testPage());
    await page.waitForTimeout(500);
    return new App(page, ctx);
  }
  async done() {
    if (this.browser) await this.browser.close();
    if (this.errors.length) { this.fail++; console.log(`FAIL no page errors  ← ${this.errors.length}: ${this.errors[0]}`); }
    console.log(`RESULT ${this.name}: ${this.pass} passed, ${this.fail} failed`);
    process.exit(this.fail ? 1 : 0);
  }
}

class App {
  constructor(page, ctx) { this.page = page; this.ctx = ctx; }
  // evaluate JavaScript inside the app (all of its functions and state are in scope)
  x(code) { return this.page.evaluate(c => window.__e(c), code); }
  wait(ms) { return this.page.waitForTimeout(ms); }
  async waitFor(code, timeout = 10000, every = 200) {   // poll until the expression is truthy; returns its last value
    const t0 = Date.now(); let v;
    while (Date.now() - t0 < timeout) { v = await this.x(code); if (v) return v; await this.wait(every); }
    return v;
  }
  // new work: example system on a model; realistic analog readings off unless asked (instant, quicker tests)
  async fresh({model = '3030', example = 'basic', real = false} = {}) {
    await this.x(`try { localStorage.clear(); } catch (e) {}
      closeModal(); if (simOn) toggleRun(); setModel('${model}');
      ${example === 'fm200' ? 'buildFm200();' : example === 'full' ? 'build(true);' : 'build(false);'}
      SIMR_REAL = ${real}; selectPart(null); render();`);
    await this.wait(150);
  }
  // power the panel up and skip the 2.5 min detector initialization (Programming Manual Appendix F.1)
  async run() {
    await this.x(`if (!simOn) toggleRun();`);
    await this.wait(400);
    await this.x(`parts.forEach(q => q.initUntil = 0); render();`);
    await this.wait(400);
    return this.x('running');
  }
  async stop() { await this.x('if (simOn) toggleRun();'); await this.wait(150); }
  lcd() { return this.x(`$('lcd').textContent`); }
  hint() { return this.x(`$('hint').textContent`); }
  events(type) { return this.x(`PX.events.filter(e => ${type ? `e.type === ${JSON.stringify(type)}` : 'true'}).map(e => ({type:e.type, src:e.src, l3:e.l3, acked:!!e.acked}))`); }
  troubles() { return this.x(`PX.events.filter(e => e.type === 'TROUBLE').map(e => String(e.src).replace(/^T:/, ''))`); }
  // design-rule check (ERC) of the current wiring: every item with its section
  erc() { return this.x(`analyze().circ.flatMap(c => c.items.map(i => ({sec:c.title, lvl:i[0], t:String(i[1]).replace(/<[^>]+>/g, '')})))`); }
  async click(sel) { await this.page.click(sel); await this.wait(150); }
  async close() { await this.ctx.close(); }
}

module.exports = {Suite, App, APP, testPage, serve, tmpDir, suite:async name => new Suite(name).start()};
