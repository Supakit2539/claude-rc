// The device list on the left: groups in order, every device type in exactly one group, a click or a drag adds the
// device, a closed group stays closed after reopening the app; computer and phone
'use strict';
const {suite} = require('./lib/harness');
const GROUPS = [
  ['det', 'หัวตรวจจับ', ['smoke', 'smoke:iso', 'heat', 'multi', 'duct', 'beam', 'refl', 'conv', 'convh']],
  ['call', 'แมนนวลและสวิตช์', ['apull', 'pull', 'flow', 'tamper']],
  ['mod', 'โมดูล SLC', ['mm', 'fzm', 'cm', 'rm', 'crel', 'iso']],
  ['nac', 'อุปกรณ์แจ้งเตือน', ['hs', 'strobe', 'bell', 'spk']],
  ['rel', 'ระบบดับเพลิง FM-200', ['fm200', 'mrd', 'mrel', 'abort']],
  ['ctl', 'ควบคุมระบบอาคาร', ['ahu', 'elev']],
  ['aux', 'แหล่งจ่ายไฟและอุปกรณ์เสริม', ['psu', 'bat', 'ann', 'eol47', 'eol39', 'eol22']],
];
(async () => {
  const T = await suite('palette');
  for (const phone of [false, true]) {
    const A = await T.open({phone}), L = phone ? 'phone' : 'computer';
    await A.fresh({model:'3030', example:'basic'});
    const list = await A.x(`[...document.querySelectorAll('#palette details')].map(d => ({g:d.dataset.g, n:d.querySelector('summary').textContent, open:d.open,
      items:[...d.querySelectorAll('.lib-item')].map(b => b.dataset.t + (b.dataset.base ? ':' + b.dataset.base : ''))}))`);
    T.ok(`${L}: the device list has the ${GROUPS.length} groups in order, each holding its devices in order`, JSON.stringify(list.map(x => [x.g, x.n, x.items])) === JSON.stringify(GROUPS), list.map(x => [x.g, x.n, x.items.join(' ')]));
    const types = await A.x(`Object.keys(TYPES).filter(k => TYPES[k].cat)`), shown = list.flatMap(x => x.items).filter(k => k !== 'smoke:iso');
    const missing = types.filter(k => !shown.includes(k)), twice = shown.filter((k, i) => shown.indexOf(k) !== i), unknown = shown.filter(k => !types.includes(k));
    T.ok(`${L}: every one of the ${types.length} device types is listed exactly once`, !missing.length && !twice.length && !unknown.length, {missing, twice, unknown});
    T.ok(`${L}: all groups open at first`, list.every(x => x.open));

    // a click adds the device; the isolator-base smoke detector keeps its base
    const n0 = await A.x('parts.length');
    await A.x(`document.querySelector('#palette details[data-g="nac"] .lib-item[data-t="hs"]').click()`); await A.wait(150);
    await A.x(`document.querySelector('#palette .lib-item[data-t="smoke"][data-base="iso"]').click()`); await A.wait(150);
    const added = await A.x(`parts.slice(${n0}).map(p => p.t + (p.base ? ':' + p.base : ''))`);
    T.ok(`${L}: clicking "Horn/Strobe" and "หัวควัน + ฐาน Isolator" adds them`, JSON.stringify(added) === JSON.stringify(['hs', 'smoke:iso']), added);
    if (!phone) {   // drag and drop onto the drawing (computer)
      const box = await A.page.locator('#boardWrap').boundingBox();
      await A.page.dragAndDrop('#palette .lib-item[data-t="abort"]', '#boardWrap', {targetPosition:{x:box.width * 0.6, y:box.height * 0.5}}); await A.wait(200);
      T.ok(`${L}: dragging "สวิตช์ Abort" onto the drawing adds it`, await A.x(`parts[parts.length - 1].t`) === 'abort', await A.x(`parts.slice(-1).map(p => p.t)`));
    }

    // close two groups, reopen the app: they stay closed, the rest stay open
    await A.x(`['det', 'aux'].forEach(g => document.querySelector('#palette details[data-g="' + g + '"] summary').click())`); await A.wait(150);
    await A.page.reload(); await A.wait(700);
    const st = await A.x(`[...document.querySelectorAll('#palette details')].map(d => d.dataset.g + ':' + (d.open ? 'open' : 'closed'))`);
    T.ok(`${L}: closed groups (หัวตรวจจับ, แหล่งจ่ายไฟ) stay closed after reopening, the others stay open`, st.join(' ') === GROUPS.map(([g]) => g + ':' + (g === 'det' || g === 'aux' ? 'closed' : 'open')).join(' '), st);
    await A.x(`document.querySelector('#palette details[data-g="det"] summary').click()`); await A.wait(100);
    T.ok(`${L}: opening a group again is remembered too`, await A.x(`JSON.parse(localStorage.getItem('facp-palette-closed')).join()`) === 'aux');
    await A.close();
  }
  await T.done();
})();
