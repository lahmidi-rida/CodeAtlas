const fs=require('node:fs')
const read=f=>fs.readFileSync(f,'utf8')
fs.writeFileSync('index.html',read('studio.html').replace('/*ENGINE*/',()=>read('compiler.js')+'\n;\n'+read('analysis.js')).replace('/*EXAMPLE*/',()=>JSON.stringify(read('factorial.atlas'))))
