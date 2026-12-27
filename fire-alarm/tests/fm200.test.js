// FM-200 releasing (Programming Manual Appendix B, FCM-1-REL): cross zone, pre-discharge countdown, abort (ULI),
// agent release, non-silenceable discharge strobe, manual release, MRD-1 disconnect, releasing-circuit wiring rules
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('fm200');
  const A = await T.open();
  const id = t => A.x(`parts.find(q => q.t === '${t}').id`);
  const st = () => A.x(`({ban:rzBanner().join(' | '), rz:JSON.parse(JSON.stringify(RZ[1] || {})), fired:parts.find(q => q.t === 'fm200').fired, snd:[...lastS.sound],
    fire:PX.events.filter(e => e.type === 'FIRE ALARM').length, sup:PX.events.filter(e => e.type === 'SUPERVISORY').map(e => e.l3 || e.src)})`);
  // the panel finds inputs and switches outputs on its poll cycle: wait (up to 3 s) for the expected state
  const until = async (pred, ms = 3000) => { const t0 = Date.now(); let v = await st(); while (!pred(v) && Date.now() - t0 < ms) { await A.wait(150); v = await st(); } return v; };
  for (const M of ['3030', '640']) {
    await A.fresh({model:M, example:'fm200'});
    const errs = (await A.erc()).filter(i => i.lvl === 'err');
    T.ok(`${M}: FM-200 example has no ERC errors`, !errs.length, errs.slice(0, 3));
    await A.run();
    T.ok(`${M}: starts normal, no troubles`, !(await A.troubles()).length && !(await A.events()).length, await A.events());
    const [cyl, hs, strobe, abort, mrel, mrd] = [await id('fm200'), await id('hs'), await id('strobe'), await id('abort'), await id('mrel'), await id('mrd')];
    const ahu = await A.x(`(() => { const r = result.relays.find(x => x.p.t === 'ahu'); return r ? r.p.id : null; })()`);
    const fan = () => A.x(`(() => { const r = result.relays.find(x => x.p.t === 'ahu'); const act = r && r.src && lastS.relayOn && lastS.relayOn.has(r.src.id); return !r || r.mode === 'bypass' || (r.mode === 'nc' && !act) || (r.mode === 'no' && act); })()`);
    T.ok(`${M}: AHU fan runs in normal`, ahu && await fan());
    // 1st detector: alarm, fan stops, waiting for the second (cross zone)
    await A.x(`triggerDevice('smoke1')`);
    let s = await until(v => v.fire === 1 && /1ST ALARM/.test(v.ban)); await A.wait(300);
    T.ok(`${M}: 1st detector → FIRE ALARM, ZR01 1ST ALARM · WAIT CROSS ZONE, no countdown`, s.fire === 1 && /ZR01 1ST ALARM · WAIT CROSS ZONE/.test(s.ban) && !s.rz.cond, s);
    T.ok(`${M}: 1st alarm stops the AHU fan`, !(await fan()));
    T.ok(`${M}: 1st alarm: no pre-discharge horn yet, cylinder charged`, !s.snd.includes(hs) && !s.fired, s);
    // 2nd detector: release conditions met → horn + countdown 30 s
    await A.x(`triggerDevice('smoke2')`);
    s = await until(v => /RELEASE IN/.test(v.ban) && v.snd.includes(hs));
    T.ok(`${M}: 2nd detector → RELEASE IN 30 SEC countdown, pre-discharge horn sounds`, /ZR01 RELEASE IN (30|29) SEC/.test(s.ban) && s.snd.includes(hs) && !s.fired, s);
    await A.x('keyAck(); keySilence();'); await A.wait(400); s = await st();
    T.ok(`${M}: SIGNAL SILENCE does not stop the releasing horn (non-silenceable)`, s.snd.includes(hs), s);
    // abort held → countdown stops; let go → ULI 10-second timer
    await A.x(`triggerDevice('${abort}')`);
    s = await until(v => /RELEASE HELD/.test(v.ban)); await A.wait(1500); s = await st();
    T.ok(`${M}: Abort held → ABORT ACTIVE · RELEASE HELD, countdown stopped`, /ABORT ACTIVE · RELEASE HELD/.test(s.ban) && s.rz.deadline == null && !s.fired, s);
    await A.x(`triggerDevice('${abort}')`);
    s = await until(v => /RELEASE IN/.test(v.ban));
    T.ok(`${M}: Abort released → countdown restarts at 10 s (ULI)`, /ZR01 RELEASE IN (10|9) SEC/.test(s.ban), s);
    s = await until(v => v.fired, 12500);
    T.ok(`${M}: countdown ends → AGENT RELEASED, cylinder discharged`, /ZR01 AGENT RELEASED/.test(s.ban) && s.fired && s.rz.rel, s);
    T.ok(`${M}: discharge strobe on`, s.snd.includes(strobe), s);
    T.ok(`${M}: history records the release`, await A.x(`PX.log.some(l => /RELEASING ZONE ZR01 · AGENT RELEASE \\(DELAY EXPIRED\\)/.test(l.text))`));
    if (M === '640') T.ok(`${M}: KDM-R2 DISCHARGE LED on`, await A.x(`!!document.querySelector('.pnl') && /DISCHARGE/.test(document.querySelector('.pnl').textContent)`));
    await A.x(`triggerDevice('smoke1'); triggerDevice('smoke2'); keyReset();`); await A.wait(3500);
    s = await st();
    T.ok(`${M}: SYSTEM RESET → normal, cylinder stays empty until the simulation is restarted`, !s.fire && s.fired && !s.rz.rel, s);
    // manual release: immediate, abort has no effect
    await A.stop(); await A.run();
    await A.x(`triggerDevice('${abort}')`); await A.wait(300);
    await A.x(`triggerDevice('${mrel}')`);
    s = await until(v => v.fired);
    T.ok(`${M}: manual release station → agent released at once, even with Abort held`, s.fired && /AGENT RELEASED/.test(s.ban), s);
    // MRD-1 maintenance disconnect: supervisory, release goes nowhere
    await A.stop(); await A.run();
    await A.x(`triggerDevice('${mrd}')`);
    s = await until(v => v.sup.length);
    T.ok(`${M}: MRD-1 to DISCONNECT → SUPERVISORY`, s.sup.length >= 1, s);
    await A.x(`triggerDevice('${mrel}')`);
    s = await until(v => /AGENT RELEASED/.test(v.ban)); await A.wait(800); s = await st();
    T.ok(`${M}: MRD-1 disconnected: panel releases but the solenoid gets nothing, cylinder stays charged`, /AGENT RELEASED/.test(s.ban) && !s.fired, s);
    await A.stop();
  }
  // releasing-circuit wiring rules on the FCM-1-REL (installation manual fig. 4.12)
  await A.fresh({model:'3030', example:'fm200'});
  const crel = await A.x(`parts.find(q => q.t === 'crel').id`);
  await A.x(`(() => { const e = addPart('eol47', 1400, 900); rebuildTerms(); wires.push({id:wseq++, a:'${crel}.o+', b:e.id + '.a', color:null, cut:false}, {id:wseq++, a:'${crel}.o-', b:e.id + '.b', color:null, cut:false}); changed(); })()`);
  let bad = (await A.erc()).filter(i => (i.lvl === 'err' || i.lvl === 'warn') && /EOL/.test(i.t));
  T.ok('ERC: an EOL resistor on the releasing circuit is flagged', bad.length > 0, (await A.erc()).filter(i => i.lvl === 'err' || i.lvl === 'warn'));
  await A.fresh({model:'3030', example:'fm200'}); await A.run();
  await A.x(`selP = parts.find(q => q.t === 'fm200').id; delPart();`); await A.wait(400);
  const t = await A.troubles();
  T.ok('no solenoid on the releasing circuit → panel trouble OPEN on the FCM-1-REL', t.some(x => /^L1M005 OPEN/.test(x)), t);
  await A.stop();
  await A.fresh({model:'3030', example:'fm200'});
  await A.x(`(() => { const c = addPart('fm200', 1500, 690); rebuildTerms(); const md = parts.find(q => q.t === 'mrd'); wires.push({id:wseq++, a:md.id + '.o+', b:c.id + '.+', color:null, cut:false}, {id:wseq++, a:md.id + '.o-', b:c.id + '.-', color:null, cut:false}); changed(); })()`);
  bad = (await A.erc()).filter(i => i.lvl === 'err' && /Solenoid|โซลินอยด์/i.test(i.t));
  T.ok('ERC: more than one solenoid on one releasing module is an error', bad.length > 0, (await A.erc()).filter(i => i.lvl === 'err' || i.lvl === 'warn'));
  await T.done();
})();
