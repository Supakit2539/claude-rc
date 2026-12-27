// Realistic analog detectors (Programming Manual Appendix D): readings build up over time, PREALARM before ALARM,
// fixed and rate-of-rise heat, cooperative sensing, dirty chamber, failed detector test, beam detector, conventional zone
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('analog');
  const A = await T.open();
  const pr = (id, extra = '') => A.x(`(() => { const q = byId('${id}'); return {v:levelOf(q), act:!!q.act, ror:!!q.ror, alarm:sensOf(q).alarm, pre:sensOf(q).pre, led:ledState(q, Date.now()).join(' ')${extra}}; })()`);
  const has = type => A.x(`PX.events.some(e => e.type === '${type}')`);
  const clean = async () => { await A.x(`purgeAll(); parts.forEach(q => { q.man = null; }); analogStep(Infinity); analogTick(); keyReset();`); await A.wait(3400); };
  // watch one detector until FIRE ALARM: when PREALARM and ALARM first appear, LED meanwhile, reading at the alarm
  async function watch(id, ms = 15000) {
    const t0 = Date.now(); let tPre = null, ledPre = null, tAl = null, vAl = null;
    while (Date.now() - t0 < ms) {
      const s = await A.x(`({pre:PX.events.some(e => e.type === 'PREALARM'), fire:PX.events.some(e => e.type === 'FIRE ALARM'), v:levelOf(byId('${id}')), led:ledState(byId('${id}'), Date.now()).join(' ')})`);
      if (s.pre && tPre == null) { tPre = Date.now() - t0; ledPre = s.led; }
      if (s.fire) { tAl = Date.now() - t0; vAl = s.v; break; }
      await A.wait(120);
    }
    return {tPre, ledPre, tAl, vAl};
  }

  await A.fresh({real:true}); await A.run();
  T.ok('realistic readings are on (FlashScan loop, detectors initialized)', await A.x('SIMR_REAL && devMode(byId("smoke1")) === "FLASHSCAN"'));
  // photoelectric smoke detector + test aerosol
  await A.x(`triggerDevice('smoke1')`);
  let w = await watch('smoke1');
  T.ok('smoke: no alarm at the instant of spraying, the reading builds up', w.tAl > 1500, w);
  T.ok('smoke: PREALARM first, then ALARM within about 10 s', w.tPre != null && w.tPre < w.tAl && w.tAl < 12000, w);
  T.ok('smoke: LED steady green during PREALARM (FlashScan)', w.ledPre === 'green steady', w);
  let s = await pr('smoke1');
  T.ok('smoke: LED steady red in alarm', s.led === 'red steady', s);
  await A.x(`triggerDevice('smoke1')`); await A.wait(2000); s = await pr('smoke1');
  T.ok('smoke: after spraying stops the chamber clears slowly (still above alarm 2 s later), alarm latched', s.v > s.alarm && await has('FIRE ALARM'), s);
  await clean();
  T.ok('smoke: clear + SYSTEM RESET → normal', !(await A.events()).length, await A.events());
  // fixed-temperature heat detector + heat gun
  await A.x(`triggerDevice('heat1')`);
  w = await watch('heat1', 20000); s = await pr('heat1');
  T.ok('heat (fixed temperature): alarm only when the sensor reaches the set temperature, not instantly', w.tAl > 3000 && w.vAl >= s.alarm, {w, alarm:s.alarm});
  await clean();
  // rate-of-rise heat detector
  await A.x(`PROG.L1D003.type = 'HEAT(ROR)'; triggerDevice('heat1');`);
  let r = null; const t0 = Date.now();
  while (Date.now() - t0 < 6000) { r = await pr('heat1'); if (r.act) break; await A.wait(100); }
  T.ok('heat (HEAT(ROR)): alarm on the fast rise, far below the fixed temperature', r.act && r.ror && r.v < r.alarm, r);
  await A.x(`PROG.L1D003.type = 'HEAT';`); await clean();
  // cooperative multi-detector sensing (Appendix D.2.5)
  await A.x(`byId('smoke1').man = 1.2; byId('smoke2').man = 1.2; analogStep(Infinity); analogTick(); render();`);
  let a = await pr('smoke1');
  T.ok('cooperative: light smoke (below PREALARM) at one detector alone → no alarm', !a.act && !(await has('FIRE ALARM')), a);
  await A.x(`PROG.L1D001.multi = ['L1D002']; analogTick(); render();`); await A.wait(300);
  a = await pr('smoke1'); const b = await pr('smoke2');
  T.ok('cooperative: the same smoke at its partner detector → alarm below its own threshold', a.act && a.v < a.alarm && !b.act && await has('FIRE ALARM'), {a, b});
  await A.x(`PROG.L1D001.multi = [];`); await clean();
  // dirty chamber (drift compensation limits)
  await A.x(`byId('smoke1').dirt = 95; render();`);
  T.ok('dirty chamber 95% → L1D001 MAINTENANCE REQ', (await A.troubles()).includes('L1D001 MAINTENANCE REQ'), await A.troubles());
  await A.x(`byId('smoke1').dirt = 100; render();`);
  T.ok('dirty chamber 100% → L1D001 MAINT URGENT', (await A.troubles()).includes('L1D001 MAINT URGENT'), await A.troubles());
  await A.x(`byId('smoke1').dirt = 20; render();`);
  T.ok('cleaned → trouble clears', !(await A.troubles()).length, await A.troubles());
  // periodic FlashScan detector test (Operations Manual table 2.1: DET FAILED TEST)
  await A.x(`byId('smoke2').dead = true;`);
  const tested = await A.x(`(() => { for (let i = 0; i < 20; i++) { fsDetTest(); if (FS.testKey === 'L1D002') return ledState(byId('smoke2'), Date.now()).join(' '); } return null; })()`);
  await A.x('render()');
  T.ok('detector test: LED steady green while the panel tests it', tested === 'green steady', tested);
  T.ok('detector test: a dead sensor → L1D002 DET FAILED TEST', (await A.troubles()).includes('L1D002 DET FAILED TEST'), await A.troubles());
  await A.x(`triggerDevice('smoke2')`); await A.wait(4000);
  T.ok('a dead sensor does not see smoke', !(await has('FIRE ALARM')));
  await A.x(`triggerDevice('smoke2'); byId('smoke2').dead = false; for (let i = 0; i < 20; i++) { fsDetTest(); if (FS.testKey === 'L1D002') break; } render();`);
  T.ok('detector test: repaired sensor passes, trouble clears', !(await A.troubles()).includes('L1D002 DET FAILED TEST'), await A.troubles());
  await clean();
  // beam detector T-tapped off the loop, with its reflector 30 m away
  await A.fresh({real:true});
  const beam = await A.x(`(() => { const s2 = byId('smoke2'), b = addPart('beam', s2.x, s2.y + 450, {loop:1, addr:9}); addPart('refl', s2.x + 150 + 300, s2.y + 450); rebuildTerms();
    const W = (a, c) => wires.push({id:wseq++, a, b:c, color:autoColor(a), cut:false});
    W('smoke2.s+', b.id + '.s+'); W('smoke2.s-', b.id + '.s-'); W('P.x+', b.id + '.v+'); W('P.x-', b.id + '.v-'); programAll(); changed(); return b.id; })()`);
  await A.run();
  T.ok('beam: answers, beam path OK (reflector in range), no troubles', await A.x(`!!result.resp['${beam}'] && !!result.beam['${beam}']`) && !(await A.troubles()).length, {erc:(await A.erc()).filter(i => /Beam|ลำแสง/.test(i.sec + i.t) && i.lvl !== 'ok'), t:await A.troubles()});
  await A.x(`byId('${beam}').blk = true; render();`);
  T.ok('beam: something in the beam → L1D009 BEAM BLOCKED', (await A.troubles()).includes('L1D009 BEAM BLOCKED'), await A.troubles());
  await A.x(`byId('${beam}').blk = false; render();`);
  T.ok('beam: path clear again → trouble clears', !(await A.troubles()).length, await A.troubles());
  await A.x(`triggerDevice('${beam}')`);
  w = await watch(beam, 15000);
  T.ok('beam: smoke in the beam → obscuration rises → alarm after a few seconds', w.tAl > 1000 && w.tAl < 15000, w);
  // conventional 2-wire detector on an FZM-1 zone: latches until the zone power is interrupted
  await A.fresh({real:true});
  const z = await A.x(`(() => { const s2 = byId('smoke2'), m = addPart('fzm', s2.x + 300, s2.y + 650, {loop:1, addr:9}), c = addPart('conv', s2.x + 550, s2.y + 650), e = addPart('eol39', s2.x + 720, s2.y + 660); rebuildTerms();
    const W = (a, b) => wires.push({id:wseq++, a, b, color:autoColor(a), cut:false});
    W('smoke2.s+', m.id + '.s+'); W('smoke2.s-', m.id + '.s-'); W('P.x+', m.id + '.v+'); W('P.x-', m.id + '.v-');
    W(m.id + '.z+', c.id + '.+'); W(m.id + '.z-', c.id + '.-'); W(c.id + '.+', e.id + '.a'); W(c.id + '.-', e.id + '.b'); programAll(); changed(); return {m:m.id, c:c.id}; })()`);
  await A.run();
  T.ok('conventional zone: FZM-1 answers, zone supervised (EOL 3.9k), no troubles', await A.x(`!!result.resp['${z.m}']`) && !(await A.troubles()).length, await A.troubles());
  await A.x(`triggerDevice('${z.c}')`); await A.wait(800);
  T.ok('conventional zone: smoke at the 2-wire detector → zone alarm L1M009', (await A.events('FIRE ALARM')).some(e => /L1M009/.test(e.l3 + e.src)), await A.events());
  await A.x(`triggerDevice('${z.c}')`); await A.wait(800);
  T.ok('conventional zone: detector stays latched after the smoke is gone', await A.x(`!!byId('${z.c}').latch`) && await has('FIRE ALARM'));
  await A.x('keyReset()');
  let ok = false; const t1 = Date.now();
  while (Date.now() - t1 < 12000) { await A.wait(500); if (!(await A.x(`byId('${z.c}').latch`)) && !(await has('FIRE ALARM'))) { ok = true; break; } }
  T.ok('conventional zone: SYSTEM RESET → FlashScan FZM-1 drops zone power, detector unlatches → normal', ok, await A.events());
  // instant mode (realistic readings off): alarm at once
  await A.fresh({real:false}); await A.run();
  await A.x(`triggerDevice('smoke1')`); await A.wait(400);
  T.ok('instant mode: detector alarms at once', await has('FIRE ALARM'));
  await T.done();
})();
