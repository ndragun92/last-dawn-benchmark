// Functions for the graphics card that read and write storage buffers.
//
// three.js hands a function its buffers as pointers (`ptr<storage, …>`), and Firefox refuses every program that has such
// a function. So one that is made here says in just that way which buffers it takes, but is never handed them: when
// three.js puts a program together, the names that the buffers have in it are written into the function instead. Every
// function of a program knows those, so there is nothing to hand on, and what is worked out stays the same.

import { nodeObjects } from "three/tsl";
import { type CodeNode, FunctionCallNode, FunctionNode, type Node, type NodeBuilder } from "three/webgpu";
import type { Args } from "./gpu";

/** Code, or a function, and what it needs before it. */
type Code = CodeNode & { includes: Code[] };

/** An argument that is a buffer. It has to say how it is used: `read` or `read_write`. */
const BUFFER = /(\w+)\s*:\s*ptr<\s*storage\s*,[^()]*?,\s*read(?:_write)?\s*>\s*,?\s*/g;

/** The buffers a function takes. */
export const buffersOf = (code: string): string[] => [...code.matchAll(BUFFER)].map((m) => m[1] as string);

/** The code with its buffers no longer among its arguments but called what they are called in `names`. */
export function written(code: string, names: Readonly<Record<string, string>>): string {
  const bare = code.replace(BUFFER, "");
  // Chrome would take it, so nobody would see that Firefox doesn't.
  if (/ptr<\s*storage/.test(bare))
    throw new Error(`A function takes a buffer in a way that isn't known: ${bare}`);
  return Object.entries(names).reduce(
    (text, [buffer, name]) =>
      text
        // How long it is, is asked of a pointer.
        .replace(new RegExp(`\\barrayLength\\(\\s*${buffer}\\s*\\)`, "g"), `arrayLength(&${name})`)
        .replace(new RegExp(`(?<![\\w.])${buffer}(?!\\w)`, "g"), name),
    bare,
  );
}

/** All that was written of a function: a program that needs the same twice, whoever asks for it, has it once. */
const known = new WeakMap<Code, Code[]>();

/** A function, and all it needs, for a program where its buffers have these names. */
function named(code: Code, names: Record<string, string>): Code {
  const includes = code.includes.map((c) => named(c, names));
  const text = written(code.code, names);
  const same = (one: Code) => one.code === text && includes.every((c, i) => c === one.includes[i]);
  // Whatever reads no buffer is the same for all.
  if (same(code)) return code;
  const all = known.get(code) ?? [];
  known.set(code, all);
  const there = all.find(same);
  if (there) return there;
  const own = new (code.constructor as typeof CodeNode)(text, includes, code.language) as Code;
  all.push(own);
  return own;
}

class Call extends FunctionCallNode<Args> {
  generate(builder: NodeBuilder) {
    const code = this.functionNode as unknown as Code;
    const names: Record<string, string> = {};
    for (const buffer of buffersOf(code.code)) {
      const node = this.parameters[buffer];
      if (!node) throw new Error(`A function isn't told which buffer "${buffer}" is.`);
      names[buffer] = node.build(builder) as unknown as string;
    }
    const own = named(code, names) as unknown as FunctionNode<Args>;
    return new FunctionCallNode<Args>(own, this.parameters).generate(builder);
  }
}

/**
 * As three.js's own `wgslFn`, for functions with buffers among their arguments. What such a function needs before it
 * reads the same buffers by the same names: they aren't handed on to it. In one program a function always gets the same
 * buffers: with others it would be there twice under one name, which no browser takes.
 */
export function wgslFn(code: string, includes: CodeNode[] = []) {
  const node = new FunctionNode<Args>(code, includes, "wgsl");
  const call = (args: Args) => new Call(node, nodeObjects(args) as Args) as Node;
  // It can be what another one needs, too.
  return Object.assign(call, { node });
}
