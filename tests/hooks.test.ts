// React's rules of hooks, checked by reading the source: a component calls the same hooks, in the same order, every
// time it is drawn. A hook after an early return, or inside a condition, a loop or a callback, is called on some draws
// and not on others, and React then stops drawing: the screen goes blank. That happened on 2026-12-03 (decision 126):
// a useState for the special-attack builder, put below the character screen's asking view, blanked the screen on the
// way to every proposed or empty sheet. No test drew that screen twice, so all of them passed; this one reads every
// component and hook in src instead, with the parser Vite itself uses.
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';

/** A node of the syntax tree (ESTree, with TypeScript's own nodes), as far as this check needs one. */
interface Node { type: string; start: number; end: number; [key: string]: unknown }
interface Slip { line: number; owner: string; hook: string; why: string }

const HOOK = /^use[A-Z0-9]/;
/** Who may call hooks: a component (a capital first letter) or a hook of its own (use…). */
const OWNER = /^(?:[A-Z]|use[A-Z0-9])/;
/** What a component can be wrapped in and keep its name. */
const WRAPPERS = new Set(['memo', 'forwardRef']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']);

const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && typeof (v as Node).type === 'string';
const kids = (n: Node): Node[] => Object.entries(n).flatMap(([k, v]) => (k === 'parent' ? [] : Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));
const nameIn = (n: unknown): string => (isNode(n) && n.type === 'Identifier' ? String(n.name) : '');

/** The name a call goes by: f(), or the last part of a.b.f(). */
function calleeName(call: Node): string {
  const callee = call.callee as Node;
  return callee.type === 'MemberExpression' && !callee.computed ? nameIn(callee.property) : nameIn(callee);
}

/** The hook a call is, by its name (useState, React.useMemo, useApp), or null. */
function hookOf(call: Node): string | null {
  const callee = call.callee as Node;
  const name = callee.type === 'Identifier' ? nameIn(callee)
    : callee.type === 'MemberExpression' && !callee.computed && nameIn(callee.object) === 'React' ? nameIn(callee.property) : '';
  return HOOK.test(name) ? name : null;
}

/** The name a function goes by: its own, or that of the variable it is given to, through memo or forwardRef. */
function nameOf(fn: Node, above: Node[]): string | null {
  if (fn.type !== 'ArrowFunctionExpression' && nameIn(fn.id)) return nameIn(fn.id);
  let i = above.length - 1;
  while (i >= 0 && above[i]!.type === 'CallExpression' && WRAPPERS.has(calleeName(above[i]!))) i -= 1;
  const at = above[i];
  return at?.type === 'VariableDeclarator' && nameIn(at.id) ? nameIn(at.id) : null;
}

/** Whether `at` makes running `child` (one of its parts) depend on something: a condition, a loop, a try. */
function conditionOf(at: Node, child: Node): string | null {
  if ((at.type === 'IfStatement' || at.type === 'ConditionalExpression') && child !== at.test) return 'inside a condition';
  if (at.type === 'LogicalExpression' && child === at.right) return 'inside a condition';
  if (at.type === 'AssignmentExpression' && ['&&=', '||=', '??='].includes(String(at.operator)) && child === at.right) return 'inside a condition';
  if (at.type === 'SwitchCase') return 'inside a condition';
  if (LOOPS.has(at.type)) return 'inside a loop';
  if (at.type === 'TryStatement' || at.type === 'CatchClause') return 'inside a try';
  return null;
}

/** Whether a statement can return from the function it is in (a return in a function of its own is that function's). */
const returnsIn = (n: Node): boolean => n.type === 'ReturnStatement' || (!FUNCTIONS.has(n.type) && kids(n).some(returnsIn));

/** Why a hook call breaks the rules, or null when it is called on every draw, in the same place. `up` is what holds it, outermost first. */
function whyNot(call: Node, up: Node[]): { owner: string; why: string } | null {
  let child = call;
  let why: string | null = null;
  let i = up.length - 1;
  for (; i >= 0 && !FUNCTIONS.has(up[i]!.type); i -= 1) {
    why ??= conditionOf(up[i]!, child);
    child = up[i]!;
  }
  if (i < 0) return { owner: '(module)', why: 'outside any component or hook' };
  const fn = up[i]!;
  const owner = nameOf(fn, up.slice(0, i));
  if (!owner || !OWNER.test(owner)) return { owner: owner ?? '(a function)', why: 'inside a function that is neither a component nor a hook' };
  if (why) return { owner, why };
  const body = fn.body as Node;
  if (body.type === 'BlockStatement') {
    for (const s of body.body as Node[]) {
      if (s.start <= call.start && call.end <= s.end) break;
      if (returnsIn(s)) return { owner, why: 'after an early return' };
    }
  }
  return null;
}

/** Every hook call in a file that breaks the rules, how many hook calls there were, and what could not be read. */
function slipsIn(file: string, text: string): { slips: Slip[]; hooks: number; errors: string[] } {
  const parsed = parseSync(file, text, { preserveParens: false });
  const slips: Slip[] = [];
  let hooks = 0;
  const walk = (n: Node, up: Node[]): void => {
    const hook = n.type === 'CallExpression' ? hookOf(n) : null;
    if (hook) {
      hooks += 1;
      const bad = whyNot(n, up);
      if (bad) slips.push({ line: text.slice(0, n.start).split('\n').length, hook, ...bad });
    }
    up.push(n);
    for (const k of kids(n)) walk(k, up);
    up.pop();
  };
  walk(parsed.program as unknown as Node, []);
  return { slips: slips.sort((a, b) => a.line - b.line), hooks, errors: parsed.errors.map((e: { message: string }) => `${file}: ${e.message}`) };
}

/** Every source file of the app and the game as text, by its path from here. */
const SOURCES = import.meta.glob('../src/**/*.{ts,tsx}', { query: '?raw', eager: true, import: 'default' }) as Record<string, string>;

describe('the rules of hooks', () => {
  it('are broken by a hook after an early return, in a condition, a loop or a callback, and kept otherwise', () => {
    const sample = `// It’s a sample — never drawn.
function Screen({ ready }: { ready: boolean }) {
  const [a] = useState(0);
  if (!ready) return null;
  const [b] = useState<number>(1);
  return <div>{a}{b}</div>;
}
function Other({ list }: { list: number[] }) {
  if (list.length) useEffect(() => {});
  for (const x of list) useMemo(() => x, [x]);
  const f = () => useRef(null);
  const g = list.length > 0 && useCallback(() => {}, []);
  return <i>{String(f === g)}</i>;
}
function useOwn(on: boolean) { return on ? useState(0) : null; }
function helper() { return useState(0); }
const Wrapped = memo(function () { const id = React.useId(); return <p id={id} />; });
function Fine({ ready }: { ready: boolean }) {
  const [a] = useState(0);
  useEffect(() => { if (a) return; }, [a]);
  const b = useMemo(() => (a as number) + 1, [a]);
  if (!ready) return null;
  const list = [a, b].map((x) => x * 2);
  return <b>{list.join()}</b>;
}`;
    const { slips, hooks, errors } = slipsIn('sample.tsx', sample);
    expect(errors).toEqual([]);
    expect(slips.map((s) => `${s.line} ${s.owner}: ${s.hook} ${s.why}`)).toEqual([
      '5 Screen: useState after an early return',
      '9 Other: useEffect inside a condition',
      '10 Other: useMemo inside a loop',
      '11 f: useRef inside a function that is neither a component nor a hook',
      '12 Other: useCallback inside a condition',
      '15 useOwn: useState inside a condition',
      '16 helper: useState inside a function that is neither a component nor a hook',
    ]);
    expect(hooks).toBe(12);
  });

  it('hold in every component and hook of the app', () => {
    let hooks = 0;
    const slips: string[] = [];
    const errors: string[] = [];
    for (const [path, code] of Object.entries(SOURCES)) {
      const name = path.replace('../', '');
      const found = slipsIn(name, code);
      hooks += found.hooks;
      errors.push(...found.errors);
      slips.push(...found.slips.map((s) => `${name}:${s.line} ${s.owner}: ${s.hook} ${s.why}`));
    }
    expect(errors).toEqual([]);
    expect(slips).toEqual([]);
    // It read the screens: the character screen alone calls about forty hooks.
    expect(hooks).toBeGreaterThan(100);
  });
});
