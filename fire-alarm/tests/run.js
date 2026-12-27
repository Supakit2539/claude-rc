#!/usr/bin/env node
// Runs the FACP Wiring Lab tests: node fire-alarm/tests/run.js [name ...] [-j N]
//   name   run only test files whose name contains it (e.g. "panel" or "fm200")
//   -j N   run N test files at the same time (default 1; timing-sensitive tests are steadier one at a time)
'use strict';
const fs = require('fs'), path = require('path'), {spawn} = require('child_process');
const DIR = __dirname, args = process.argv.slice(2);
let jobs = 1; const names = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '-j') jobs = Math.max(1, +args[++i] || 1); else names.push(args[i]); }
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.test.js')).sort().filter(f => !names.length || names.some(n => f.includes(n)));
if (!files.length) { console.log('no test files match'); process.exit(1); }
const TIMEOUT = 8 * 60 * 1000, results = [], t0 = Date.now();
function runOne(f) {
  return new Promise(res => {
    const t = Date.now(), ch = spawn(process.execPath, [path.join(DIR, f)], {stdio:['ignore', 'pipe', 'pipe']});
    let out = ''; ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => out += d);
    const kill = setTimeout(() => { out += '\nTIMEOUT after ' + TIMEOUT / 1000 + ' s'; ch.kill('SIGKILL'); }, TIMEOUT);
    ch.on('close', code => {
      clearTimeout(kill);
      const pass = (out.match(/^PASS /gm) || []).length, fail = (out.match(/^FAIL /gm) || []).length, ok = code === 0 && fail === 0;
      const skip = ok && !pass && (out.match(/^SKIP (.*)$/m) || [])[1];
      const r = {f, ok, pass, fail, s:((Date.now() - t) / 1000).toFixed(0), out};
      results.push(r);
      if (skip) console.log(`skip ${f.padEnd(28)} ${skip}`);
      else console.log(`${ok ? 'ok  ' : 'FAIL'} ${f.padEnd(28)} ${String(pass).padStart(3)} passed ${fail ? fail + ' failed ' : ''}(${r.s} s)`);
      (out.match(/^NOTE .*$/gm) || []).forEach(l => console.log('     ' + l));
      if (!ok) console.log(out.split('\n').filter(l => /^(FAIL|PAGE ERROR|TIMEOUT|Error|    at )/.test(l) || /Error:/.test(l)).slice(0, 25).map(l => '     ' + l).join('\n'));
      res();
    });
  });
}
(async () => {
  const queue = [...files];
  await Promise.all(Array.from({length:Math.min(jobs, queue.length)}, async () => { while (queue.length) await runOne(queue.shift()); }));
  const bad = results.filter(r => !r.ok), np = results.reduce((a, r) => a + r.pass, 0);
  console.log(`\n${bad.length ? 'FAILED' : 'ALL PASSED'}: ${results.length - bad.length}/${results.length} files, ${np} checks passed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad.length ? 1 : 0);
})();
