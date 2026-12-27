// Every model and example system starts clean; every device can be selected and operated; computer and phone layouts
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('smoke');
  for (const phone of [false, true]) {
    const A = await T.open({phone}), L = phone ? 'phone' : 'computer';
    for (const model of ['3030', '640', '320']) for (const example of ['basic', 'full']) {
      await A.fresh({model, example});
      const errs = (await A.erc()).filter(i => i.lvl === 'err');
      T.ok(`${L} ${model} ${example}: example wiring has no ERC errors`, !errs.length, errs.slice(0, 3));
      T.ok(`${L} ${model} ${example}: panel powers up`, await A.run());
      const tr = await A.troubles();
      T.ok(`${L} ${model} ${example}: no troubles at start`, !tr.length, tr);
      const r = await A.x(`(() => { let n = 0, acts = 0; for (const q of parts) { selectPart(q.id); renderInsp(); n++;
        if (q.t !== 'facp' && actLabel(q)) { triggerDevice(q.id); acts++; } } selectPart(null); return {n, acts}; })()`);
      await A.wait(300);
      const fire = await A.events('FIRE ALARM');
      T.ok(`${L} ${model} ${example}: all ${r.n} devices open in the properties panel, ${r.acts} operated, panel reports alarms`, r.n > 5 && r.acts > 2 && fire.length > 0, r);
      await A.x(`parts.forEach(q => { if (q.t !== 'facp' && actLabel(q) && (q.act || q.src)) triggerDevice(q.id); }); keyReset();`);
      await A.wait(3300);
      const left = await A.events('FIRE ALARM');
      T.ok(`${L} ${model} ${example}: devices restored + SYSTEM RESET → no alarms`, !left.length, left);
      await A.stop();
    }
    await A.close();
  }
  await T.done();
})();
