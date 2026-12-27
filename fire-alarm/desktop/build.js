#!/usr/bin/env node
// Builds FACP Wiring Lab for Windows (x64) from the offline copy of the app (../facp-offline.html):
//   dist/FACP-Wiring-Lab-Setup-<version>.exe     installer (build/setup.nsi): no admin rights, shortcuts on the desktop
//                                                and in the Start menu, removable in Settings > Apps
//   dist/FACP-Wiring-Lab-Portable-<version>.exe  one exe, nothing installed, work kept in a folder next to it
// Needs, in fire-alarm/desktop: `npm install`, and NSIS's makensis (Linux: apt install nsis; Windows: install NSIS
// and set MAKENSIS to makensis.exe if it is not on the PATH). No Wine needed.
// Usage:
//   node build.js            Setup + Portable exe (the version is "version" in package.json)
//   node build.js --prepare  only copy the app into app/ (for `npx electron .` and the tests)
//   node build.js --linux    an unpacked Linux build in dist/linux-unpacked (to try the program on Linux)
// Run `node ../tests/tools/sync.js` first when wiring.html changed, so facp-offline.html is current.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), {spawnSync} = require('child_process');
const HERE = __dirname, SRC = path.join(HERE, '..', 'facp-offline.html'), DIST = path.join(HERE, 'dist');

function prepare() {
  fs.mkdirSync(path.join(HERE, 'app'), {recursive:true});
  fs.copyFileSync(SRC, path.join(HERE, 'app', 'index.html'));
}
module.exports = {prepare};

function makeSetup(version) {
  const out = path.join(DIST, `FACP-Wiring-Lab-Setup-${version}.exe`), mk = process.env.MAKENSIS || 'makensis';
  console.log('  • building installer with NSIS (takes a few minutes: maximum compression)');
  const r = spawnSync(mk, ['-V2', `-DVERSION=${version}`, `-DSRC=${path.join(DIST, 'win-unpacked')}`, `-DOUTFILE=${out}`, path.join(HERE, 'build', 'setup.nsi')], {stdio:'inherit'});
  if (r.error) throw new Error(`makensis not found (${r.error.code}): install NSIS (Linux: apt install nsis) or set MAKENSIS`);
  if (r.status !== 0) throw new Error('makensis failed');
  return out;
}

if (require.main === module) {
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
