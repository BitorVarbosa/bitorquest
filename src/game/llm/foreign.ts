// Words that slip into another alphabet (decision 114). A model that knows many languages sometimes
// writes the word a sentence needs in one of its others: "You зависит more on luck" (depends), "against
// you,她的 arm" (her). The meaning was right and the language came out wrong: a rare word, drawn by
// chance. The floor under each word's chance (openai.ts, FLOOR) keeps most of them from being drawn;
// this finds the ones that still are, and puts them back into the answer's language.
//
// The game is played in English or in Brazilian Portuguese, both written in the Latin alphabet, so a
// letter of any other alphabet in an answer is a slip, unless the game sent it itself: a name the world
// writes that way, a word the player typed. Each slip is shown to the same model in its sentence, and
// the model is asked only for the words to put in its place, so nothing else in the answer can change.
import { z } from 'zod';
import type { ModelInfo } from './models';
import type { LlmRequest, MessageParams } from './transport';

/** A letter of an alphabet other than the Latin one, with any marks on it. Digits, signs and punctuation belong to no alphabet. */
const OTHER = String.raw`(?:(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L}\p{M}*)`;
/** What may join the words of one slip. */
const JOIN = String.raw`[  '’-]+`;
/** A slip: a word in such letters, or several with only spaces, apostrophes or hyphens between them. */
const RUN = new RegExp(`${OTHER}+(?:${JOIN}${OTHER}+)*`, 'gu');
const ANY_OTHER = new RegExp(OTHER, 'u');
const LETTERS = /\p{L}/gu;

/** At most this many slips are mended in one answer: one with more is not a few slips. */
export const MAX_SLIPS = 12;
/** Past this share of an answer's letters, the answer was written in another language: another take mends that, not a word here and there. */
export const MOST = 0.2;
/** How far a slip's sentence is shown on each side of it, at most. */
const REACH = 200;

export interface Slip {
  /** Which of the texts it is in, and where. */
  at: number;
  start: number;
  end: number;
  run: string;
}

export interface Mend {
  slips: Slip[];
  /** The sentences the slips are in, each slip marked ⟦n: …⟧ with its number from 1, one sentence to a line. */
  lines: string[];
}

const letters = (s: string): number => s.match(LETTERS)?.length ?? 0;

/**
 * A slip the game itself sent the model (a name of the world, the player's own words) is not one, in
 * any case of its letters: `known` is what was sent, in small letters.
 */
function sent(run: string, known: string): boolean {
  const low = run.toLowerCase();
  return known.includes(low) || low.split(new RegExp(JOIN, 'u')).filter(Boolean).every((w) => known.includes(w));
}

/** The slips in some texts: runs of another alphabet that nothing the game sent contains. */
export function slipsIn(texts: readonly string[], material: string): Slip[] {
  const out: Slip[] = [];
  let known: string | null = null;
  texts.forEach((text, at) => {
    for (const m of text.matchAll(RUN)) {
      known ??= material.toLowerCase();
      if (!sent(m[0], known)) out.push({ at, start: m.index, end: m.index + m[0].length, run: m[0] });
    }
  });
  return out;
}

