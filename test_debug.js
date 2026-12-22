const assert = require('node:assert/strict')
const {compile,VM} = require('./compiler')
const {verify,Debugger} = require('./analysis')
const fs = require('node:fs')

function malformed(error,...ops) {
  const code = ops.map(([op,arg])=>({op,arg}))
  assert.throws(()=>verify({code,names:['x'],types:['int']}),error)
}
malformed(/type/,['PUSH',1],['JZ',2],['HALT'])
malformed(/type/,['PUSH',true],['PUSH',1],['BINARY','+'],['HALT'])
malformed(/type/,['PUSH',true],['PUSH',1],['BINARY','=='],['HALT'])
malformed(/type/,['PUSH',1],['UNARY','!'],['HALT'])
malformed(/type/,['PUSH',false],['STORE',0],['HALT'])
malformed(/inconsistent/,['PUSH',true],['JZ',4],['PUSH',true],['JMP',5],
  ['PUSH',3],['PRINT'],['HALT'])
malformed(/invalid literal/,['PUSH',1.5],['PRINT'],['HALT'])
malformed(/unknown binary/,['PUSH',1],['PUSH',2],['BINARY','bad'])
malformed(/uninitialized/,['PUSH',true],['JZ',5],['JMP',7],['HALT'],['HALT'],
  ['PUSH',7],['STORE',0],['LOAD',0],['PRINT'],['HALT'])

function state(vm) {
  return {ip:vm.ip,stack:vm.stack.slice(),output:vm.output.slice(),locals:vm.locals.slice(),
    steps:vm.steps,halted:vm.halted,visits:[...vm.visits],taken:[...vm.taken]}
}
function roundTrip(source,opt) {
  const program = compile(source,opt)
  const vm = new Debugger(program)
  const history = []
  while(!vm.halted) {
    history.push(state(vm))
    vm.step()
  }
  assert.deepEqual(vm.output,new VM(program).run())
  const end=state(vm)
  while(history.length) {
    vm.back()
    assert.deepEqual(state(vm),history.pop())
  }
  vm.back()
  vm.run()
  assert.deepEqual(state(vm),end)
  return vm
}
const factorial=fs.readFileSync('factorial.atlas','utf8')
for(const opt of [true,false]) {
  const vm=roundTrip(factorial,opt)
  assert.deepEqual(vm.coverage(),{visited:20,possible:20,missing:[]})
  assert.equal(vm.steps,76)
  for(let i=0;i<50;i++) {
    const branch=roundTrip('let x:int='+i+'; if (x>25){let y:int=-x;print y;}else{let z:bool=!(x==3);print z;} print (4+3)*x;',opt)
    assert(branch.coverage().missing.length>0)
  }
}
for(const [source,limit,error] of [['print 1/0;',100,/zero/],['while(true){}',7,/budget/],
    ['print 9007199254740991+1;',100,/overflow/]]) {
  const vm=new Debugger(compile(source),limit)
  assert.throws(()=>vm.run(),error)
  const before=state(vm)
  assert.throws(()=>vm.step(),error)
  assert.deepEqual(state(vm),before)
  vm.back()
  vm.step()
  assert.deepEqual(state(vm),before)
}
console.log('Typed verification, 102 rewind/replay runs and fault recovery passed')
