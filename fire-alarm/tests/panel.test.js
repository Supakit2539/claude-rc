// Front panel: normal screen, alarm, ACKNOWLEDGE / SILENCE / RESET / DRILL, history, menus and walk test
// (NFS2-3030 LCD with soft keys; NFS2-640 / NFS-320 KDM-R2 keypad)
'use strict';
const {suite} = require('./lib/harness');
(async () => {
  const T = await suite('panel');
  const A = await T.open();
  const sound = () => A.x('lastS.sound.size');
  for (const M of ['3030', '640', '320']) {
    const kdm = M !== '3030';
    await A.fresh({model:M}); await A.run();
    T.ok(`${M}: normal screen says SYSTEM NORMAL`, /SYSTEM NORMAL/.test(await A.lcd()), await A.lcd());
    const name = await A.x('MD().name'), up = await A.x(`(PX.log.find(l => l.type === 'POWER') || {}).text || ''`);
    T.ok(`${M}: history records the power-up with this panel's name`, up.startsWith(name + ' POWER UP'), up);
    const pull = await A.x(`parts.find(q => q.t === 'pull').id`);
    await A.x(`triggerDevice('${pull}')`); await A.wait(600);
    const ev = await A.events('FIRE ALARM');
    T.ok(`${M}: pull station → one unacknowledged FIRE ALARM`, ev.length === 1 && !ev[0].acked, ev);
    const lcd = await A.lcd();
    T.ok(`${M}: display shows the alarm and the device label`, kdm ? /ALARM: PULL STATION/.test(lcd) : /FIRE ALARM/.test(lcd) && /PULL STATION/.test(lcd), lcd);
    const hs = await A.x(`parts.filter(q => q.t === 'hs').map(q => q.id)`), snd = await A.x('[...lastS.sound]');
    T.ok(`${M}: every horn/strobe sounds`, hs.length > 0 && hs.every(h => snd.includes(h)), {hs, snd});
    await A.x('keyAck()'); await A.wait(200);
    T.ok(`${M}: ACKNOWLEDGE`, (await A.events('FIRE ALARM')).every(e => e.acked));
    await A.x('keySilence()'); await A.wait(400);
    T.ok(`${M}: SIGNAL SILENCE stops the horns`, await sound() === 0 && await A.x('PX.silenced'));
    if (!kdm) T.ok(`${M}: display marks SILENCED`, /SILENCED/.test(await A.lcd()));
    await A.x('keyReset()'); await A.wait(3300);
    T.ok(`${M}: SYSTEM RESET with the station still pulled → alarm and horns again`, (await A.events('FIRE ALARM')).length === 1 && await sound() > 0);
    await A.x(`triggerDevice('${pull}'); keyReset();`); await A.wait(3300);
    T.ok(`${M}: station restored + SYSTEM RESET → normal`, !(await A.events()).length && /SYSTEM NORMAL/.test(await A.lcd()), await A.events());
    const log = (await A.x(`PX.log.map(l => l.type + ':' + l.text)`)).reverse(), at = s => log.findIndex(l => l.startsWith(s));
    const seq = ['FIRE ALARM:', 'ACK:', 'SILENCE:', 'RESET:'].map(at);
    T.ok(`${M}: history lists alarm → acknowledge → silence → reset in order`, seq.every((v, i) => v >= 0 && (!i || v > seq[i - 1])), seq);
    await A.x('keyDrill()'); await A.wait(500);
    T.ok(`${M}: DRILL sounds the horns and reports MAN EVAC INITIATED`, await sound() > 0 && (await A.troubles()).includes('MAN EVAC INITIATED'));
    await A.x('keyReset()'); await A.wait(3300);
    T.ok(`${M}: SYSTEM RESET ends the drill`, await sound() === 0 && !(await A.events()).length);
    if (!kdm) {
      await A.x('pmSoft(1)');
      T.ok('3030: a soft key opens the main menu', await A.x('PM && PM.scr') === 'main', await A.lcd());
      await A.x('pmSoft(7); pmSoft(4);'); await A.x('pmSoft(9)'); await A.wait(200);
      T.ok('3030: READ STATUS → first detector point', await A.x('PM && PM.scr') === 'rsPt' && /1D001|D001/.test(await A.lcd()), await A.lcd());
      await A.x(`PM = null; pmSoft(1); pmSoft(8); for (const c of '12345678') pmKey(c); pmKey('ENTER');`); await A.wait(200);
      T.ok('3030: wrong password refused', await A.x('PM && PM.scr') === 'badpw', await A.lcd());
      await A.x(`pmKey('ESC'); for (const c of '11111111') pmKey(c); pmKey('ENTER');`); await A.wait(300);
      T.ok('3030: password 11111111 opens programming, panel reports PROG MODE ACTIVATED', await A.x('PM && PM.scr') === 'pas' && (await A.troubles()).includes('PROG MODE ACTIVATED'), await A.lcd());
      // walk test (Operations Manual: ALTER STATUS → WALK TEST); horn modules set to take part (Walk Test = YES)
      await A.x(`parts.filter(q => q.t === 'cm').forEach(q => PROG[addrStr(q)].walk = true); pmSoft(2); pmSoft(7); pmSoft(9); pmSoft(9);`); await A.wait(300);
      T.ok('3030: basic walk test starts, panel reports BASIC WALK TEST', !!(await A.x('PX.walk')) && (await A.troubles()).includes('BASIC WALK TEST'));
      await A.x(`triggerDevice('${pull}')`); await A.wait(1200);
      const wt = await A.x(`({count:PX.walk.count, fire:PX.events.filter(e => e.type === 'FIRE ALARM').length, log:PX.log[0].type + ':' + PX.log[0].text, snd:lastS.sound.size})`);
      T.ok('3030: walk test: pulling the station logs a TEST, sounds the horns briefly, no FIRE ALARM', wt.count === 1 && !wt.fire && /^TEST:/.test(wt.log) && wt.snd > 0, wt);
      await A.x(`triggerDevice('${pull}')`); await A.wait(4500);
      T.ok('3030: walk test: horns stop again after a few seconds', await sound() === 0);
      await A.x('pmSoft(10)'); await A.wait(300);
      T.ok('3030: walk test ends from the menu', !(await A.x('PX.walk')) && !(await A.troubles()).includes('BASIC WALK TEST'));
      await A.x('PM = null; render();');
    } else {
      await A.x(`kdmKey('ENTER'); kdmKey('2'); kdmKey('0'); for (const c of '*1D001') kdmKey(c); kdmKey('ENTER');`); await A.wait(200);
      T.ok(`${M}: READ STATUS (ENTER, 2, 0, *1D001) shows the detector`, await A.x('KM && KM.scr') === 'pt' && /1D001/.test(await A.lcd()), await A.lcd());
      await A.x(`kdmKey('ESC'); KM = null; kdmKey('ENTER'); kdmKey('1'); for (const c of '12345') kdmKey(c); kdmKey('ENTER');`); await A.wait(200);
      T.ok(`${M}: wrong password → INVALID PASSWORD`, /INVALID PASSWORD/.test(await A.lcd()), await A.lcd());
      await A.x(`KM = null; kdmKey('ENTER'); kdmKey('1'); for (const c of '00000') kdmKey(c); kdmKey('ENTER');`); await A.wait(200);
      T.ok(`${M}: password 00000 → programming, panel reports PROGRAM MODE ACTIVATED`, await A.x('KM && KM.level') === 'prog' && (await A.troubles()).includes('PROGRAM MODE ACTIVATED'), await A.lcd());
      await A.x(`kdmKey('8')`); await A.wait(150);
      T.ok(`${M}: 8 = CHECK finds no program errors`, /CHECK PRG: NO ERRORS/.test(await A.lcd()), await A.lcd());
      await A.x(`KM = null; kdmKey('ENTER'); kdmKey('1'); for (const c of '11111') kdmKey(c); kdmKey('ENTER'); kdmKey('1'); for (const c of '*1D002') kdmKey(c); kdmKey('ENTER'); kdmKey('1');`); await A.wait(300);
      T.ok(`${M}: STATUS CHANGE (11111) → 1 = disable point *1D002 → panel reports it disabled`, (await A.troubles()).includes('L1D002 DISABLED') && !(await A.x(`PROG.L1D002.on`)), await A.troubles());
      await A.x(`kdmKey('2')`); await A.wait(300);
      T.ok(`${M}: 2 = enable it again`, !(await A.troubles()).includes('L1D002 DISABLED') && await A.x(`PROG.L1D002.on`));
      await A.x(`KM = null; render(); kdmKey('/')`); await A.wait(200);
      T.ok(`${M}: BATTERY key shows battery voltage and charger current`, /Battery Voltage: 27\.48V/.test(await A.lcd()) && /Charger Current/.test(await A.lcd()), await A.lcd());
    }
    await A.stop();
  }
  await T.done();
})();
