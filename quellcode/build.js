// Baut aus dem Quellcode die fertige Datei ../index.html
// Vorher einmal: npm install
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const here = __dirname;
const read = (p) => fs.readFileSync(path.join(here, p), 'utf8');
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');

const peer = safe(read('node_modules/peerjs/dist/peerjs.min.js').replace(/\/\/# sourceMappingURL=.*$/m, ''));
const game = read('game.js');
const board3d = safe(esbuild.buildSync({
  entryPoints: [path.join(here, 'board3d.js')],
  bundle: true, minify: process.env.MINIFY !== '0', format: 'iife', globalName: 'Board3D',
  target: ['es2020', 'safari15'], write: false, legalComments: 'eof',
}).outputFiles[0].text);

let html = read('template.html')
  .replace('/*PEERJS*/', () => peer)
  .replace('/*GAME*/', () => game)
  .replace('/*BOARD3D*/', () => board3d);
// Versionskennung aus dem Inhalt: die Seite vergleicht sie mit version.json und lädt bei Bedarf frisch
const build = require('crypto').createHash('sha256').update(html).digest('hex').slice(0, 12);
html = html.replace('/*BUILDID*/', build);
const out = process.argv[2] || path.join(here, '..', 'index.html');
fs.writeFileSync(out, html);
fs.writeFileSync(path.join(path.dirname(out), 'version.json'), JSON.stringify({ v: build }) + '\n');
console.log('ok', out, Math.round(html.length / 1024) + ' KB (3D-Teil ' + Math.round(board3d.length / 1024) + ' KB)');
