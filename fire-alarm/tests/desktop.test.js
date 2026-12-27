// The Windows program (fire-alarm/desktop, Electron), run here with the same main.js, preload.js and page on Linux:
// window and title, no English menu, the simulator and 3D work, work survives closing, saving and opening files,
// the unsaved-work question, links open in the browser, one window only, where the portable exe keeps work, the update notice.
// When a Windows build exists (fire-alarm/desktop/dist), also checks what went into it.
// Needs `npm install` in fire-alarm/desktop; starts Xvfb when there is no display.
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), {spawn, spawnSync} = require('child_process');
const {Suite, tmpDir} = require('./lib/harness');
const {_electron} = require('playwright');
const DESK = path.resolve(__dirname, '..', 'desktop'), OFFLINE = path.resolve(__dirname, '..', 'facp-offline.html');
let ELECTRON = null;
try { ELECTRON = require(path.join(DESK, 'node_modules', 'electron')); } catch (e) { ELECTRON = null; }
if (!ELECTRON || !fs.existsSync(ELECTRON)) { console.log('SKIP Electron not installed (cd fire-alarm/desktop && npm install)'); process.exit(0); }
const VERSION = require(path.join(DESK, 'package.json')).version;

// a display for the windows
let xvfb = null, DISPLAY = process.env.DISPLAY;
async function display() {
  if (DISPLAY) return;
  for (let n = 90 + process.pid % 50; n < 200; n++) {
    if (fs.existsSync(`/tmp/.X11-unix/X${n}`) || fs.existsSync(`/tmp/.X${n}-lock`)) continue;
    xvfb = spawn('Xvfb', [`:${n}`, '-screen', '0', '1600x1000x24', '-nolisten', 'tcp', '-noreset'], {stdio:'ignore'});
    for (let i = 0; i < 50 && !fs.existsSync(`/tmp/.X11-unix/X${n}`); i++) await new Promise(r => setTimeout(r, 100));
    DISPLAY = `:${n}`; return;
  }
}
process.on('exit', () => { if (xvfb) xvfb.kill(); });

// a stand-in for the download page's facp-wiring-lab.json (downloads/ on GitHub Pages)
const REL = {body:'{}', code:200};
const server = http.createServer((req, res) => { res.writeHead(REL.code, {'Content-Type':'application/json'}); res.end(REL.body); });
const latest = v => JSON.stringify({version:v, file:`FACP-Wiring-Lab-Portable-${v}.exe`, url:'https://example.com/not-used.exe'});
const PAGE = 'https://supakit2539.github.io/claude-rc/downloads/';

const T = new Suite('desktop');
let UD = null;
async function launch(env = {}) {
  const base = {...process.env, DISPLAY, FACP_USER_DATA:UD, FACP_UPDATE_URL:`http://127.0.0.1:${server.address().port}/facp-wiring-lab.json`, FACP_UPDATE_DELAY:'600000'};
  delete base.PORTABLE_EXECUTABLE_DIR;
  const all = {...base, ...env}; Object.keys(all).forEach(k => { if (all[k] == null) delete all[k]; });
  const app = await _electron.launch({executablePath:ELECTRON, args:['--no-sandbox', DESK], env:all});
  const w = await app.firstWindow();
  w.on('pageerror', e => { T.errors.push(e.message); console.log('PAGE ERROR', e.message); });
  // the program answers the page's "leave?" question itself (will-prevent-unload); the test's copy of it is a no-op
  w.on('dialog', d => d.dismiss().catch(() => {}));
  await w.waitForLoadState('domcontentloaded'); await w.waitForTimeout(900);
  // record what the program would show or open instead of real dialogs and a browser
  await app.evaluate(({dialog, shell}) => {
    global.__rec = {opened:[], boxes:[], saveAs:null, leave:1, answer:1};
    shell.openExternal = async url => { global.__rec.opened.push(url); };
    dialog.showSaveDialog = async (w, o) => { global.__rec.saveOpts = o; return global.__rec.saveAs ? {canceled:false, filePath:global.__rec.saveAs} : {canceled:true, filePath:''}; };
    dialog.showSaveDialogSync = (w, o) => { global.__rec.saveOptsSync = o; return global.__rec.saveAs || undefined; };
    dialog.showMessageBoxSync = (w, o) => { global.__rec.boxes.push(o.message); return global.__rec.leave; };
    dialog.showMessageBox = async (w, o) => { global.__rec.boxes.push(o.message); return {response:global.__rec.answer}; };
  });
  const rec = () => app.evaluate(() => global.__rec);
  const set = patch => app.evaluate((x, p) => Object.assign(global.__rec, p), patch);
  const page = c => w.evaluate(c);
  const hint = () => w.evaluate(() => document.getElementById('hint').textContent);
  const until = async (fn, ms = 5000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (v) return v; await w.waitForTimeout(150); } return v; };
  return {app, w, rec, set, page, hint, until};
}
const winCount = app => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length);

