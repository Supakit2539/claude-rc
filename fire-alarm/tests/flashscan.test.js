// FlashScan / CLIP polling (SLC Wiring Manual 1.9, Programming Manual 3.3.4 and Appendix F): initialization, how inputs
// are found and outputs switched in each mode, device LED operation and its 30-second rule, the poll view
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('flashscan');
  const A = await T.open();
  const led = id => A.x(`ledState(byId('${id}'), Date.now()).join(' ')`);
  const pull = 'parts.find(q => q.t === "pull").id';
  async function alarmCycle() {   // pull station → alarm reported → outputs on; returns the poll log
    await A.x(`FS.log.length = 0; triggerDevice(${pull});`);
    const t0 = Date.now(); let ok = false;
    while (Date.now() - t0 < 4000) { if ((await A.events('FIRE ALARM')).length) { ok = true; break; } await A.wait(50); }
    await A.wait(700);
    const log = await A.x('FS.log.slice().reverse().join("\\n")');
    await A.x(`triggerDevice(${pull}); keyReset();`); await A.wait(3400);
    return {ok, log};
  }
  await A.fresh(); await A.run();
  T.ok('power up: programmed devices answer at once, no troubles', !(await A.troubles()).length, await A.troubles());
  // a detector comes back after NO ANSWER (wire repaired / head replaced): the panel initializes it (Appendix F.1)
  await A.x(`wires.filter(w => w.a.startsWith('smoke1.s') && w.b.startsWith('smoke2.s')).forEach(w => w.cut = true); changed();`); await A.wait(400);
  T.ok('loop opened after the first detector → L1D002 NO ANSWER', (await A.troubles()).includes('L1D002 NO ANSWER'), await A.troubles());
  await A.x(`wires.forEach(w => w.cut = false); changed();`); await A.wait(400);
  const init = await A.x(`({left:Math.round((byId('smoke2').initUntil - Date.now()) / 1000), t:PX.events.filter(e => e.type === 'TROUBLE').map(e => e.src), log:FS.log.some(l => l.includes('L1D002 DETECTOR INITIALIZATION (NO ANSWER CLEARED)'))})`);
  T.ok('detector answers again → initialized for about 2.5 minutes, panel shows SYSTEM INITIALIZATION', init.left > 140 && init.left <= 150 && init.log && init.t.includes('T:SYSTEM INITIALIZATION'), init);
  T.ok('initializing: FlashScan LED steady green', await led('smoke2') === 'green steady');
  await A.x(`parts.forEach(q => { if (q.initUntil) q.initUntil = Date.now() + 200; });`); await A.wait(1700);
  const done = await A.x(`({t:PX.events.filter(e => e.type === 'TROUBLE').map(e => e.src), log:FS.log.some(l => /L1D002 INITIALIZATION COMPLETE/.test(l))})`);
  T.ok('initialization complete: logged, trouble clears by itself', !done.t.length && done.log, done);
  T.ok('FlashScan normal poll: device LED blinks green', await led('smoke1') === 'green blink');
  let c = await alarmCycle();
  T.ok('FlashScan: input found in the group poll → direct poll → alarm reported', c.ok && /L1M001 NEW DATA FOUND IN GROUP POLL → DIRECT POLL/.test(c.log), c.log);
  T.ok('FlashScan: outputs switched by group command', /OUTPUT ON · FLASHSCAN GROUP COMMAND/.test(c.log), c.log);
  T.ok('poll view lists the time the panel took to see the alarm', await A.x(`setTab('poll'); /เวลาที่ตู้ใช้รับรู้เหตุล่าสุด L1M001: \\d+ ms/.test($('res').textContent)`), await A.x(`$('res').textContent.slice(0, 400)`));
  // CLIP for detectors and modules on loop 1
  await A.x(`PSET.loops[1] = {...(PSET.loops[1] || {}), dpoll:'CLIP', mpoll:'CLIP'}; savePanel(); render();`); await A.wait(300);
  T.ok('CLIP selected: detectors and modules polled in CLIP mode', await A.x(`devMode(byId('smoke1')) === 'CLIP' && devMode(parts.find(q => q.t === 'mm')) === 'CLIP'`));
  T.ok('poll view shows the loop in CLIP', /Detector poll: CLIP · Module poll: CLIP/.test(await A.x(`renderPoll(); $('res').textContent`)));
  T.ok('LED rule: devices keep FlashScan LED operation while the loop stays powered', await led('smoke1') === 'green blink');
  c = await alarmCycle();
  T.ok('CLIP: input waits for its turn in the sequential poll, then is reported', c.ok && /L1M001 WAITING FOR SEQUENTIAL \(CLIP\) POLL/.test(c.log), c.log);
  T.ok('CLIP: outputs switched in the sequential poll', /OUTPUT ON · CLIP SEQUENTIAL POLL/.test(c.log), c.log);
  const tested = await A.x(`(() => { const s = new Set(); for (let i = 0; i < 12; i++) { fsDetTest(); if (FS.testKey) s.add(FS.testKey); } return [...s]; })()`);
  T.ok('CLIP detectors are left out of the periodic FlashScan detector test', !tested.some(k => /^L1D/.test(k)), tested);
  const cycle = async offFor => { await A.x('toggleRun()'); await A.x(`parts.forEach(q => { q.offT = Date.now() - ${offFor}; }); toggleRun();`); await A.wait(400); await A.x('parts.forEach(q => q.initUntil = 0); render();'); await A.wait(300); };
  await cycle(10000);
  T.ok('LED rule: loop off for 10 s → still FlashScan LED operation', await led('smoke1') === 'green blink');
  await cycle(31000);
  T.ok('LED rule: loop off for 30 s or more → CLIP LED operation (detector blinks red)', await led('smoke1') === 'red blink');
  await A.x(`PSET.loops[1].blink = false; savePanel(); render();`);
  T.ok('blink mode OFF: detector LED dark in normal poll', await led('smoke1') === 'off');
  await A.x(`PSET.loops[1] = {...PSET.loops[1], blink:true, dpoll:'FLASHSCAN', mpoll:'FLASHSCAN'}; savePanel(); render();`); await A.wait(300);
  T.ok('back to FlashScan: device switches to FlashScan LED operation at once', await led('smoke1') === 'green blink');
  await T.done();
})();
