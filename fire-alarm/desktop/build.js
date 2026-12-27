#!/usr/bin/env node
// Builds FACP Wiring Lab for Windows (x64) from the offline copy of the app (../facp-offline.html):
//   dist/FACP-Wiring-Lab-Setup-<version>.exe     installer (build/setup.nsi): no admin rights, shortcuts on the desktop
//                                                and in the Start menu, removable in Settings > Apps
//   dist/FACP-Wiring-Lab-Portable-<version>.exe  one exe, nothing installed (this one is on the download page)
// Needs, in fire-alarm/desktop: `npm install`, and NSIS's makensis (Linux: apt install nsis; Windows: install NSIS
// and set MAKENSIS to makensis.exe if it is not on the PATH). No Wine needed.
// Usage:
//   node build.js            Setup + Portable exe (the version is "version" in package.json)
//   node build.js --prepare  only copy the app into app/ (for `npx electron .` and the tests)
//   node build.js --linux    an unpacked Linux build in dist/linux-unpacked (to try the program on Linux)
//   node build.js --publish  put the built portable exe on the download page: <repo>/downloads/ (GitHub Pages) gets the
//                            exe, index.html (from build/download.html) and facp-wiring-lab.json, which the program's
//                            update check reads; older exe files there are removed. Then commit and push downloads/.
// Run `node ../tests/tools/sync.js` first when wiring.html changed, so facp-offline.html is current.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), {spawnSync} = require('child_process');
const HERE = __dirname, SRC = path.join(HERE, '..', 'facp-offline.html'), DIST = path.join(HERE, 'dist');

function prepare() {
  fs.mkdirSync(path.join(HERE, 'app'), {recursive:true});
  fs.copyFileSync(SRC, path.join(HERE, 'app', 'index.html'));
}
module.exports = {prepare};

const GITHUB_MAX = 100 * 1048576;   // GitHub refuses files of 100 MB and more
function publish(version) {
  const exe = `FACP-Wiring-Lab-Portable-${version}.exe`, src = path.join(DIST, exe), out = path.join(HERE, '..', '..', 'downloads');
  if (!fs.existsSync(src)) throw new Error(`dist/${exe} is not built yet: run node build.js first`);
  const buf = fs.readFileSync(src), size = buf.length, sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  if (size >= GITHUB_MAX) throw new Error(`${exe} is ${(size / 1048576).toFixed(1)} MB: GitHub takes files under 100 MB only`);
  fs.mkdirSync(out, {recursive:true});
  for (const f of fs.readdirSync(out)) if (/^FACP-Wiring-Lab-.*\.exe$/i.test(f) && f !== exe) fs.rmSync(path.join(out, f));
  fs.copyFileSync(src, path.join(out, exe));
  const now = new Date(), date = now.toISOString().slice(0, 10);
  fs.writeFileSync(path.join(out, 'facp-wiring-lab.json'), JSON.stringify({version, file:exe, size, sha256, date}, null, 2) + '\n');
  const th = now.toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'numeric'});
  const page = fs.readFileSync(path.join(HERE, 'build', 'download.html'), 'utf8').replace(/{{VERSION}}/g, version).replace(/{{FILE}}/g, exe)
    .replace(/{{SIZE}}/g, `${Math.round(size / 1048576)} MB`).replace(/{{SHA256}}/g, sha256).replace(/{{DATE}}/g, th);
  fs.writeFileSync(path.join(out, 'index.html'), page);
  console.log(`downloads/ updated: ${exe} (${(size / 1048576).toFixed(1)} MB), index.html, facp-wiring-lab.json (version ${version})`);
}

function makeSetup(version) {
  const out = path.join(DIST, `FACP-Wiring-Lab-Setup-${version}.exe`), mk = process.env.MAKENSIS || 'makensis';
  console.log('  • building installer with NSIS (takes a few minutes: maximum compression)');
  const r = spawnSync(mk, ['-V2', `-DVERSION=${version}`, `-DSRC=${path.join(DIST, 'win-unpacked')}`, `-DOUTFILE=${out}`, path.join(HERE, 'build', 'setup.nsi')], {stdio:'inherit'});
  if (r.error) throw new Error(`makensis not found (${r.error.code}): install NSIS (Linux: apt install nsis) or set MAKENSIS`);
  if (r.status !== 0) throw new Error('makensis failed');
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--publish')) { try { publish(require('./package.json').version); process.exit(0); } catch (e) { console.error(e.message); process.exit(1); } }
  prepare();
  if (process.argv.includes('--prepare')) { console.log('app/index.html updated from facp-offline.html'); process.exit(0); }
  const builder = require('electron-builder'), {version} = require('./package.json');
  const linux = process.argv.includes('--linux');
  // a clean dist: no exe of an older version left next to the new ones
  if (!linux) fs.rmSync(DIST, {recursive:true, force:true});
  const targets = linux ? builder.Platform.LINUX.createTarget(['dir'], builder.Arch.x64)
    : builder.Platform.WINDOWS.createTarget(['portable'], builder.Arch.x64);
  builder.build({targets, projectDir:HERE, publish:'never'})
    .then(files => {
      if (!linux) files = [makeSetup(version), ...files];
      console.log('\nbuilt:');
      for (const f of files.filter(f => /\.exe$/i.test(f) || linux)) {
        const st = fs.statSync(f);
        const sha = st.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : '';
        console.log(`  ${path.relative(HERE, f)}  ${st.isFile() ? (st.size / 1048576).toFixed(1) + ' MB' : ''}  ${sha && 'SHA-256 ' + sha}`);
      }
    })
    .catch(e => { console.error(e && e.message || e); process.exit(1); });
}
