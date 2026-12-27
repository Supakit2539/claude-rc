'use strict';
// FACP Wiring Lab for Windows: one window around the offline copy of the simulator (app/index.html = ../facp-offline.html).
// The page keeps the work in localStorage inside the program's data folder:
//   installed:     %APPDATA%\FACP Wiring Lab
//   portable exe:  "FACP Wiring Lab data" next to the exe (falls back to the folder above when that place is read-only)
const {app, BrowserWindow, Menu, dialog, shell, ipcMain, net, screen, session} = require('electron');
const path = require('path'), fs = require('fs');

const NAME = 'FACP Wiring Lab';
// new versions: GitHub releases of the repo whose tag starts with TAG (facp-desktop-v1.0.1, ...)
const UPDATE_URL = process.env.FACP_UPDATE_URL || 'https://api.github.com/repos/Supakit2539/claude-rc/releases?per_page=30';
const TAG = 'facp-desktop-v';
const UPDATE_DELAY = +process.env.FACP_UPDATE_DELAY || 8000;

const PORTABLE = process.env.PORTABLE_EXECUTABLE_DIR || '';
if (process.env.FACP_USER_DATA) app.setPath('userData', process.env.FACP_USER_DATA);
else if (PORTABLE) {
  const d = path.join(PORTABLE, `${NAME} data`);
  try { fs.mkdirSync(d, {recursive:true}); fs.accessSync(d, fs.constants.W_OK); app.setPath('userData', d); } catch (e) { /* read-only place */ }
}
// the 3D room still works on PCs without a usable graphics driver (software WebGL)
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

// small settings of the program itself (window size, last save folder, update check)
const STATE = () => path.join(app.getPath('userData'), 'program.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE(), 'utf8')) || {}; } catch (e) { return {}; } };
const writeState = patch => { try { fs.writeFileSync(STATE(), JSON.stringify({...readState(), ...patch})); } catch (e) {} };

let win = null;

function createWindow() {
  const st = readState(), b = st.bounds, wa = screen.getPrimaryDisplay().workArea;
  const onScreen = b && screen.getAllDisplays().some(d => { const a = d.workArea; return b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 20 && b.y < a.y + a.height - 80; });
  win = new BrowserWindow({
    title: `${NAME} ${app.getVersion()}`,
    ...(onScreen ? {x:b.x, y:b.y, width:b.width, height:b.height} : {width:Math.min(1400, wa.width), height:Math.min(900, wa.height)}),
    minWidth: 360, minHeight: 480, backgroundColor: '#26364a', show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      additionalArguments: [`--facp-version=${app.getVersion()}`, ...(PORTABLE ? ['--facp-portable'] : [])],
    },
  });
  if (onScreen ? st.maximized : wa.width < 1500) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', e => e.preventDefault());
  const wc = win.webContents;
  wc.on('did-finish-load', () => { if (st.zoom) wc.setZoomLevel(st.zoom); });

  // keys a browser gives that the program has no menu for: F11 full screen, Ctrl +/-/0 text size, Ctrl+Shift+I for troubleshooting
  // (F5, Ctrl+S/O/Z/Y belong to the page)
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const ctrl = (i.control || i.meta) && !i.alt, k = i.key;
    const zoom = z => { wc.setZoomLevel(z); writeState({zoom:z}); };
    if (k === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (ctrl && (k === '=' || k === '+')) zoom(Math.min(wc.getZoomLevel() + 0.5, 4));
    else if (ctrl && (k === '-' || k === '_')) zoom(Math.max(wc.getZoomLevel() - 0.5, -3));
    else if (ctrl && k === '0') zoom(0);
    else if (ctrl && i.shift && k.toLowerCase() === 'i') wc.toggleDevTools();
    else return;
    e.preventDefault();
  });

  // links to the web version etc. open in the normal browser; the window itself never leaves the program
  const external = url => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };
  wc.setWindowOpenHandler(({url}) => { external(url); return {action:'deny'}; });
  wc.on('will-navigate', (e, url) => { if (url !== wc.getURL()) { e.preventDefault(); external(url); } });

  // right-click in a text box: cut / copy / paste in Thai (the page's own right-click actions stay as they are)
  wc.on('context-menu', (e, p) => {
    if (!p.isEditable && !p.selectionText) return;
    const f = p.editFlags;
    const items = p.isEditable
      ? [{label:'ตัด', role:'cut', enabled:f.canCut}, {label:'คัดลอก', role:'copy', enabled:f.canCopy}, {label:'วาง', role:'paste', enabled:f.canPaste},
         {type:'separator'}, {label:'เลือกทั้งหมด', role:'selectAll'}]
      : [{label:'คัดลอก', role:'copy'}];
    Menu.buildFromTemplate(items).popup({window:win});
  });

  // the page asks before leaving when the open project has unsaved changes: ask in Thai instead of refusing to close
  wc.on('will-prevent-unload', e => {
    const r = dialog.showMessageBoxSync(win, {type:'warning', title:NAME, message:'งานที่เปิดอยู่ยังไม่ได้บันทึก',
      detail:'ปิดตอนนี้ได้ เปิดโปรแกรมครั้งหน้างานล่าสุดจะยังอยู่ แต่ยังไม่ได้บันทึกลงงานที่ตั้งชื่อไว้ (กด Ctrl+S เพื่อบันทึก)',
      buttons:['ปิดโปรแกรม', 'กลับไปบันทึกงาน'], defaultId:1, cancelId:1, noLink:true});
    if (r === 0) e.preventDefault();
  });

  win.on('close', () => {
    if (win.isFullScreen()) return;
    writeState({bounds:win.isMaximized() ? win.getNormalBounds() : win.getBounds(), maximized:win.isMaximized()});
  });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}

