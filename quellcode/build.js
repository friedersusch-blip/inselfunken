const fs=require('fs');
let t=fs.readFileSync('src/template.html','utf8');
const pj=fs.readFileSync('node_modules/peerjs/dist/peerjs.min.js','utf8').replace(/\/\/# sourceMappingURL=.*$/m,'').replace(/<\/script/gi,'<\\/script');
const g=fs.readFileSync('src/game.js','utf8');
t=t.replace('/*PEERJS*/',()=>pj).replace('/*GAME*/',()=>g);
fs.writeFileSync('dist/inselfunken.html',t);
console.log('ok',t.length);
