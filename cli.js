const fs=require('node:fs'),{compile}=require('./compiler')
const {Debugger}=require('./analysis')
try{
  const p=compile(fs.readFileSync(process.argv[2],'utf8'),!process.argv.includes('--no-opt'))
  if(process.argv.includes('--bytecode'))console.table(p.code)
  if(process.argv.includes('--ast'))console.log(JSON.stringify(p.ast,null,2))
  const vm=new Debugger(p)
  for(const value of vm.run())console.log(value)
  if(process.argv.includes('--coverage')) console.log(JSON.stringify(vm.coverage(),null,2))
}catch(error){console.error(error.message);process.exitCode=1}