// files the page saves (exported work, ...) go where the person picks, starting in the folder used last time
function saveOptions(name) {
  const st = readState(), dir = st.saveDir && fs.existsSync(st.saveDir) ? st.saveDir : app.getPath('documents');
  const filters = /\.json$/i.test(name) ? [{name:'ไฟล์งาน FACP (*.fsim.json)', extensions:['json']}]
    : /\.html?$/i.test(name) ? [{name:'หน้าเว็บ (*.html)', extensions:['html']}] : [];
  return {title:'บันทึกไฟล์', defaultPath:path.join(dir, name), filters, properties:['showOverwriteConfirmation']};
}
// the page's own save (preload: facpDesktop.saveFile): text written as UTF-8, the page is told the full path
async function saveText(e, name, data) {
  if (typeof name !== 'string' || typeof data !== 'string') return {ok:false};
  name = path.basename(name).replace(/[\\/:*?"<>|]/g, '_') || 'ไฟล์';
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender) || win, saveOptions(name));
  if (!r || r.canceled || !r.filePath) return {ok:false};
  try { fs.writeFileSync(r.filePath, data, 'utf8'); } catch (err) { return {ok:false, error:String(err && err.message || err)}; }
  writeState({saveDir:path.dirname(r.filePath)});
  return {ok:true, path:r.filePath};
}
// anything else the page downloads (a link with a download name): same dialog, the page is told where it went
function onDownload(e, item, wc) {
  const owner = BrowserWindow.fromWebContents(wc) || win;
  const file = dialog.showSaveDialogSync(owner, saveOptions(item.getFilename()));
  if (!file) { item.cancel(); wc.send('facp:download', {ok:false}); return; }
  item.setSavePath(file);
  writeState({saveDir:path.dirname(file)});
  item.once('done', (ev, state) => { if (!wc.isDestroyed()) wc.send('facp:download', {ok:state === 'completed', path:file}); });
}

// a newer version on GitHub: say so once (at most once a day), the download opens in the browser
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkUpdate(manual) {
  const st = readState();
  if (!manual && st.lastCheck && Date.now() - st.lastCheck < 864e5) return {status:'skipped'};
  let rel = null;
  try {
    const r = await net.fetch(UPDATE_URL, {headers:{Accept:'application/vnd.github+json'}, signal:AbortSignal.timeout(15000)});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const list = await r.json();
    rel = list.filter(x => x && !x.draft && !x.prerelease && String(x.tag_name).startsWith(TAG) && /^\d+\.\d+\.\d+$/.test(String(x.tag_name).slice(TAG.length)))
      .map(x => ({v:x.tag_name.slice(TAG.length), url:x.html_url})).sort((a, b) => newer(a.v, b.v) ? -1 : newer(b.v, a.v) ? 1 : 0)[0] || null;
  } catch (e) { return {status:'error'}; }   // offline: try again next time the program starts
  writeState({lastCheck:Date.now()});
  if (!rel || !newer(rel.v, app.getVersion())) return {status:'latest'};
  if (!manual && st.skip === rel.v) return {status:'new', version:rel.v};
  if (!win) return {status:'new', version:rel.v};
  const {response} = await dialog.showMessageBox(win, {type:'info', title:NAME, message:`มีโปรแกรมเวอร์ชันใหม่ ${rel.v}`,
    detail:`เวอร์ชันที่ใช้อยู่ ${app.getVersion()} · กด "ดาวน์โหลด" เพื่อเปิดหน้าดาวน์โหลด แล้วติดตั้งทับได้เลย งานที่บันทึกไว้ยังอยู่ครบ`,
    buttons:['ดาวน์โหลด', 'ภายหลัง', 'ไม่ต้องเตือนเวอร์ชันนี้'], defaultId:0, cancelId:1, noLink:true});
  if (response === 0 && /^https:\/\/github\.com\//.test(rel.url)) shell.openExternal(rel.url);
  else if (response === 2) writeState({skip:rel.v});
  return {status:'new', version:rel.v};
}

if (!app.requestSingleInstanceLock()) app.quit();   // already open: the open window comes to the front instead
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // no spell checking and no dictionary downloads: the page needs none
    try { session.defaultSession.setSpellCheckerEnabled(false); session.defaultSession.setSpellCheckerLanguages([]); } catch (e) {}
    session.defaultSession.on('will-download', onDownload);
    ipcMain.handle('facp:update', () => checkUpdate(true));
    ipcMain.handle('facp:save', saveText);
    createWindow();
    setTimeout(() => { checkUpdate(false).catch(() => {}); }, UPDATE_DELAY);
  });
  app.on('window-all-closed', () => app.quit());
}