(async () => {
  await display();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  require(path.join(DESK, 'build.js')).prepare();
  UD = tmpDir('facp-desk-');

  // first start
  let D = await launch();
  const info = await D.app.evaluate(({app, BrowserWindow, Menu}) => ({title:BrowserWindow.getAllWindows()[0].getTitle(), menu:Menu.getApplicationMenu(), ud:app.getPath('userData'), ver:app.getVersion()}));
  T.ok(`window "FACP Wiring Lab ${VERSION}", no English menu bar, work kept in the program's own folder`, info.title === `FACP Wiring Lab ${VERSION}` && info.menu === null && info.ud === UD && info.ver === VERSION, info);
  const desk = await D.page(() => window.facpDesktop && {v:facpDesktop.version, p:facpDesktop.portable, node:typeof require});
  T.ok('page knows the program version, gets nothing else from the computer (no Node.js)', desk && desk.v === VERSION && desk.p === false && desk.node === 'undefined', desk);
  T.ok('Thai font loaded from inside the program', await D.page(() => document.fonts.check('16px "IBM Plex Sans Thai"')));

  // the simulator works
  await D.page(() => document.getElementById('runBtn').click());
  T.ok('▶ starts the simulation: panel shows SYSTEM NORMAL', await D.until(async () => /SYSTEM NORMAL/.test(await D.page(() => document.getElementById('lcd').textContent))));
  await D.page(() => document.querySelector('.hot[data-trig="pull1"]').dispatchEvent(new MouseEvent('click', {bubbles:true})));
  T.ok('pulling the manual station → ALARM on the panel', await D.until(async () => /ALARM/.test(await D.page(() => document.getElementById('lcd').textContent))));
  await D.page(() => document.getElementById('v3Btn').click());
  const v3 = await D.until(() => D.page(() => { const o = document.getElementById('v3d'), c = o && o.querySelector('canvas'); return o && !o.hidden && c && c.width > 100 && !/ไม่ได้/.test(document.getElementById('v3msg').textContent) ? {w:c.width, h:c.height} : null; }), 10000);
  T.ok('3D room opens (three.js inside the program, software WebGL when there is no graphics driver)', !!v3, v3);
  await D.w.keyboard.press('Escape'); await D.w.waitForTimeout(300);
  await D.page(() => document.getElementById('runBtn').click()); await D.w.waitForTimeout(300);

  // text size keys (no menu, so the program handles them); typed as real key presses into the window
  const key = (k, mods) => D.app.evaluate(({BrowserWindow}, [k, mods]) => { const wc = BrowserWindow.getAllWindows()[0].webContents; wc.sendInputEvent({type:'keyDown', keyCode:k, modifiers:mods}); wc.sendInputEvent({type:'keyUp', keyCode:k, modifiers:mods}); }, [k, mods]);
  const zoomNow = () => D.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.getZoomLevel());
  await key('=', ['control']); await D.w.waitForTimeout(300);
  const z1 = await zoomNow();
  await key('0', ['control']); await D.w.waitForTimeout(300);
  const z0 = await zoomNow();
  T.ok('Ctrl + enlarges, Ctrl 0 back to normal size', z1 > 0 && z0 === 0, {z1, z0});

  // save a project, then change it
  await D.w.keyboard.press('Control+KeyS'); await D.w.waitForTimeout(300);
  await D.w.fill('#pjName', 'งานทดสอบ โปรแกรม'); await D.page(() => document.getElementById('mFoot').lastChild.click()); await D.w.waitForTimeout(300);
  T.ok('Ctrl+S saves the work as a named project', /งานทดสอบ โปรแกรม$/.test(await D.page(() => document.getElementById('fileName').textContent)));
  await D.page(() => document.querySelector('#board .part[data-p="smoke1"]').dispatchEvent(new MouseEvent('click', {bubbles:true})));
  await D.w.keyboard.press('ArrowRight'); await D.w.keyboard.press('ArrowRight'); await D.w.waitForTimeout(300);
  T.ok('moving a device marks the project unsaved (•)', / •$/.test(await D.page(() => document.getElementById('fileName').textContent)));

  // export: the save dialog decides where the file goes, the page says where it went
  const out = path.join(UD, 'ส่งออก', 'งานทดสอบ.fsim.json'); fs.mkdirSync(path.dirname(out), {recursive:true});
  await D.set({saveAs:out});
  await D.page(() => document.querySelector('[data-do="pExport"]').click());
  const said = await D.until(async () => (await D.hint()).includes(`ส่งออกไฟล์ ${out} แล้ว`));
  let doc = null; try { doc = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {}
  const so = (await D.rec()).saveOpts || {};
  T.ok('export → save dialog named after the project, work-file type, starts in Documents', /งานทดสอบ โปรแกรม\.fsim\.json$/.test(so.defaultPath || '') && so.filters && so.filters[0].extensions[0] === 'json' && so.title === 'บันทึกไฟล์', so);
  T.ok('the work file is written (Thai name and folder) and the page says where', said && doc && Array.isArray(doc.parts) && doc.parts.length > 5, await D.hint());
  await D.set({saveAs:null});
  await D.page(() => document.querySelector('[data-do="pExport"]').click());
  T.ok('cancelling the save dialog → "ยกเลิกการบันทึกไฟล์", nothing written', await D.until(async () => /ยกเลิกการบันทึกไฟล์/.test(await D.hint())));
  const st1 = JSON.parse(fs.readFileSync(path.join(UD, 'program.json'), 'utf8'));
  T.ok('the save folder is remembered for next time', st1.saveDir === path.dirname(out), st1);
  // any other download (a link with a download name) goes through the same dialog
  const out2 = path.join(UD, 'ส่งออก', 'อื่นๆ.txt'); await D.set({saveAs:out2});
  await D.page(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['ทดสอบ'], {type:'text/plain'})); a.download = 'x.txt'; document.body.append(a); a.click(); a.remove(); });
  T.ok('other downloads: save dialog, file written, page says where', await D.until(async () => (await D.hint()).includes(`บันทึกไฟล์ไว้ที่ ${out2} แล้ว`)) && fs.readFileSync(out2, 'utf8') === 'ทดสอบ', await D.hint());

  // about the program: version, links open in the browser
  await D.page(() => document.getElementById('appBtn').click()); await D.w.waitForTimeout(200);
  const about = await D.page(() => ({t:document.getElementById('mTitle').textContent, b:document.getElementById('mBody').textContent, menu:document.querySelector('[data-do="appInst"]').textContent}));
  T.ok('top-bar button → "เกี่ยวกับโปรแกรม" with the version and the download page; the file menu item renamed', about.t === 'เกี่ยวกับโปรแกรม' && about.b.includes(`เวอร์ชัน ${VERSION}`) && about.b.includes(PAGE) && /เกี่ยวกับโปรแกรม/.test(about.menu), about);
  await D.page(() => document.querySelector('#mBody a').click()); await D.w.waitForTimeout(300);
  const r1 = await D.rec();
  T.ok('link to the web version opens in the normal browser, no second window', r1.opened.includes('https://supakit2539.github.io/claude-rc/fire-alarm/') && await winCount(D.app) === 1, r1.opened);

  // update check from the about dialog
  REL.body = latest('9.9.9');
  await D.set({answer:0});
  await D.page(() => document.querySelector('#mFoot .btn.pri').click());
  T.ok('"ตรวจหาเวอร์ชันใหม่" → the newer version on the download page is offered', await D.until(async () => (await D.rec()).boxes.some(b => b === 'มีโปรแกรมเวอร์ชันใหม่ 9.9.9')), (await D.rec()).boxes);
  T.ok('"ดาวน์โหลด" opens the download page itself in the browser (never a link from the file)', (await D.rec()).opened.includes(PAGE) && !(await D.rec()).opened.some(u => /example\.com/.test(u)), (await D.rec()).opened);
  const boxes1 = (await D.rec()).boxes.length;
  REL.body = latest(VERSION);
  await D.page(() => { document.getElementById('appBtn').click(); document.querySelector('#mFoot .btn.pri').click(); });
  T.ok('same version → "ใช้เวอร์ชันล่าสุดอยู่แล้ว"', await D.until(async () => (await D.hint()).includes(`ใช้เวอร์ชันล่าสุดอยู่แล้ว (${VERSION})`)), await D.hint());
  REL.code = 503;
  await D.page(() => { document.getElementById('appBtn').click(); document.querySelector('#mFoot .btn.pri').click(); });
  T.ok('download page not reachable → says it could not check', await D.until(async () => /ตรวจหาเวอร์ชันใหม่ไม่ได้/.test(await D.hint())), await D.hint());
  REL.code = 200; REL.body = latest('99.0.0-beta');
  await D.page(() => { document.getElementById('appBtn').click(); document.querySelector('#mFoot .btn.pri').click(); });
  T.ok('a test version (99.0.0-beta) is not offered', await D.until(async () => (await D.hint()).includes(`ใช้เวอร์ชันล่าสุดอยู่แล้ว (${VERSION})`)) && (await D.rec()).boxes.length === boxes1, await D.hint());

  // only one program window: starting it again brings the open one forward
  const env2 = {...process.env, DISPLAY, FACP_USER_DATA:UD}; delete env2.PORTABLE_EXECUTABLE_DIR;
  const second = spawnSync(ELECTRON, ['--no-sandbox', DESK], {env:env2, timeout:30000});
  T.ok('opening the program again does not start a second copy', second.status === 0 && await winCount(D.app) === 1, {status:second.status, signal:second.signal});

  // closing with unsaved changes: asked in Thai; "กลับไปบันทึกงาน" keeps the window
  await D.set({leave:1});
  await D.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].close()); await D.w.waitForTimeout(800);
  const r2 = await D.rec();
  T.ok('closing with unsaved changes → asked "งานที่เปิดอยู่ยังไม่ได้บันทึก"; "กลับไปบันทึกงาน" keeps it open', r2.boxes.includes('งานที่เปิดอยู่ยังไม่ได้บันทึก') && await winCount(D.app) === 1, r2.boxes);
  const marker = await D.page(() => { localStorage.setItem('facp-desk-marker', 'kept'); return document.getElementById('fileName').textContent; });
  await D.set({leave:0});
  const closed = D.app.waitForEvent('close', {timeout:10000}).then(() => true).catch(() => false);
  await D.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].close());
  T.ok('"ปิดโปรแกรม" closes it', await closed);

  // next start: work, projects and window size are back; the daily update check runs once
  REL.body = latest('9.9.9');
  fs.writeFileSync(path.join(UD, 'program.json'), JSON.stringify({...JSON.parse(fs.readFileSync(path.join(UD, 'program.json'), 'utf8')), lastCheck:0}));
  D = await launch({FACP_UPDATE_DELAY:'2500'});
  const back = await D.page(() => ({m:localStorage.getItem('facp-desk-marker'), f:document.getElementById('fileName').textContent, n:Object.keys(JSON.parse(localStorage.getItem('facp-projects') || '{}')).length}));
  T.ok('after reopening: the work, the saved project and its unsaved mark are all back', back.m === 'kept' && back.f === marker && back.n === 1, {back, marker});
  const st2 = JSON.parse(fs.readFileSync(path.join(UD, 'program.json'), 'utf8'));
  const b2 = await D.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getBounds());
  T.ok('window opens at its last size', st2.bounds && Math.abs(b2.width - st2.bounds.width) < 4 && Math.abs(b2.height - st2.bounds.height) < 4, {b2, saved:st2.bounds});
  await D.set({answer:2});
  T.ok('startup update check finds 9.9.9 and offers it', await D.until(async () => (await D.rec()).boxes.includes('มีโปรแกรมเวอร์ชันใหม่ 9.9.9'), 8000), (await D.rec()).boxes);
  await D.w.waitForTimeout(300);
  const st3 = JSON.parse(fs.readFileSync(path.join(UD, 'program.json'), 'utf8'));
  T.ok('"ไม่ต้องเตือนเวอร์ชันนี้" is remembered; the check waits a day before running again', st3.skip === '9.9.9' && Date.now() - st3.lastCheck < 60000, st3);
  // open a file from the computer: the file the native open dialog would hand over (Playwright cannot fill a file
  // input of a sandboxed Electron window, so the test passes it to the input the same way a drop would)
  const impText = JSON.stringify({...doc, name:'งานนำเข้า'});
  await D.w.evaluate(t => { const dt = new DataTransfer(); dt.items.add(new File([t], 'นำเข้า.fsim.json', {type:'application/json'}));
    const fi = document.getElementById('fileIn'); fi.files = dt.files; fi.dispatchEvent(new Event('change')); }, impText);
  T.ok('opening a work file from the computer works', await D.until(async () => /เปิดไฟล์ นำเข้า\.fsim\.json แล้ว/.test(await D.hint())), await D.hint());

  await D.app.close();
  D = await launch({FACP_UPDATE_DELAY:'500'});
  await D.w.waitForTimeout(1800);
  T.ok('next start the same day: no update question', (await D.rec()).boxes.length === 0, (await D.rec()).boxes);
  await D.app.close();

  // the portable exe keeps its work where the installed program does (the user's app data folder, XDG_CONFIG_HOME on
  // Linux), so a newer exe downloaded to any folder finds the same work; nothing is written next to the exe
  const pdir = tmpDir('facp-portable-'), xdg = tmpDir('facp-appdata-');
  D = await launch({FACP_USER_DATA:null, PORTABLE_EXECUTABLE_DIR:pdir, XDG_CONFIG_HOME:xdg});
  const pud = await D.app.evaluate(({app}) => app.getPath('userData'));
  await D.page(() => document.getElementById('appBtn').click()); await D.w.waitForTimeout(200);
  const pab = await D.page(() => document.getElementById('mBody').textContent);
  T.ok('portable exe: work kept in the app data folder like the installed program, nothing next to the exe', pud === path.join(xdg, 'FACP Wiring Lab') && fs.existsSync(pud) && !fs.readdirSync(pdir).length && /ใช้ไฟล์โปรแกรมเวอร์ชันใหม่แทนไฟล์เดิมได้/.test(pab), {pud, nextToExe:fs.readdirSync(pdir)});
  await D.app.close();

  // the Windows build, when there is one: the same files went in
  const unp = path.join(DESK, 'dist', 'win-unpacked');
  if (fs.existsSync(path.join(unp, 'resources', 'app.asar'))) {
    const asar = require(path.join(DESK, 'node_modules', '@electron', 'asar'));
    const A = path.join(unp, 'resources', 'app.asar'), inA = f => { try { return asar.extractFile(A, f).toString('utf8'); } catch (e) { return null; } };
    if (inA('app/index.html') !== fs.readFileSync(OFFLINE, 'utf8')) console.log('NOTE desktop: dist/ was built from an older facp-offline.html: run `node build.js` in fire-alarm/desktop before publishing');
    else {
      T.ok('Windows build: the page, main.js and preload.js inside are the current ones', inA('main.js') === fs.readFileSync(path.join(DESK, 'main.js'), 'utf8') && inA('preload.js') === fs.readFileSync(path.join(DESK, 'preload.js'), 'utf8'));
      const exe = path.join(unp, 'FACP Wiring Lab.exe'), head = fs.existsSync(exe) ? fs.readFileSync(exe).subarray(0, 2).toString() : '';
      const loc = fs.readdirSync(path.join(unp, 'locales')).sort();
      T.ok('Windows build: "FACP Wiring Lab.exe" with only the Thai and English language files', head === 'MZ' && loc.join() === 'en-US.pak,th.pak', loc);
      for (const kind of ['Setup', 'Portable']) {
        const f = path.join(DESK, 'dist', `FACP-Wiring-Lab-${kind}-${VERSION}.exe`), ok = fs.existsSync(f) && fs.statSync(f).size > 40e6 && fs.readFileSync(f).subarray(0, 2).toString() === 'MZ';
        T.ok(`Windows build: FACP-Wiring-Lab-${kind}-${VERSION}.exe made (${ok ? (fs.statSync(f).size / 1048576).toFixed(0) + ' MB' : 'missing'})`, ok);
      }
      // what the installer unpacks = the program folder, file for file (needs 7-Zip: on the PATH or electron-builder's copy)
      const home = require('os').homedir(), ebc = path.join(home, '.cache', 'electron-builder');
      const sz = [process.env.SEVENZIP, ...['7zz', '7z'].filter(c => !spawnSync(c, ['i'], {stdio:'ignore'}).error),
        ...(fs.existsSync(ebc) ? fs.readdirSync(ebc).filter(d => /^7zip/.test(d)).flatMap(d => fs.readdirSync(path.join(ebc, d)).map(x => path.join(ebc, d, x, 'bin', '7zz'))) : [])].find(c => c && (!c.includes('/') || fs.existsSync(c)));
      if (!sz) console.log('NOTE desktop: no 7-Zip found, the installer contents were not compared');
      else {
        const X = tmpDir('facp-setupx-'), setup = path.join(DESK, 'dist', `FACP-Wiring-Lab-Setup-${VERSION}.exe`);
        spawnSync(sz, ['x', '-y', `-o${X}`, setup], {stdio:'ignore'});
        const crypto = require('crypto'), list = (dir, skip) => { const out = {}; const walk = d => fs.readdirSync(d, {withFileTypes:true}).forEach(e => { const p = path.join(d, e.name), r = path.relative(dir, p); if (skip(r)) return; if (e.isDirectory()) walk(p); else out[r] = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'); }); walk(dir); return out; };
        const a = list(unp, () => false), b = list(X, r => r.startsWith('$PLUGINSDIR') || r.startsWith('Uninstall '));
        const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
        T.ok(`Windows build: the installer holds exactly the program folder (${Object.keys(a).length} files), plus its uninstaller`, Object.keys(a).length > 10 && !diff.length && fs.existsSync(path.join(X, 'Uninstall FACP Wiring Lab.exe')), diff.slice(0, 5));
      }
    }
  }
  server.close();
  await T.done();
})().catch(e => { console.log('FAIL desktop test crashed  ← ' + (e && e.stack || e)); process.exit(1); });
