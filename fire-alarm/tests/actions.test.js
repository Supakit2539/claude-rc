// Buttons that operate the selected device: properties panel on a computer, device bar on a phone
// (spray / stop / clear smoke, heat / cool, clear every detector at once)
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('actions');
  const st = A => A.x(`({act:$('iAct') && $('iAct').textContent, purge:$('iPurge') && $('iPurge').textContent, all:$('iPurgeAll') && $('iPurgeAll').textContent,
    hint:$('hint').textContent, mh:[...document.querySelectorAll('#mhint .mbtns button')].map(b => b.textContent), fire:PX.events.filter(e => e.type === 'FIRE ALARM').length})`);
  const lv = (A, id) => A.x(`(() => { const q = byId('${id}'); return {v:levelOf(q), raw:q.raw, src:!!q.src, act:!!q.act, base:sensTab(q).base, alarm:sensOf(q).alarm}; })()`);
  // computer
  let A = await T.open();
  await A.fresh({real:true}); await A.run();
  const sd = await A.x(`parts.filter(q => q.t === 'smoke').map(q => q.id)`), hd = await A.x(`parts.find(q => q.t === 'heat').id`), S1 = sd[0];
  await A.x(`selectPart('${S1}')`); await A.wait(300);
  let s = await st(A);
  T.ok('computer: selected smoke detector has a spray button in the properties panel', s.act === 'พ่นควัน' && !s.purge, s);
  await A.click('#iAct'); await A.wait(300); s = await st(A);
  T.ok('spraying: button turns into stop, clear-smoke button appears', s.act === 'หยุดพ่นควัน' && s.purge === 'เป่าควันออก', s);
  const t0 = Date.now(); while (Date.now() - t0 < 10000) { s = await st(A); if (s.fire) break; await A.wait(250); }
  T.ok('smoke builds up to FIRE ALARM', s.fire > 0, s);
  await A.wait(1200); await A.click('#iAct'); await A.wait(300);
  s = await st(A); let L = await lv(A, S1);
  T.ok('stop spraying: button offers spraying again, smoke still in the chamber', s.act === 'พ่นควัน' && !L.src && L.v > L.base && s.purge === 'เป่าควันออก', {s, L});
  await A.click('#iPurge'); await A.wait(300); L = await lv(A, S1); s = await st(A);
  T.ok('clear smoke: chamber at clean air at once', L.raw === L.base && !L.src, L);
  T.ok('hint: smoke cleared, panel stays in alarm until SYSTEM RESET', /ไม่มีควันในห้องตรวจจับแล้ว/.test(s.hint) && /SYSTEM RESET/.test(s.hint), s.hint);
  await A.wait(3000); L = await lv(A, S1); s = await st(A);
  T.ok('panel reading back near clean air within 3 s, clear button gone', L.v < L.alarm * 0.1 && !L.act && !s.purge, {L, s});
  await A.x('keyReset()'); await A.wait(3500);
  T.ok('SYSTEM RESET → no alarm', (await st(A)).fire === 0);
  await A.x(`selectPart('${sd[0]}')`); await A.wait(200); await A.click('#iAct');
  await A.x(`selectPart('${sd[1]}')`); await A.wait(200); await A.click('#iAct'); await A.wait(1500);
  await A.x('selectPart(null)'); await A.wait(400); s = await st(A);
  T.ok('nothing selected: clear-all button counts the detectors with smoke', s.all === 'เป่าควัน/ความร้อนออกจากทุกหัว (2 หัว)', s.all);
  await A.click('#iPurgeAll');
  const both = await A.x(`${JSON.stringify(sd.slice(0, 2))}.map(i => { const q = byId(i); return !q.src && q.raw === sensTab(q).base; })`); s = await st(A);
  T.ok('clear all: both detectors clean', both[0] && both[1] && /2 หัว/.test(s.hint), {both, hint:s.hint});
  await A.wait(500);
  T.ok('clear-all button gone afterwards', !(await st(A)).all);
  await A.x(`selectPart('${hd}')`); await A.wait(300);
  T.ok('heat detector: heat button', (await st(A)).act === 'ให้ความร้อน');
  await A.click('#iAct'); await A.wait(1500); s = await st(A);
  T.ok('heating: stop + cool-now buttons', s.act === 'หยุดให้ความร้อน' && s.purge === 'ทำให้เย็นทันที', s);
  await A.click('#iPurge'); L = await lv(A, hd);
  T.ok('cool now: sensor back at room temperature', L.raw === L.base, L);
  await A.x(`SIMR_REAL = false; selectPart('${S1}')`); await A.wait(200); await A.click('#iAct'); await A.wait(300);
  T.ok('instant mode: alarm at once, button offers clearing', (await st(A)).act === 'ไล่ควัน');
  await A.click('#iAct'); await A.wait(300); L = await lv(A, S1);
  T.ok('instant mode: clearing is instant', L.v === L.base, L);
  await A.x(`SIMR_REAL = true; toggleRun(); selectPart('${S1}');`); await A.wait(400);
  T.ok('simulation stopped: the box tells you to press start', /เริ่มจำลอง/.test(await A.x(`$('iActs') ? $('iActs').textContent : ''`)));
  await A.close();
  // phone
  A = await T.open({phone:true});
  await A.fresh({real:true}); await A.run();
  const tap = txt => A.page.evaluate(t => [...document.querySelectorAll('#mhint .mbtns button')].find(b => b.textContent === t).click(), txt);
  await A.x(`selectPart('${S1}'); mobSel(byId('${S1}'))`); await A.wait(300); s = await st(A);
  T.ok('phone: spray button in the device bar', s.mh.includes('พ่นควัน') && !s.mh.includes('เป่าควันออก'), s.mh);
  await tap('พ่นควัน'); await A.wait(2500); s = await st(A);
  T.ok('phone: spraying → stop + clear buttons', s.mh.includes('หยุดพ่นควัน') && s.mh.includes('เป่าควันออก'), s.mh);
  await tap('หยุดพ่นควัน'); await A.wait(300); s = await st(A); L = await lv(A, S1);
  T.ok('phone: after stopping, the button offers spraying again (no surprise re-spray)', s.mh.includes('พ่นควัน') && !s.mh.includes('ไล่ควัน') && !L.src && s.mh.includes('เป่าควันออก'), {mh:s.mh, L});
  await tap('เป่าควันออก'); await A.wait(300); L = await lv(A, S1);
  T.ok('phone: clear button empties the chamber', L.raw === L.base && !L.src, L);
  await T.done();
})();
