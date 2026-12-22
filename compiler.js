"use strict";
const Atlas=(()=>{
function lex(source){
  const tokens=[]
  if(source.length>50000)throw Error("Source exceeds 50,000 characters")
  const pattern=/\s+|\/\/[^\n]*|[a-zA-Z_]\w*|\d+|==|!=|<=|>=|[+\-*/%<>=!(){};:]/y
  let pos=0,line=1,col=1
  while(pos<source.length){
    pattern.lastIndex=pos
    const match=pattern.exec(source)
    if(!match)throw Error(line+":"+col+" Unexpected character "+source[pos])
    const value=match[0]
    if(!/^\s|^\/\//.test(value))tokens.push({value,line,col})
    for(const c of value){if(c==="\n"){line++;col=1}else col++}
    pos+=value.length
  }
  tokens.push({value:"<end>",line,col})
  return tokens
}
const prec={"==":1,"!=":1,"<":2,">":2,"<=":2,">=":2,"+":3,"-":3,"*":4,"/":4,"%":4}
const reserved=["if","else","while","print","let","true","false","int","bool"]
function fail(t,msg){throw Error(t.line+":"+t.col+" "+msg)}
function parse(tokens){
  let cursor=0
  const peek=()=>tokens[cursor], at=s=>peek().value===s
  function take(s){
    const token=peek()
    if(s!==undefined&&!at(s))fail(token,"Expected "+s+", got "+token.value)
    if(at("<end>"))fail(token,"Unexpected end of program")
    cursor++
    return token
  }
  function name(){
    const t=take()
    if(!/^[a-zA-Z_]/.test(t.value)||reserved.includes(t.value))fail(t,"Expected identifier")
    return t
  }
  function expr(min=1){
    const token=peek(),op=token.value
    let left
    if(at("(")){take();left=expr();take(")")}
    else if(at("-")||at("!")){take();left={kind:"unary",op,token,arg:expr(5)}}
    else if(/^\d+$/.test(op)||at("true")||at("false")){
      take()
      const value=/^\d+$/.test(op)?Number(op):op==="true"
      if(typeof value==="number"&&!Number.isSafeInteger(value))fail(token,"Integer overflow")
      left={kind:"literal",value,token}
    }else left={kind:"variable",token:name()}
    while(Object.hasOwn(prec,peek().value)&&prec[peek().value]>=min){
      const token=take(),op=token.value
      left={kind:"binary",token,op,left,right:expr(prec[op]+1)}
    }
    return left
  }
  function block(){
    take("{")
    const list=[]
    while(!at("}"))list.push(statement())
    take("}")
    return list
  }
  function statement(){
    const token=peek(),kind=token.value
    if(at("if")||at("while")){
      take();take("(");const test=expr();take(")")
      const body=block()
      let other=[]
      if(kind==="if"&&at("else")){take();other=block()}
      return {kind,token,test,body,other}
    }
    if(at("print")){
      take();const value=expr();take(";")
      return {kind,token,value}
    }
    let type=null
    if(at("let"))take()
    const id=name()
    if(kind==="let"){
      take(":")
      if(!at("int")&&!at("bool"))fail(peek(),"Expected int or bool")
      type=take().value
    }
    take("=");const value=expr();take(";")
    return {kind:type?"let":"assign",id,type,value,token}
  }
  const ast=[]
  while(!at("<end>"))ast.push(statement())
  return ast
}
function calculate(op,a,b,t){
  if((op==="/"||op==="%")&&b===0)fail(t,"Division by zero")
  const value=({"+":()=>a+b,"-":()=>a-b,"*":()=>a*b,"/":()=>Math.trunc(a/b),
    "%":()=>a%b,"<":()=>a<b,">":()=>a>b,"<=":()=>a<=b,">=":()=>a>=b,
    "==":()=>a===b,"!=":()=>a!==b,neg:()=>-a,"!":()=>!a})[op]()
  if(typeof value==="number"&&!Number.isSafeInteger(value))fail(t,"Integer overflow")
  return value
}
function compile(source,optimize=true){
  const tokens=lex(source),ast=parse(tokens)
  const scopes=[],names=[],types=[],code=[]
  let folds=0
  function lookup(t){
    for(let i=scopes.length-1;i>=0;i--)if(scopes[i].has(t.value))return scopes[i].get(t.value)
    fail(t,"Unknown variable "+t.value)
  }
  function emit(op,arg,t){code.push({op,arg,line:t.line,col:t.col});return code.length-1}
  function expression(e){
    const start=code.length,t=e.token
    if(e.kind==="literal"){
      emit("PUSH",e.value,t)
      return {type:typeof e.value==="boolean"?"bool":"int",value:e.value}
    }
    if(e.kind==="variable"){
      const entry=lookup(t);emit("LOAD",entry.slot,t)
      return {type:entry.type}
    }
    const unary=e.kind==="unary",op=unary&&e.op==="-"?"neg":e.op
    const a=expression(unary?e.arg:e.left),b=unary?null:expression(e.right)
    const wanted=op==="!"?"bool":op==="=="||op==="!="?a.type:"int"
    if(a.type!==wanted||(b&&b.type!==wanted))fail(t,"Invalid operands for "+op)
    const type=["!","<",">","<=",">=","==","!="].includes(op)?"bool":"int"
    if(optimize&&a.value!==undefined&&(!b||b.value!==undefined)){
      // Keep failing operations in bytecode so unreachable branches stay harmless.
      let value
      try{value=calculate(op,a.value,b?.value,t)}catch{}
      if(value!==undefined){
        code.length=start;emit("PUSH",value,t);folds++
        return {type,value}
      }
    }
    emit(unary?"UNARY":"BINARY",op,t)
    return {type}
  }
  function statements(list){
    const locals=new Map()
    scopes.push(locals)
    for(const s of list){
      const t=s.token
      if(s.kind==="if"||s.kind==="while"){
        const top=code.length
        if(expression(s.test).type!=="bool")fail(t,"Condition must be bool")
        const branch=emit("JZ",null,t)
        statements(s.body)
        if(s.kind==="while")emit("JMP",top,t)
        if(s.other.length){
          const end=emit("JMP",null,t)
          code[branch].arg=code.length
          statements(s.other)
          code[end].arg=code.length
        }else code[branch].arg=code.length
        continue
      }
      const result=expression(s.value)
      if(s.kind==="print"){emit("PRINT",null,t);continue}
      let entry
      if(s.kind==="let"){
        if(locals.has(s.id.value))fail(s.id,"Duplicate declaration")
        entry={type:s.type,slot:names.length}
        names.push(s.id.value);types.push(s.type);locals.set(s.id.value,entry)
      }else entry=lookup(s.id)
      if(result.type!==entry.type)fail(t,"Expected "+entry.type+", got "+result.type)
      emit("STORE",entry.slot,t)
    }
    scopes.pop()
  }
  statements(ast)
  emit("HALT",null,tokens.at(-1))
  return {tokens,ast,code,names,types,folds}
}
class VM{
  constructor(program,limit=100000){
    this.program=program;this.limit=limit;this.steps=0;this.ip=0
    this.stack=[];this.locals=[];this.output=[];this.halted=false
  }
  step(){
    if(this.halted)return
    const ins=this.program.code[this.ip]
    if(++this.steps>this.limit)fail(ins,"Instruction budget exceeded")
    this.ip++
    const s=this.stack,a=ins.arg
    switch(ins.op){
      case "PUSH":s.push(a);break
      case "STORE":this.locals[a]=s.pop();break
      case "LOAD":s.push(this.locals[a]);break
      case "BINARY":{const b=s.pop();s.push(calculate(a,s.pop(),b,ins));break}
      case "UNARY":s.push(calculate(a,s.pop(),undefined,ins));break
      case "JZ":if(!s.pop())this.ip=a;break
      case "JMP":this.ip=a;break
      case "PRINT":if(this.output.length>=1000)fail(ins,"Output limit exceeded")
        this.output.push(s.pop());break
      case "HALT":this.halted=true;break
      default:fail(ins,"Unknown instruction")
    }
  }
  run(){while(!this.halted)this.step();return this.output}
}
return {lex,parse,compile,VM}
})()
if(typeof module!=="undefined")module.exports=Atlas