/** Where the sentence around a slip starts and ends: from the sentence end or line break before it to the next one after it, within REACH. */
function sentenceAround(text: string, start: number, end: number): [number, number] {
  const from = Math.max(0, start - REACH);
  const head = text.slice(from, start);
  const breaks = [...head.matchAll(/[.!?…]["”’)\]]*\s+|\n/g)];
  const last = breaks[breaks.length - 1];
  let a = from;
  if (last) a = from + last.index + last[0].length;
  else if (from > 0) a = from + head.indexOf(' ') + 1;
  const to = Math.min(text.length, end + REACH);
  const tail = text.slice(end, to);
  const stop = /[.!?…]["”’)\]]*(?=\s|$)|\n/.exec(tail);
  let b = to;
  if (stop) b = end + stop.index + (stop[0] === '\n' ? 0 : stop[0].length);
  else if (to < text.length && tail.lastIndexOf(' ') >= 0) b = end + tail.lastIndexOf(' ');
  return [a, b];
}

/**
 * The question that mends some texts, or null when there is nothing to mend: no slip, more than
 * MAX_SLIPS, or so much in other alphabets (MOST) that the answer was not written in its language at all.
 */
export function mendFor(texts: readonly string[], material: string): Mend | null {
  const slips = slipsIn(texts, material);
  if (!slips.length || slips.length > MAX_SLIPS) return null;
  const all = texts.reduce((n, t) => n + letters(t), 0);
  if (slips.reduce((n, s) => n + letters(s.run), 0) > all * MOST) return null;
  // Slips in the same sentence share its line.
  const groups: { at: number; a: number; b: number; marks: number[] }[] = [];
  slips.forEach((s, i) => {
    const [a, b] = sentenceAround(texts[s.at]!, s.start, s.end);
    const g = groups[groups.length - 1];
    if (g && g.at === s.at && a < g.b) {
      g.b = Math.max(g.b, b);
      g.marks.push(i);
    } else groups.push({ at: s.at, a, b, marks: [i] });
  });
  const lines = groups.map((g) => {
    let line = texts[g.at]!.slice(g.a, g.b);
    for (const i of [...g.marks].reverse()) {
      const s = slips[i]!;
      line = `${line.slice(0, s.start - g.a)}⟦${i + 1}: ${s.run}⟧${line.slice(s.end - g.a)}`;
    }
    return line.replace(/\s+/g, ' ').trim();
  });
  return { slips, lines };
}

/**
 * A word given for a slip, as it can be put in: without the marks, numbers or quotes a model may copy,
 * on one line, not much longer than the slip, and in the Latin alphabet unless it is the slip itself,
 * kept as it was. Null when it cannot be used.
 */
function usable(word: unknown, run: string): string | null {
  if (typeof word !== 'string') return null;
  const w = word.replace(/[⟦⟧]/g, '').replace(/^\s*\d+\s*[:.)]\s*/, '').trim().replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
  if (/[\r\n]/.test(w) || w.length > 30 + 4 * run.length) return null;
  if (w === run) return run;
  return ANY_OTHER.test(w) ? null : w;
}

/** A space goes before a word put in after a letter, a digit, or punctuation that ends a clause or a quote… */
const SPACE_BEFORE = /[\p{L}\p{N},;:.!?…)\]}”’]$/u;
/** …and after it, before a letter, a digit, or an opening bracket or quote. */
const SPACE_AFTER = /^[\p{L}\p{N}([{“‘]/u;

/** A text with the slip between start and end replaced by a word, spaced as the sentence needs; an empty word takes the slip out. */
export function splice(text: string, start: number, end: number, word: string): string {
  let before = text.slice(0, start);
  let after = text.slice(end);
  if (!word) {
    // The slip added nothing the sentence needs: it goes, and one of the spaces around it with it.
    if (!before || before.endsWith('\n')) after = after.replace(/^[ \t]+/, '');
    else if (/[ \t]$/.test(before) && (!after || /^[\s,;:.!?…)\]}”’]/.test(after))) before = before.replace(/[ \t]+$/, '');
    return before + after;
  }
  const lead = SPACE_BEFORE.test(before) && /^[\p{L}\p{N}"“‘'(]/u.test(word) ? ' ' : '';
  const trail = /[\p{L}\p{N}.,;:!?…”’"')]$/u.test(word) && SPACE_AFTER.test(after) ? ' ' : '';
  return `${before}${lead}${word}${trail}${after}`;
}

/**
 * The texts with each slip replaced by the word given for it. A slip whose word cannot be used stays as
 * it was. Null when the answer does not fit the question (not one word for each slip).
 */
export function applyMend(texts: readonly string[], mend: Mend, words: unknown): string[] | null {
  if (!Array.isArray(words) || words.length !== mend.slips.length) return null;
  const out = [...texts];
  // From the last slip to the first, so that the places of the ones before it do not move.
  for (let i = mend.slips.length - 1; i >= 0; i--) {
    const s = mend.slips[i]!;
    const word = usable(words[i], s.run);
    if (word === null || word === s.run) continue;
    out[s.at] = splice(out[s.at]!, s.start, s.end, word);
  }
  return out;
}

// ---------- Structured answers ----------

/** Every string in a structured answer, in order. */
export function stringsOf(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsOf(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) stringsOf(v, out);
  return out;
}

/** A structured answer with its strings replaced by these, in the same order. */
export function withStrings(value: unknown, texts: readonly string[]): unknown {
  let i = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return texts[i++] ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value);
}

// ---------- The question ----------

type Block = { type?: string; text?: unknown };
const textsOf = (content: unknown): string[] =>
  typeof content === 'string' ? [content]
    : Array.isArray(content) ? (content as Block[]).flatMap((b) => (b?.type === 'text' && typeof b.text === 'string' ? [b.text] : [])) : [];

/** Every text the game sent in a request (pictures left out): what a slip is looked for in, to tell it from a name the world writes that way. */
export function materialOf(params: Pick<MessageParams, 'system' | 'messages'>): string {
  return [...textsOf(params.system), ...params.messages.flatMap((m) => textsOf(m.content))].join('\n');
}

/** The answer to the question: one entry for each slip, in order. */
export const MendOut = z.object({
  words: z.array(z.string()).describe('One entry for each marked passage, in the order of their numbers: the words to put in its place.'),
});
export type MendOut = z.infer<typeof MendOut>;

export const MEND_SYSTEM = `Some passages in the sentences below came out in the wrong language or alphabet by mistake: the meaning was right, the language was not. Each is marked ⟦n: …⟧ with its number. For each marked passage, give the words to put in its place: the same meaning, in the language of the sentence around it, fitting the sentence exactly as it is written. Give a passage back unchanged when it belongs there as it is, such as a name or an inscription. Give "" for a passage the sentence does not need.`;

/** The question that mends an answer's slips: asked of the model that wrote the answer, for the same role, with only the room the words need. */
export function mendRequest(req: LlmRequest, model: ModelInfo, mend: Mend): LlmRequest {
  const params: MessageParams = {
    model: req.params.model,
    max_tokens: 60 + 20 * mend.slips.length,
    system: MEND_SYSTEM,
    messages: [{ role: 'user', content: mend.lines.join('\n\n') }],
    ...(model.thinkingOff ? { thinking: model.thinkingOff as MessageParams['thinking'] } : {}),
    output_config: { effort: 'low' },
  };
  return { role: req.role, params, schema: MendOut };
}
