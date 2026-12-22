"use strict"
const Inspector = (() => {
  const Engine = typeof module === 'undefined' ? Atlas : require('./compiler')

  // Stack signatures must agree at joins. A slot is readable only when
  // assigned on every incoming path. BigInt stores one bit per slot.
  function verify({code, names, types = []}) {
    const states = new Map(), work = [], edges = new Set()
    const slots = names.map((_, i) => types[i])
    let maxStack = 0
    function merge(i, stack, defined) {
      if (!Number.isInteger(i) || i < 0 || i >= code.length) throw Error('invalid jump to '+i)
      const old = states.get(i)
      if (old) {
        if (old.stack !== stack) throw Error('inconsistent stack at '+i)
        defined &= old.defined
        if (defined === old.defined) return
      }
      states.set(i, {stack, defined})
      work.push(i)
    }
    merge(0, '', 0n)
    while (work.length) {
      const i = work.pop(), {op, arg} = code[i]
      let {stack, defined} = states.get(i)
      const fail = msg => { throw Error('instruction '+i+': '+msg) }
      function pop(wanted) {
        if (!stack.length) fail('stack underflow')
        const type = stack.at(-1)
        if (wanted && wanted !== type) fail('operand type mismatch')
        stack = stack.slice(0,-1)
        return type
      }
      switch (op) {
        case 'PUSH':
          if (typeof arg === 'boolean') stack += 'B'
          else if (Number.isSafeInteger(arg)) stack += 'I'
          else fail('invalid literal')
          break
        case 'STORE': case 'LOAD': {
          if (!Number.isInteger(arg) || arg < 0 || arg >= names.length) fail('invalid local')
          const bit = 1n << BigInt(arg)
          if (op === 'STORE') {
            const type = pop() === 'B' ? 'bool' : 'int'
            if (slots[arg] !== undefined && slots[arg] !== type) fail('local type mismatch')
            slots[arg] = type
            defined |= bit
          } else {
            if (!(defined & bit)) fail('uninitialized local')
            stack += slots[arg] === 'bool' ? 'B' : 'I'
          }
          break
        }
        case 'BINARY':
          if (['==','!='].includes(arg)) { pop(pop()); stack += 'B' }
          else {
            if (!['+','-','*','/','%','<','>','<=','>='].includes(arg)) fail('unknown binary operator')
            pop('I'); pop('I')
            stack += ['<','>','<=','>='].includes(arg) ? 'B' : 'I'
          }
          break
        case 'UNARY':
          if (!['neg','!'].includes(arg)) fail('unknown unary operator')
          if (!stack.length) fail('stack underflow')
          if (stack.at(-1) !== (arg === 'neg' ? 'I' : 'B')) fail('operand type mismatch')
          break
        case 'PRINT': pop(); break
        case 'JZ': pop('B'); break
        case 'JMP': break
        case 'HALT':
          if (stack.length) fail('dirty stack')
          continue
        default: fail('unknown opcode')
      }
      maxStack = Math.max(maxStack, stack.length)
      for (const dest of op === 'JZ' ? [i+1,arg] : op === 'JMP' ? [arg] : [i+1]) {
        edges.add(i+' -> '+dest)
        merge(dest,stack,defined)
      }
    }
    return {maxStack, edges:[...edges], unreachable:code.flatMap((_,i)=>states.has(i)?[]:[i]),
      instructions:code.map(({op,line},i)=>({i,line,op,stack:states.get(i)?.stack,
        height:states.get(i)?.stack.length}))}
  }

  class Debugger extends Engine.VM {
    constructor(program, limit=100000) {
      super(program,limit)
      this.report = verify(program)
      this.visits = new Uint32Array(program.code.length)
      this.taken = new Map()
      this.history = []
    }
    step() {
      if (this.halted) return
      const {ip, stack, locals, output} = this
      const {op,arg} = this.program.code[ip]
      const consumed = op === 'BINARY' ? 2 : ['JZ','STORE','UNARY','PRINT'].includes(op) ? 1 : 0
      const change = {ip, base:stack.length-consumed, args:stack.slice(stack.length-consumed),
        output:output.length, size:locals.length, slot:op==='STORE'?arg:null, prior:locals[arg],
        existed:Object.hasOwn(locals,arg)}
      try { super.step() } catch (error) {
        this.restore(change)
        throw error
      }
      this.visits[ip]++
      if (!this.halted) {
        change.edge = ip+' -> '+this.ip
        this.taken.set(change.edge,(this.taken.get(change.edge)||0)+1)
      }
      this.history.push(change)
    }
    restore(change) {
      this.ip = change.ip
      this.steps--
      this.halted = false
      this.stack.length = change.base
      this.stack.push(...change.args)
      this.output.length = change.output
      if (change.slot !== null) {
        if (change.existed) this.locals[change.slot] = change.prior
        else delete this.locals[change.slot]
        this.locals.length = change.size
      }
    }
    back() {
      const change = this.history.pop()
      if (!change) return
      this.restore(change)
      this.visits[change.ip]--
      if (change.edge) {
        const count = this.taken.get(change.edge)
        if (count === 1) this.taken.delete(change.edge)
        else this.taken.set(change.edge,count-1)
      }
    }
    coverage() {
      const missing = this.report.edges.filter(edge=>!this.taken.has(edge))
      return {visited:this.taken.size, possible:this.report.edges.length, missing}
    }
  }
  return {verify, Debugger}
})()
if (typeof module !== 'undefined') module.exports = Inspector
