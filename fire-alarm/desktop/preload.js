'use strict';
// What the page may use of the program: its version, whether it is the portable exe, an update check, saving a text
// file through the save dialog, and where a downloaded file went. Nothing else from the computer is exposed.
const {contextBridge, ipcRenderer} = require('electron');
const arg = k => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : ''; };
contextBridge.exposeInMainWorld('facpDesktop', {
  version: arg('facp-version'),
  portable: process.argv.includes('--facp-portable'),
  checkUpdate: () => ipcRenderer.invoke('facp:update'),
  saveFile: (name, text) => ipcRenderer.invoke('facp:save', String(name), String(text)),
  onDownload: fn => { ipcRenderer.on('facp:download', (e, d) => fn({ok:!!(d && d.ok), path:d && typeof d.path === 'string' ? d.path : ''})); },
});
