// 3D room view: opens offline (three.js from the app folder), shows every device, follows the simulation
// (horns, AHU fan, FM-200 cylinder, panel display), closes with Esc
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('view3d');
  for (const phone of [false, true]) {
    const A = await T.open({phone}), L = phone ? 'phone' : 'computer';
    await A.fresh(); await A.run();
    await A.x('open3D()');
    const open = await A.waitFor('V3 && V3.open', 15000);
    const info = await A.x(`({items:V3 && V3.items.length, devs:parts.filter(q => q.t !== 'facp' && !/^eol/.test(q.t)).length, msg:$('v3msg').textContent, canvas:!!$('v3c') && $('v3c').width > 0})`);
    T.ok(`${L}: 3D view opens (three.js loaded from the app folder, WebGL canvas)`, open && info.canvas && !info.msg, info);
    T.ok(`${L}: devices placed in the room`, info.items >= Math.min(8, info.devs), info);
    await A.x(`triggerDevice(parts.find(q => q.t === 'pull').id)`);
    const ok = await A.waitFor(`/fire/.test($('v3lcd').className) && V3.items.some(g => g.userData.rings && g.userData.rings.some(r => r.visible))`, 5000);
    T.ok(`${L}: alarm → panel display in the 3D footer turns red, horns show sound rings`, ok, await A.x(`({cls:$('v3lcd').className, lcd:$('v3lcd').textContent})`));
    const fan = await A.waitFor(`(() => { const g = V3.items.find(g => g.userData.kind === 'ahu'); return g && g.userData.st === false; })()`, 5000);
    T.ok(`${L}: AHU fan shown stopped by the relay`, fan);
    await A.page.keyboard.press('Escape'); await A.wait(300);
    T.ok(`${L}: Esc closes the 3D view`, !(await A.x('V3.open')) && await A.x(`$('v3d').hidden`));
    await A.close();
  }
  const A = await T.open();
  await A.fresh({example:'fm200'}); await A.run();
  await A.x('open3D()'); await A.waitFor('V3 && V3.open', 15000);
  const cyl = () => A.x(`(V3.items.find(g => g.userData.kind === 'cyl') || {userData:{}}).userData.st`);
  T.ok('FM-200 cylinder shown CHARGED', await A.waitFor(`(V3.items.find(g => g.userData.kind === 'cyl') || {userData:{}}).userData.st === 'CHARGED'`, 3000));
  await A.x(`triggerDevice(parts.find(q => q.t === 'mrel').id)`);
  T.ok('manual release → cylinder shown discharging, then DISCHARGED', !!(await A.waitFor(`['DISCHARGING', 'DISCHARGED'].includes((V3.items.find(g => g.userData.kind === 'cyl') || {userData:{}}).userData.st)`, 6000)), await cyl());
  await A.x('close3D()');
  await T.done();
})();
