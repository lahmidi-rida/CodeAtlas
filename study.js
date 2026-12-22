// Structural bytecode verification by forward data-flow analysis.
const {compile} = require('./compiler')
const assert = require('node:assert/strict')
const fs = require('node:fs')

const {verify,Debugger} = require('./analysis')
module.exports={verify}
if(require.main===module) {
  const check=(...ops)=>verify({names:['x'],code:ops.map(([op,arg])=>({op,arg}))})
  assert.throws(()=>check(['PRINT']),/underflow/)
  assert.throws(()=>check(['JMP',9]),/jump/)
  assert.throws(()=>check(['PUSH',true],['JZ',4],['PUSH',1],['STORE',0],['LOAD',0],['PRINT'],['HALT']),/uninitialized/)
  assert.throws(()=>check(['PUSH',1],['JMP',0]),/inconsistent/)
  assert.deepEqual(check(['JMP',2],['PRINT'],['HALT']).unreachable,[1])
  const source=fs.readFileSync(process.argv[2]||'factorial.atlas','utf8')
  console.log(JSON.stringify([true,false].map(opt=>{
    const vm=new Debugger(compile(source,opt))
    vm.run()
    return {optimized:opt,steps:vm.steps,coverage:vm.coverage(),...vm.report}
  }),null,2))
}
