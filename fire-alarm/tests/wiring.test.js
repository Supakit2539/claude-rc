// Wiring faults: what the design-rule check (ERC) says and what the panel reports, and that a repair clears it
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('wiring');
  const A = await T.open();
  const settle = async () => { await A.x('parts.forEach(q => q.initUntil = 0); render();'); await A.wait(500); };   // skip re-initialization of returning devices
  const ercHas = async (lvl, re) => (await A.erc()).some(i => i.lvl === lvl && re.test(i.t));
  // the pull station's EOL resistor
  const pullEol = `parts.find(q => q.t === 'eol47' && wires.some(w => [w.a, w.b].some(k => k.startsWith(q.id + '.')) && [w.a, w.b].some(k => k.startsWith(parts.find(z => z.t === 'pull').id + '.'))))`;
  const cases = [
    {name:'EOL resistor missing at the pull station circuit', code:`selP = ${pullEol}.id; delPart();`, panel:t => t.includes('L1M001 OPEN CIRCUIT')},
    {name:'SLC wire cut after the first detector (Class B)', code:`wires.filter(w => w.a.startsWith('smoke1.s') && w.b.startsWith('smoke2.s')).forEach(w => w.cut = true); changed();`,
      panel:t => ['L1D002', 'L1D003', 'L1M001'].every(k => t.includes(k + ' NO ANSWER')) && !t.includes('L1D001 NO ANSWER'),
      repair:`wires.forEach(w => w.cut = false); changed();`},
    {name:'horn/strobe circuit shorted', code:`const h = parts.find(q => q.t === 'hs'); wires.push({id:wseq++, a:h.id + '.+', b:h.id + '.-', color:'red', cut:false}); changed();`,
      panel:t => t.length === 1 && / SHORT CIRCUIT$/.test(t[0]), repair:`wires.pop(); changed();`},   // FCM-1 (NFS2-3030 example) or a NAC on the board (NFS2-640)
    {name:'polarized horn/strobe wired backwards (supervision sees it as a short)', code:`const h = parts.filter(q => q.t === 'hs')[1]; wires.forEach(w => { for (const k of ['a', 'b']) { if (w[k] === h.id + '.+') w[k] = h.id + '.-'; else if (w[k] === h.id + '.-') w[k] = h.id + '.+'; } }); changed();`,
      panel:t => t.length === 1 && / SHORT CIRCUIT$/.test(t[0])},
    {name:'two detectors set to the same address', code:`byId('smoke2').addr = 1; changed();`,
      panel:t => t.includes('L1D001 DUAL ADDRESS'), erc:['err', /Address L1D001 ซ้ำ/], repair:`byId('smoke2').addr = 2; changed();`},
    {name:'batteries disconnected', code:`wires.filter(w => w.a === 'P.t+' || w.b === 'P.t+').forEach(w => w.cut = true); changed();`,
      panel:t => t.includes('BATTERY'), erc:['err', /แบตเตอรี่/], repair:`wires.forEach(w => w.cut = false); changed();`},
    {name:'AC mains off (panel stays up on batteries)', code:`wires.filter(w => /P\\.acL/.test(w.a + w.b)).forEach(w => w.cut = true); changed();`,
      panel:t => t.includes('AC FAIL'), erc:['warn', /AC FAIL/], repair:`wires.forEach(w => w.cut = false); changed();`},
    {name:'detector removed from its base', code:`selP = 'heat1'; delPart();`, panel:t => t.includes('L1D003 NO ANSWER')},
  ];
  for (const M of ['3030', '640']) for (const c of cases) {
    await A.fresh({model:M}); await A.run();
    await A.x(c.code); await settle();
    const t = await A.troubles();
    T.ok(`${M}: ${c.name} → panel trouble`, c.panel(t) && await A.x('running'), t);
    if (c.erc) T.ok(`${M}: ${c.name} → ERC ${c.erc[0]}`, await ercHas(c.erc[0], c.erc[1]), (await A.erc()).filter(i => i.lvl === 'err' || i.lvl === 'warn'));
    if (c.repair) {
      await A.x(c.repair); await settle();
      const left = await A.troubles();
      T.ok(`${M}: ${c.name} → repaired, trouble clears by itself`, !left.length, left);
    }
    await A.stop();
  }
  // Class A loop (full example on the NFS2-3030): one open wire is a trouble, but every device still answers from the other end
  await A.fresh({model:'3030', example:'full'}); await A.run();
  await A.x(`wires.filter(w => w.a.startsWith('smoke1.s') && w.b.startsWith('smoke2.s')).forEach(w => w.cut = true); changed();`); await settle();
  let t = await A.troubles();
  T.ok('Class A: open wire → CLASS A trouble, no device lost', t.some(x => /^CLASS A /.test(x)) && !t.some(x => /NO ANSWER/.test(x)), t);
  await A.x(`wires.forEach(w => w.cut = false); changed();`); await settle();
  t = await A.troubles();
  T.ok('Class A: trouble stays after the repair (latching, Appendix H)', t.some(x => /^CLASS A /.test(x)), t);
  await A.x('keyReset()'); await A.wait(3300);
  t = await A.troubles();
  T.ok('Class A: SYSTEM RESET clears it', !t.length, t);
  await A.x(`const sd = parts.find(q => q.t === 'smoke' && q.loop !== 2); triggerDevice(sd.id);`); await A.wait(500);
  T.ok('Class A: alarm still reported from beyond the repaired break', (await A.events('FIRE ALARM')).length === 1);
  await T.done();
})();
