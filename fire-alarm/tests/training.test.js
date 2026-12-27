// Training modes: install scenarios (start, requirements, exit back to your own work, one solved end to end)
// and the fault-finding exercise (faults with symptoms, wrong and right reports, score, exit restores work)
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('training');
  const A = await T.open();
  // your own work on an NFS2-640, kept aside during a scenario
  await A.fresh({model:'640', example:'full'});
  const mine = await A.x('snapOf()');
  const n = await A.x('SCEN.length');
  T.ok('install scenarios available', n >= 7, n);
  for (let i = 0; i < n; i++) {
    await A.x(`instStart(${i}, true); closeModal();`); await A.wait(200);
    const s = await A.x(`(() => { const E = instEval(); return {on:INST.on, id:INST.sc.id, model:CARDS.model, req:E.req.length, ok:E.req.filter(x => x.ok).length, mode:document.body.classList.contains('instmode')}; })()`);
    T.ok(`scenario ${i + 1} (${s.id}): starts on an NFS2-3030 with requirements still to do`, s.on && s.mode && s.model === '3030' && s.req > 0 && s.ok < s.req, s);
    await A.x('instExit(true)'); await A.wait(200);
    T.ok(`scenario ${i + 1}: exit → your NFS2-640 work back unchanged`, await A.x('snapOf()') === mine && await A.x('CARDS.model') === '640' && !(await A.x('INST.on')));
  }
  // scenario 1 solved: wire the cabinet, power up, then pull the AC plug
  await A.x(`instStart(0, true); closeModal();`);
  await A.x(`wireInternal(); const b = parts.filter(q => q.t === 'bat'); rebuildTerms();
    wires.push({id:wseq++, a:'P.t+', b:b[0].id + '.+', color:null, cut:false}, {id:wseq++, a:b[0].id + '.-', b:b[1].id + '.+', color:null, cut:false}, {id:wseq++, a:b[1].id + '.-', b:'P.t-', color:null, cut:false}); changed();`);
  let E = await A.x('instEval()');
  T.ok('scenario 1: cabinet wired → every requirement met', E.req.every(x => x.ok), E.req.filter(x => !x.ok));
  await A.run();
  await A.x(`wires.filter(w => /P\\.ac[LNG]/.test(w.a + w.b)).forEach(w => w.cut = true); changed();`); await A.wait(500);
  E = await A.x('instEval()');
  T.ok('scenario 1: tests done (panel on, AC pulled → AC FAIL on batteries)', E.test.every(x => x.ok), E.test);
  await A.x(`wires.forEach(w => w.cut = false); changed();`); await A.wait(300);   // AC back on before handing in
  await A.x('instCheck()'); await A.wait(200);
  const fin = await A.x(`({done:INST.done, title:$('mTitle').textContent, hist:JSON.parse(localStorage.getItem('facp-inst-hist') || '{}')[INST.sc.id]})`);
  T.ok('scenario 1: "check work" → passed, result kept in the history', fin.done && /ผ่านโจทย์/.test(fin.title) && fin.hist && fin.hist.best >= 50, fin);
  await A.x('closeModal(); instExit(true);'); await A.wait(200);
  T.ok('after the scenario: your work back', await A.x('snapOf()') === mine);
  // fault-finding exercise, level 1 on the basic system
  await A.x('exStart(1, "basic")'); await A.wait(800);
  let ex = await A.x(`({on:EX.on, n:EX.faults.length, run:running, sig:signature() !== EX.sig0, t:PX.events.filter(e => e.type === 'TROUBLE').length, f:EX.faults.map(f => ({type:f.type, wire:f.target.wire || null, parts:f.target.parts}))})`);
  T.ok('exercise level 1: one hidden fault, panel running, the fault shows a symptom', ex.on && ex.n === 1 && ex.run && ex.sig, ex);
  const f = ex.f[0], wrong = f.type === 'short' ? 'open' : 'short';
  await A.x(`exCheck('${wrong}', null, byId('${f.parts[0]}')); closeModal();`);
  T.ok('wrong fault type reported → counted as a mistake, not found', await A.x('EX.mistakes') === 1 && !(await A.x('EX.faults[0].found')));
  await A.x(`exCheck('${f.type}', ${f.wire ? `wires.find(w => w.id === ${f.wire})` : 'null'}, ${f.wire ? 'null' : `byId('${f.parts[0]}')`});`); await A.wait(300);
  ex = await A.x(`({done:EX.done, found:EX.faults[0].found, title:$('mTitle').textContent, score:exScore()})`);
  T.ok('right fault reported → repaired, exercise complete with a score', ex.done && ex.found && /หาครบแล้ว/.test(ex.title) && ex.score.found === 1, ex);
  await A.x('closeModal(); exExit(true);'); await A.wait(300);
  T.ok('exercise exit → your work back, simulation stopped', await A.x('snapOf()') === mine && !(await A.x('EX.on')) && !(await A.x('simOn')));
  // level 3 on the full system: several faults; giving up reveals them
  await A.x('exStart(3, "full")'); await A.wait(800);
  ex = await A.x(`({n:EX.faults.length, types:EX.faults.map(f => f.type), sig:signature() !== EX.sig0})`);
  T.ok('exercise level 3: three faults hidden, system shows symptoms', ex.n === 3 && ex.sig, ex);
  await A.x('exFinish(true)'); await A.wait(200);
  T.ok('give up → answers revealed', await A.x('EX.done && EX.faults.every(f => f.found || f.revealed)') && /เฉลย/.test(await A.x(`$('mTitle').textContent`)));
  await A.x('closeModal(); exExit(true);'); await A.wait(300);
  T.ok('exit → your work back again', await A.x('snapOf()') === mine);
  await T.done();
})();
