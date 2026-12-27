// Phone layout: bottom navigation views, nothing wider than the screen, one menu button, device bar,
// panel keys big enough to tap, dialogs fit the screen
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('phone');
  const A = await T.open({phone:true});
  await A.fresh();
  const nav = await A.x(`[...document.querySelectorAll('#mnav button')].map(b => b.dataset.mv)`);
  T.ok('phone layout on, bottom navigation with 5 views', await A.x(`document.body.classList.contains('mob')`) && nav.join() === 'board,lib,props,panel,erc', nav);
  const box = sel => A.x(`(() => { const e = document.querySelector('${sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return {w:Math.round(r.width), h:Math.round(r.height)}; })()`);
  const main = {board:'.board-wrap', lib:'.dock.left', props:'.dock.right', panel:'.pnl', erc:'.msgs'};
  for (const v of nav) {
    await A.page.click(`#mnav button[data-mv="${v}"]`); await A.wait(250);
    const b = await box(main[v]), sw = await A.x('document.scrollingElement.scrollWidth'), iw = await A.x('innerWidth');
    T.ok(`view ${v}: its area fills the screen, nothing wider than the screen`, b && b.w >= iw - 24 && b.h > 300 && sw <= iw && await A.x('document.body.dataset.mv') === v, {b, sw, iw});
  }
  const top = await A.x(`[...document.querySelectorAll('header button, .topbar button, #top button')].filter(b => b.offsetParent).map(b => b.id)`);
  T.ok('top bar: all commands behind one menu button', top.includes('mmenu') && top.length <= 3, top);
  await A.page.click('#mnav button[data-mv="board"]'); await A.wait(200);
  T.ok('board view: zoom buttons and add-device button shown', (await box('#mzoom')).w > 100 && (await box('#mfab')).w > 40);
  const z0 = await A.x('zoom'); await A.page.click('#mzoom button[aria-label="ซูมเข้า"]'); await A.wait(200);
  T.ok('zoom-in button zooms in', await A.x('zoom') > z0, {z0, z:await A.x('zoom')});
  await A.page.click('#mzoom button[aria-label="พอดีจอ"]'); await A.wait(200);
  T.ok('fit button fits the board to the screen', await A.x('zoom') > 0 && await A.x('zoom') !== z0 + 1, await A.x('zoom'));
  await A.run();
  const pull = await A.x(`parts.find(q => q.t === 'pull').id`);
  await A.x(`selectPart('${pull}'); mobSel(byId('${pull}'))`); await A.wait(200);
  const bar = await A.x(`[...document.querySelectorAll('#mhint .mbtns button')].map(b => b.textContent)`);
  T.ok('tapping a device shows the device bar with its action', bar.length > 0 && bar.includes(await A.x(`actLabel(byId('${pull}'))`)), bar);
  await A.page.click('#mnav button[data-mv="panel"]'); await A.wait(250);
  // the NFS2-3030 front panel has 10 soft keys and a full keyboard: control keys big, the rest at least 20 px
  const keys = await A.x(`[...document.querySelectorAll('.pnl button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return {t:(b.getAttribute('aria-label') || b.textContent).trim(), m:Math.min(r.width, r.height)}; })`);
  const ctl = keys.filter(k => /ACK|SILENCE|RESET|DRILL/i.test(k.t));
  T.ok(`panel view: ACKNOWLEDGE / SILENCE / RESET / DRILL keys at least 32 px`, ctl.length >= 4 && ctl.every(k => k.m >= 32), ctl);
  T.ok(`panel view: all ${keys.length} keys at least 20 px`, keys.length >= 10 && keys.every(k => k.m >= 20), keys.filter(k => k.m < 20));
  await A.x('projList()'); await A.wait(200);
  const dlg = await box('#modal .dlg') || await box('#modal > div');
  T.ok('dialogs fit the phone screen', dlg && dlg.w <= 412, dlg);
  await A.x('closeModal()');
  await T.done();
})();
