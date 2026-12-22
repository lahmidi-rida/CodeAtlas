# What can be checked before execution?

Run `node study.js` to check malformed bytecode fixtures and trace factorial with constant folding enabled and disabled. Use `node study.js factorial.atlas` with another trusted source file to repeat the experiment. This command executes the program after verification.

## Method

[The verifier](analysis.js) starts at instruction zero. A worklist propagates an ordered type signature and a bit set of initialized slots. At a join the signatures must match and a slot must be initialized on every incoming path. If a later path removes a slot, the verifier revisits downstream instructions. Both successors of a conditional jump are explored, even if its input is a constant. Unreachable instructions are reported separately.

The debugger counts actual transfers between instruction addresses. Two outcomes with the same destination count as one edge. HALT contributes an instruction visit and no outgoing edge.

## Recorded results

| Factorial | Steps | Maximum stack depth | Observed edges | Output |
| --- | ---: | ---: | ---: | ---: |
| Folding on | 76 | 2 | 20/20 | 720 |
| Folding off | 76 | 2 | 20/20 | 720 |

Factorial contains no foldable operator applied solely to literals. Its loop eventually visits both outcomes. For a contrasting case, the editor's Branch coverage example executes only one side of a conditional.

[Recorded trace summary](study.json) and [tests](test_debug.js) cover these implementation properties. The analysis checks reachable instructions, makes no termination guarantee and cannot rule out overflow or division by zero. A future experiment could track integer ranges and compare predicted faults against generated programs.
