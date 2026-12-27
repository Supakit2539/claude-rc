// Saving files: inside a claude.ai link (downloads capability: member saves, declines, non-members sent to the web version)
// and on the web version (plain browser download)
'use strict';
const fs = require('fs'), path = require('path');
const {suite, serve, APP} = require('./lib/harness');
(async () => {
  const T = await suite('downloads');
  const S = await serve();
  const A = await T.open({url:S.url('__test.html')});
  await A.x('closeModal(); setModel("3030"); build(false);');
  const offline = fs.readFileSync(path.join(APP, 'facp-offline.html'), 'utf8');
  // a stand-in for claude.ai's downloads capability: what() returns null (no access) or {save} that resolves / rejects with a code
  const claude = async (mode) => A.page.evaluate(mode => {
    window.__saved = []; window.__asked = 0;
    window.claude = {use:async n => { if (n !== 'downloads') return null; window.__asked++; if (mode === 'none') return null;
      return {save:async ({filename, data}) => { if (mode !== 'ok') { const e = new Error(mode); e.code = mode; throw e; } window.__saved.push({filename, len:data.length, head:String(data).slice(0, 80)}); }}; }};
  }, mode);
  const state = () => A.x(`({hint:$('hint').textContent, modal:!$('modal').hidden && $('mTitle').textContent, body:$('mBody').textContent, link:!!document.querySelector('#mBody a[href="' + WEB_URL + '"]'), off:DL_OFF, saved:window.__saved, asked:window.__asked})`);
  const reset = () => A.x('closeModal(); DL_OFF = false; $("hint").textContent = "";');
  await claude('ok');
  await A.x('exportFile()'); await A.wait(300); let s = await state();
  T.ok('claude.ai member: work file saved through the downloads capability', s.saved.length === 1 && s.saved[0].filename === 'งาน FACP.fsim.json' && /"format": ?"facp-wiring-lab"/.test(s.saved[0].head.replace(/\n/g, '')) && /ส่งออกไฟล์/.test(s.hint), s);
  await A.x('saveOffline()'); await A.wait(800); s = await state();
  T.ok('claude.ai member: offline file saved (the whole self-contained page)', s.saved.length === 2 && s.saved[1].filename === 'FACP-Wiring-Lab.html' && s.saved[1].len === offline.length && /ดาวน์โหลดไฟล์ออฟไลน์แล้ว/.test(s.hint), s.saved);
  for (const [code, want] of [['declined', /ยกเลิกการบันทึกไฟล์/], ['rate_limited', /รอสักครู่แล้วลองใหม่/]]) {
    await reset(); await claude(code);
    await A.x('exportFile()'); await A.wait(300); s = await state();
    T.ok(`claude.ai: ${code} → short note, no dialog, downloads still offered`, want.test(s.hint) && !s.modal && !s.off, s);
  }
  await reset(); await claude('host_unavailable');
  await A.x('exportFile()'); await A.wait(300); s = await state();
  T.ok('claude.ai: host_unavailable → dialog with the web-version link', s.modal === 'ดาวน์โหลดจากลิงก์นี้ไม่ได้' && /แอป Claude บนเครื่องนี้/.test(s.body) && s.link && s.off, s);
  await reset(); await claude('extension_not_enabled');
  await A.x('exportFile()'); await A.wait(300); s = await state();
  T.ok('claude.ai: file type not allowed → dialog names the type', s.modal === 'ดาวน์โหลดจากลิงก์นี้ไม่ได้' && /\.json/.test(s.body) && s.link, s);
  await reset(); await claude('none');
  await A.x('saveOffline()'); await A.wait(600); s = await state();
  T.ok('claude.ai non-member: dialog explains members only, links the web version', s.modal === 'ดาวน์โหลดจากลิงก์นี้ไม่ได้' && /สมาชิก/.test(s.body) && s.link && s.off, s);
  T.ok('claude.ai non-member: nothing saved', !s.saved.length, s.saved);
  // the claude.ai page has no install tags (like the published artifact): drop the manifest link for this check
  await A.x(`closeModal(); window.__man = document.querySelector('link[rel=manifest]'); window.__man.remove(); appDialog();`); await A.wait(200);
  const dlg = await A.x(`({btns:[...$('mFoot').querySelectorAll('button')].map(b => b.textContent), link:!!document.querySelector('#mBody a[href="' + WEB_URL + '"]')})`);
  T.ok('"use as an app" dialog: download button hidden once downloads are known to fail, web link shown', !dlg.btns.includes('ดาวน์โหลดไฟล์ออฟไลน์') && dlg.link, dlg);
  // the web version: no claude.ai, a normal browser download
  await A.page.evaluate(() => { delete window.claude; document.head.append(window.__man); }); await reset();
  const [dl] = await Promise.all([A.page.waitForEvent('download'), A.x('saveOffline()')]);
  const got = fs.readFileSync(await dl.path(), 'utf8');
  T.ok('web version: offline file downloads as FACP-Wiring-Lab.html, same as facp-offline.html', dl.suggestedFilename() === 'FACP-Wiring-Lab.html' && got === offline, {name:dl.suggestedFilename(), len:got.length});
  await A.x('closeModal(); appDialog();'); await A.wait(200);
  T.ok('web version: "use as an app" dialog offers the offline download', (await A.x(`[...$('mFoot').querySelectorAll('button')].map(b => b.textContent)`)).includes('ดาวน์โหลดไฟล์ออฟไลน์'));
  await A.close(); await S.close();
  await T.done();
})();
