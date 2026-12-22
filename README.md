# CodeAtlas

**Experiment** · [Can the compiler detect unsafe stack operations before execution?](STUDY.md) · [Recorded results](study.json)

An original typed language, bytecode compiler and stack virtual machine written in JavaScript. Open **index.html** for the offline editor. Run factorial, step through Fibonacci or inspect a type error. Editing resets the machine.

## Debug a branch

1. Open index.html locally, select **Branch coverage**, then select **Execution map**.
2. Click **Run**. The console prints 7. Amber rows belong to the branch that did not run. The verifier still checks both sides.
3. Change 7 to 3 and run again. The other branch now prints 0. Each edit starts a fresh trace.
4. Click **Back** twice to undo HALT and PRINT. Step forward to restore output. On a runtime error the inspector stays at the failing instruction.

The map shows the incoming stack signature (I for integer, B for boolean), visit counts and outgoing destinations. The strip counts distinct executed edges against all structurally reachable edges. A loop can execute many times without increasing that fraction. Coverage cannot prove program correctness.

## Run from a terminal

Use Node.js 20 or later. There are no package dependencies.

```sh
node cli.js factorial.atlas --bytecode
node cli.js factorial.atlas --no-opt --ast
node cli.js factorial.atlas --coverage
node test.js
node test_debug.js
node study.js
node build.js
```

The last command regenerates the standalone editor. Save .atlas downloads the source currently in the editor.

## Language

```
let x: int = 4;
let enabled: bool = true;
while (x > 0) {
  if (enabled) { print x * (2 + 3); }
  x = x - 1;
}
```

- Declarations require a type and initializer. Assignment preserves type. Braces introduce lexical scopes. Shadowing outer variables is allowed.
- Integers are limited to JavaScript's safe integer range. Division truncates toward zero. Remainder follows the dividend's sign. Booleans are distinct from integers.
- Operators from lowest to highest precedence are equality, ordered comparisons, addition and subtraction, multiplication, division and remainder, then unary minus and logical negation. Parentheses override precedence.
- Statements include declaration, assignment, print, if with optional else, and while. Comments start with //. No functions, arrays, strings or native calls are implemented.

## Compiler design

The lexer records line and column positions. Precedence climbing builds the expression tree. Code generation uses a stack of symbol tables, assigns local slots, checks operand types and backpatches jumps. Constant folding replaces pure literal subtrees with one PUSH. Failing expressions such as division by zero remain in the bytecode, preserving behavior inside unreachable branches.

The VM has an instruction pointer, operand stack, local slots and an output buffer. JZ pops a condition. JMP changes the instruction pointer. Each run is limited to 100,000 instructions and 1,000 printed values. The compiler does not evaluate user source as JavaScript. It is a teaching implementation, not a hardened sandbox.

## Verification and replay

[analysis.js](analysis.js) checks compiler output before the CLI and studio execute it. The verifier propagates stack types and initialized slots through branch joins. The low-level VM remains available for direct comparisons. Backward stepping records consumed operands, the previous local value, output length and traversed edge. History grows with executed instructions up to the VM budget. Loops with many steps use more memory than the basic VM.

[Debugger tests](test_debug.js) compare complete machine state at every backward step across 102 runs (factorial and 50 variations of one branching program, each with folding on and off). They also cover malformed bytecode and rollback on arithmetic and budget failures. GitHub Actions rebuilds the editor and report, checks both against the committed files, and runs Chromium at desktop and mobile widths. Only these browser tests require Playwright.

## Experiment

Compare the constant folding example with the optimizer enabled and disabled. The expression (3+7)*(8-4) compiles to one PUSH instead of seven expression instructions. The factorial example prints 720. Tests include 200 optimized versus unoptimized comparisons, lexical shadowing, branching, loops, precedence, diagnostics and runtime limits. The 200 variations exercise one generated program family, not exhaustive compiler correctness.
