// Reading the narrator's reply: story text, then a line with only "===", then facts for the engine.
// The reply is plain text (cheap to produce, natural to stream). Parsing is forgiving: a line the
// engine does not understand is ignored, never an error.
import { BOND_TIERS, type BondTier } from '../../engine';
import { humanizeTag } from '../speakers';
import { repairSpeech, splitSpeech, type SpeechContext } from './speech';

/**
 * A paragraph of the story. Parts the speech repair made from a paragraph of prose (speech.ts) carry it
 * as `raw`; a narration part that introduces the line after it is its `lead`; a line whose speaker was
 * inferred from outside the reply (a "she" at its start) is a `guess`. `mark`: the part of a fight round
 * that begins with this paragraph ("[2]" in the reply, decision 125); the paragraphs after it belong to
 * the same part until the next mark.
 */
export type StoryPart =
  | { type: 'narration'; text: string; lead?: true; raw?: string; mark?: number }
  | { type: 'say'; tag: string; manner: string | null; text: string; segs?: string[]; guess?: true; raw?: string; mark?: number };

export interface Flags {
  minutes: number | null;
  bonds: { who: string; tier: BondTier; value: 'touches' | 'offends' | null; text: string }[];
  attitudes: { who: string; attitude: string; why: string }[];
  threads: { id: string; op: 'next' | 'clue' | 'done'; text: string }[];
  newThreads: string[];
  promises: { text: string; due: string }[];
  met: string[];
  moveTo: string | null;
  fight: string[];
  /**
   * Attackers the packet has no id for (a mugger, a wolf), by a label and how able they are in a fight:
   * "fight: @Mugger | weak". The engine makes them for the scene with the rules' numbers for that word.
   */
  attackers: { name: string; level: 'weak' | 'able' | 'dangerous'; count: number }[];
  /** A fight line marked "| bout" (decision 113): a match or sparring, until one side yields. */
  bout: boolean;
  /** People whose waiting moment played out in this reply. */
  moments: string[];
  /** Situations of the world that were settled for good in this reply. */
  seeds: string[];
  /** Items of power the protagonist took into their hands in this reply. */
  got: string[];
  /** Money that came to the protagonist, or went from them, outside the engine's trades: a price word, the money's id, and why. */
  paid: { price: string; money: string; why: string }[];
  spent: { price: string; money: string; why: string }[];
  /** Plain things the protagonist now carries, and things they no longer do (by name). */
  gained: { name: string; text: string }[];
  lost: string[];
  endScene: boolean;
  suggestions: string[];
}

export interface ParsedReply {
  parts: StoryPart[];
  flags: Flags;
}

/**
 * Where the story ends and the facts begin: the first run of three or more "=". The contract asks for it
 * alone on its own line; weaker models also write it at the end of a line of story ("…anger. ===") or with
 * the facts after it on the same line ("=== time: 0 bond: …"). The story never needs one.
 */
const SEPARATOR = /={3,}/;
/**
 * A spoken line: "@tag (manner): words". The manner may run long ("(and now he is careful, because this is his
 * own trade)"). A tag holds no dash or quotation mark: in "@kayne — you say it quietly: …" the tag is "kayne".
 */
const SAY = /^@\s*([^:(\n"“”—–]{1,40}?)\s*(?:\(([^)\n]{0,160})\))?\s*:\s*([\s\S]+)$/;
/**
 * A spoken line with something other than the contract's colon after its tag: a dash, a comma, or nothing
 * ("@mab — "Words."", "@mab (low) "Words."", "@Lantern seller – "Two coppers.""). Checked further in lineOf.
 */
const LOOSE_SAY = /^@\s*([^\s@:(),;"“”—–][^@:(),;"“”—–\n]{0,39}?)\s*(?:\(([^)\n]{0,160})\)\s*)?([—–,]+\s*|-\s+)?(?=["“])/u;
/** The tag a model opened a paragraph of narration with (decision 127): "@kayne — you say it to Nib…", "@nib, he…", "@nib nods." */
const TAG_LEAD = /^@\s*([\p{L}\p{N}_](?:[\p{L}\p{N}_.'’-]*[\p{L}\p{N}_])?)\s*(?:\([^)\n]{0,160}\)\s*)?([—–,;:]+|-(?=\s))?\s*/u;
/** Words a tag never holds: they begin a sentence ("@kayne you say "…""). */
const NOT_IN_TAG = /(?:^|\s)(?:you|your|você|voce)(?![\p{L}])/iu;
/** "you", "your" and the like at the start of words: the sentence is about the protagonist. */
const YOU_LEAD = /^(?:you|your|você|voce|seu|sua|tu|teu|tua)(?![\p{L}])/iu;

/** Some words with their first letter in capitals. */
const capitalised = (s: string): string => s.replace(/^(["“‘'(]*)(\p{Ll})/u, (_m, q: string, c: string) => q + c.toUpperCase());

/**
 * Words after a tag that are narration, not a line (decision 127): no quotation marks, and a first word in
 * lower case ("@kayne: you say it to Nib and he…"). Spoken words begin in capitals or with their marks.
 */
const narrated = (words: string): boolean => !/["“”]/.test(words) && /^\p{Ll}/u.test(words.trim());

/** A paragraph's tag, manner and words when it is a spoken line: the contract's shape, or a tag with a dash, a comma or nothing before the words. */
function lineOf(para: string): { tag: string; manner: string | null; words: string } | null {
  const say = SAY.exec(para);
  if (say) return { tag: say[1]!.trim(), manner: say[2]?.replace(/\s+/g, ' ').trim() || null, words: say[3]! };
  const loose = LOOSE_SAY.exec(para);
  if (!loose) return null;
  const tag = loose[1]!.trim();
  // A tag of several words only before a dash or a comma ("@Lantern seller — "…""): before the words
  // themselves, "@kayne nods "Fine."" is a sentence. Never one with "you" in it.
  const words = tag.split(/\s+/).length;
  if (words > 4 || (words > 1 && !loose[3]) || NOT_IN_TAG.test(tag)) return null;
  return { tag, manner: loose[2]?.replace(/\s+/g, ' ').trim() || null, words: para.slice(loose[0].length) };
}

/**
 * A paragraph of narration a model opened with a tag, as a reader should see it (decision 127). After a dash,
 * a comma or a colon, or before "you" or a capital, the tag only said whom the words are for (one model wrote
 * "@kayne — you say it to Nib…", the way a game master on a chat server addresses a player): it goes. Run
 * straight into a verb ("@nib nods."), it is who the sentence is about: their name stays, without the "@".
 */
function withoutTag(para: string): string {
  const m = TAG_LEAD.exec(para);
  if (!m) return para;
  const rest = para.slice(m[0].length);
  if (!rest.trim()) return '';
  if (m[2] || YOU_LEAD.test(rest) || !/^\p{Ll}/u.test(rest)) return capitalised(rest);
  return `${humanizeTag(m[1]!)} ${rest}`;
}

/** A speaker tag without the markdown bold some models put around it ("**@mira:**", "@**mira** (low):", "**@kayne** —"). */
function plainTag(para: string): string {
  if (!/^\*{1,2}@|^@[^:\n]*\*/.test(para)) return para;
  const m = /^([^:\n]{1,220}):\**/.exec(para);
  if (m) return `${m[1]!.replace(/\*/g, '').trim()}:${para.slice(m[0].length)}`;
  // No colon: the bold around the tag alone.
  return para.replace(/^\*{1,2}@\**([^*\n]{1,40}?)\*{1,2}/, '@$1').replace(/^@\*{1,2}([^*\n]{1,40}?)\*{1,2}/, '@$1');
}

/** The keys of the facts the narrator writes after the story (the contract in prompts.ts lists them). */
const FACT_KEYS = 'time|bond|attitude|thread|new-thread|promise|met|moment|settled|move|fight|got|paid|spent|gained|lost|end|suggest';
/** A line that is one fact: the key, with the bullet or bold marks some models add ("- time: 5", "**time:** 5"). */
const FACT_LINE = new RegExp(`^\\s*(?:[-*•]\\s+)?\\**\\s*(?:${FACT_KEYS})\\s*\\**\\s*:`, 'i');
/** Where another fact begins inside a line that holds several ("time: 0 bond: mira | …"). */
const FACT_INSIDE = new RegExp(`\\s+(?=\\**(?:${FACT_KEYS})\\**\\s*:\\s*\\S)`, 'gi');

/**
 * A reply cut into its story and its facts. Facts written on the separator's own line ("=== time: 0 bond:
 * …", as one model did) are put one to a line; no other line is split, since a fact's own words may hold a
 * key and a colon ("…what was lost: the letter"). Without a separator, lines of facts at the very end (with
 * only blank lines between them) are the facts: a weaker model sometimes leaves the "===" out.
 */
function splitReply(reply: string): { story: string; facts: string } {
  const m = SEPARATOR.exec(reply);
  if (m) {
    const after = reply.slice(m.index + m[0].length);
    const eol = after.indexOf('\n');
    const own = eol < 0 ? after : after.slice(0, eol);
    return { story: reply.slice(0, m.index), facts: `${own.replace(FACT_INSIDE, '\n')}${eol < 0 ? '' : after.slice(eol)}` };
  }
  const lines = reply.split('\n');
  let start = lines.length;
  while (start > 0 && (!lines[start - 1]!.trim() || FACT_LINE.test(lines[start - 1]!))) start -= 1;
  // Only lines that are surely facts, not story that happens to begin with one of their words ("Time: about
  // an hour before the gates close." in an answer; "Met: nobody you knew."): a time in minutes, "end: scene",
  // or a fact in the contract's "a | b" shape.
  const tail = lines.slice(start);
  if (!tail.some((l) => FACT_LINE.test(l)) || !tail.some(surelyFact)) return { story: reply, facts: '' };
  return { story: lines.slice(0, start).join('\n'), facts: tail.join('\n') };
}

/** A fact line written as only the contract writes one. */
const surelyFact = (line: string): boolean => {
  const l = line.replace(/\*\*/g, '').trim().replace(/^[-*•]\s+/, '');
  return /^time\s*:\s*\d+\s*$/i.test(l) || /^end\s*:\s*scene\s*$/i.test(l) || /^(?:bond|attitude|thread|promise|paid|spent|gained|suggest)\s*:[^|]*\|/i.test(l);
};

export function emptyFlags(): Flags {
  return { minutes: null, bonds: [], attitudes: [], threads: [], newThreads: [], promises: [], met: [], moveTo: null, fight: [], attackers: [], bout: false, moments: [], seeds: [], got: [], paid: [], spent: [], gained: [], lost: [], endScene: false, suggestions: [] };
}

/** A passage holds at least this much story text before the next one starts (and so before the first Continue). */
export const PASSAGE_MIN_CHARS = 220;

/** The story text received so far: everything before the separator (or before facts written without one). A run of "=" still arriving is held back. */
export function storyTextSoFar(partial: string): string {
  return splitReply(partial).story.replace(/\n?=+\s*$/, '').trimEnd();
}

export { splitSpeech };

/** The spoken words and gestures of a speech beat. Lines saved before gestures were recorded are split from their text. */
export function speechParts(text: string, segs?: string[]): { spoken: boolean; text: string }[] {
  const list = segs && segs.length ? segs : splitSpeech(/^["“]/.test(text) ? text : `"${text}`);
  return list.map((t, i) => ({ spoken: i % 2 === 0, text: t })).filter((x) => x.text);
}

/** What is said aloud in a spoken line, without its gestures. */
export const spokenOf = (line: { text: string; segs?: string[] }): string => speechParts(line.text, line.segs).filter((x) => x.spoken).map((x) => x.text).join(' ');

/** The paragraphs of a story text: blank lines between them, and every spoken line, and every part of a fight round, starts one of its own. */
const paragraphsOf = (text: string): string[] => text.split(/\n\s*\n|\n(?=\*{0,2}@)|\n(?=\*{0,2}\[\d{1,2}\])/).map((p) => p.trim()).filter(Boolean);

/** The mark of a part of a fight round at the start of a paragraph, or of a line's words: "[2]", "**[2]**", "[2]:". */
const MARK_LEAD = /^\*{0,2}\[(\d{1,2})\]\*{0,2}:?\s*/;
/** The mark of a part inside a paragraph of narration, before the sentence it begins ("… misses. [2] Stitch …"). */
const MARK_INSIDE = /\s+\*{0,2}\[(\d{1,2})\]\*{0,2}:?(?=\s)/g;

/** A paragraph of narration cut where a mark begins a part inside it. Each piece carries the part it is in. */
function atMarks(text: string, mark: number | undefined): { text: string; mark?: number }[] {
  const out: { text: string; mark?: number }[] = [];
  let from = 0;
  let at = mark;
  for (const m of text.matchAll(MARK_INSIDE)) {
    out.push({ text: text.slice(from, m.index).trim(), ...(at !== undefined ? { mark: at } : {}) });
    at = Number(m[1]);
    from = m.index! + m[0].length;
  }
  out.push({ text: text.slice(from).trim(), ...(at !== undefined ? { mark: at } : {}) });
  return out.filter((p) => p.text);
}

/** A reply without the marks of a fight round's parts at the start of its lines: what is sent back to the model as its own reply. */
export const withoutMarks = (text: string): string => text.replace(/^\*{0,2}\[\d{1,2}\]\*{0,2}:?[ \t]*/gm, '');

/**
 * The story text as narration and spoken lines. With a context (who is in the story, who spoke last),
 * speech written as prose is read back as spoken lines (speech.ts); without one, only tagged lines are.
 */
export function parseStory(text: string, ctx?: SpeechContext): StoryPart[] {
  const parts: StoryPart[] = [];
  // A fight round is told in parts, each begun by its mark (decision 125). The marks are read and taken
  // out of the text; a mark alone on its line marks the paragraph after it.
  let pending: number | undefined;
  for (const para of paragraphsOf(text)) {
    const lead = MARK_LEAD.exec(para);
    let mark = lead ? Number(lead[1]) : pending;
    pending = undefined;
    const body = plainTag(lead ? para.slice(lead[0].length) : para);
    if (!body.trim()) { pending = mark; continue; }
    const say = lineOf(body);
    // A mark written after the speaker's tag ("@stitch: [2] …") marks the line all the same.
    const inner = say ? MARK_LEAD.exec(say.words) : null;
    const whole = say ? (inner ? say.words.slice(inner[0].length) : say.words).replace(/\s*\n\s*/g, ' ').trim() : '';
    if (say && !narrated(whole)) {
      if (inner) mark ??= Number(inner[1]);
      const line = whole.replace(/^[“"]\s*/, '').replace(/\s*[”"]$/, '');
      const segs = splitSpeech(whole);
      // The manner is kept whole; the bubble shortens a long one when it draws it.
      parts.push({ type: 'say', tag: say.tag, manner: say.manner, text: line, ...(segs.length > 1 ? { segs } : {}), ...(mark !== undefined ? { mark } : {}) });
    } else {
      // Narration a model opened with a tag is told without it (decision 127); with nothing after it, there is nothing to tell.
      if (say && inner) mark ??= Number(inner[1]);
      const text = say ? capitalised(whole) : withoutTag(body);
      if (!text.trim()) { pending = mark; continue; }
      for (const piece of atMarks(text.replace(/\s*\n\s*/g, ' '), mark)) parts.push({ type: 'narration', text: piece.text, ...(piece.mark !== undefined ? { mark: piece.mark } : {}) });
    }
  }
  return ctx ? repairSpeech(parts, ctx) : parts;
}

/**
 * The first passage of a reply that is still arriving, as soon as it is whole: the paragraphs that
 * will be on screen before the first Continue. Null while its last paragraph may still be growing.
 *
 * The log shows a passage at once, never letter by letter, so the first one is held back until this
 * returns it. It is whole when a later paragraph has begun, or when the story text has ended (the
 * line of "===" has arrived). When replies are not shown passage by passage, the first passage is
 * the whole story.
 */
export function firstPassageSoFar(partial: string, paging: boolean, ctx?: SpeechContext): StoryPart[] | null {
  const ended = SEPARATOR.test(partial);
  // Only whole paragraphs are read: one paragraph may become several parts once its speech is read back,
  // and the last one may still be growing.
  const paras = paragraphsOf(storyTextSoFar(partial));
  const whole = ended ? paras : paras.slice(0, -1);
  const parts = parseStory(whole.join('\n\n'), ctx);
  if (!paging) return ended && parts.length > 0 ? parts : null;
  const first: StoryPart[] = [];
  let size = 0;
  for (const p of parts) {
    // A spoken line stays on the page of the sentence that leads into it (as groupBeats does).
    const led = p.type === 'say' && first[first.length - 1]?.type === 'narration' && (first[first.length - 1] as { lead?: true }).lead;
    if (size >= PASSAGE_MIN_CHARS && !led) break;
    first.push(p);
    size += p.text.length;
  }
  // Whole when the story text has ended, or when it is long enough from paragraphs that are themselves whole.
  return first.length > 0 && (ended || size >= PASSAGE_MIN_CHARS) ? first : null;
}

const split = (s: string) => s.split('|').map((x) => x.trim());

/** The most attackers a "fight: @Label | word" line brings in as a group. */
export const ATTACKERS_COUNT_MAX = 3;

export function parseFlags(text: string): Flags {
  const f = emptyFlags();
  // One fact to a line (splitReply has split the separator's own line), without the bullets and bold marks some models put around the key.
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\*\*/g, '').trim().replace(/^[-*•]\s+/, '');
    const at = line.indexOf(':');
    if (at < 1) continue;
    const key = line.slice(0, at).trim().toLowerCase();
    const rest = line.slice(at + 1).trim();
    if (!rest) continue;
    const p = split(rest);
    switch (key) {
      case 'time': {
        const n = parseInt(rest, 10);
        if (Number.isFinite(n) && n >= 0) f.minutes = Math.min(n, 14 * 1440); // a wait the player agreed to can last two weeks; the engine holds every turn to its own limit
        break;
      }
      case 'bond': {
        const tier = (p[1] ?? '').toLowerCase().replace(/[\s-]+/g, '_') as BondTier;
        if (p[0] && BOND_TIERS.includes(tier)) {
          const v = (p[2] ?? '').toLowerCase();
          f.bonds.push({ who: p[0].toLowerCase(), tier, value: v.startsWith('+') ? 'touches' : v.startsWith('-v') ? 'offends' : null, text: p[3] ?? '' });
        }
        break;
      }
      case 'attitude':
        if (p[0] && p[1]) f.attitudes.push({ who: p[0].toLowerCase(), attitude: p[1], why: p[2] ?? '' });
        break;
      case 'thread': {
        const op = (p[1] ?? '').toLowerCase();
        if (p[0] && (op === 'next' || op === 'clue' || op === 'done')) f.threads.push({ id: p[0].toLowerCase(), op, text: p[2] ?? '' });
        break;
      }
      case 'new-thread':
        f.newThreads.push(rest);
        break;
      case 'promise':
        if (p[0]) f.promises.push({ text: p[0], due: p[1] ?? '' });
        break;
      case 'met':
        f.met.push(...rest.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
        break;
      case 'move':
        f.moveTo = rest.toLowerCase().replace(/^\[|\]$/g, '');
        break;
      case 'fight': {
        const id = (x: string) => x.trim().toLowerCase().replace(/^@+/, '').replace(/^\[|\]$/g, '');
        // A match or sparring is marked "| bout" (decision 113), after the ids or after an attacker's word; the
        // Portuguese word too, which a model writing in Portuguese may use. The rest of the line is read as before.
        const isBout = (x: string) => /^(bout|sparring|spar|match|friendly|luta amistosa|combate amistoso|amistos[ao]|treino)$/i.test(x.trim().replace(/[.]+$/, ''));
        if (p.slice(1).some(isBout)) { f.bout = true; p.splice(1, p.length - 1, ...p.slice(1).filter((x) => !isBout(x))); }
        // An attacker with no id, by a label and a word: "@Mugger | weak", "@Wolves ×3 | able". Ids may come
        // first on the same line ("roth, @Mugger | weak"): with a word, only entries marked "@" (or a lone
        // entry) are labels.
        if (p.length >= 2) {
          const level = (p[1] ?? '').toLowerCase().replace(/[^a-z]/g, '');
          const entries = (p[0] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
          for (const entry of entries) {
            if (entries.length > 1 && !entry.startsWith('@')) { f.fight.push(id(entry)); continue; }
            // A count only after "×", or after an "x" that stands apart: "Rex" stays Rex.
            const m = /^(.*?)(?:\s*×\s*(\d+)|\s+x\s*(\d+))?$/u.exec(entry.replace(/^@+/, '').replace(/^\[|\]$/g, '').trim());
            const name = (m?.[1] ?? '').trim();
            const count = parseInt(m?.[2] ?? m?.[3] ?? '1', 10) || 1;
            if (name && (level === 'weak' || level === 'able' || level === 'dangerous')) f.attackers.push({ name, level, count: Math.max(1, Math.min(ATTACKERS_COUNT_MAX, count)) });
          }
          break;
        }
        f.fight.push(...(p[0] ?? '').split(',').map(id).filter(Boolean));
        break;
      }
      case 'moment':
        f.moments.push(...rest.split(',').map((x) => x.trim().toLowerCase().replace(/^\[|\]$/g, '')).filter(Boolean));
        break;
      case 'settled':
        f.seeds.push(...rest.split(',').map((x) => x.trim().toLowerCase().replace(/^\[|\]$/g, '')).filter(Boolean));
        break;
      case 'got':
        f.got.push(...rest.split(',').map((x) => x.trim().toLowerCase().replace(/^\[|\]$/g, '')).filter(Boolean));
        break;
      case 'paid':
      case 'spent':
        if (p[0]) (key === 'paid' ? f.paid : f.spent).push({ price: p[0].toLowerCase(), money: (p[1] ?? '').toLowerCase().replace(/^\[|\]$/g, ''), why: p[2] ?? '' });
        break;
      case 'gained':
        if (p[0]) f.gained.push({ name: p[0], text: p[1] ?? '' });
        break;
      case 'lost':
        f.lost.push(...rest.split(',').map((x) => x.trim().replace(/^\[|\]$/g, '')).filter(Boolean));
        break;
      case 'end':
        if (rest.toLowerCase().startsWith('scene')) f.endScene = true;
        break;
      case 'suggest':
        f.suggestions = p.filter(Boolean).slice(0, 3);
        break;
      default:
        break;
    }
  }
  return f;
}

/** The facts of a reply, one to a line, without bullets or bold, keeping only the keys the contract names. */
function factLines(facts: string): string[] {
  return facts.split('\n')
    .map((l) => l.replace(/\*\*/g, '').trim().replace(/^[-*•]\s+/, ''))
    .filter((l) => FACT_LINE.test(l))
    .map((l) => l.replace(/^([a-z-]+)\s*:\s*/i, (_m, k: string) => `${k.toLowerCase()}: `));
}

/** Text compared loosely: straight quotes, single spaces. */
export const flatText = (s: string): string => s.replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/** The story paragraphs of a reply, compared loosely: for finding paragraphs a model repeats from earlier replies. */
export function storyParagraphs(reply: string): string[] {
  return paragraphsOf(splitReply(reply).story).map(flatText).filter((p) => p.length >= REPEAT_MIN);
}
/** A paragraph this long or longer, repeated word for word, is a repeat (shorter ones may simply recur: "You nod."). */
const REPEAT_MIN = 40;

/** Spoken words and gestures as the contract writes them after a tag. */
const spokenText = (p: Extract<StoryPart, { type: 'say' }>): string => (p.segs && p.segs.length > 1
  ? p.segs.map((s, i) => (i % 2 === 0 ? (s ? `"${s}"` : '') : s)).filter(Boolean).join(' ')
  : `"${p.text}"`);

/**
 * A reply in the contract's exact shape: narration paragraphs; each spoken line as `@tag (manner): "…"`
 * with its gestures; then `===` and the reply's own facts that the contract knows, one to a line, in order.
 * `parts` carry the tags to write (a person's id, or a label). This is what an open model that drifted from
 * the shape is shown of its own reply afterwards. Not everything is reshaped:
 *   - a paragraph of prose whose speaker was only guessed, or that holds the protagonist's own words, is
 *     given as it was written (a wrong guess would teach the model a wrong speaker; the protagonist's
 *     words are the player's to give, and are never shown to the model under a tag of their own);
 *   - a paragraph the model repeated word for word from earlier in the scene (`seen`) is left out.
 */
export function canonicalReply(parts: StoryPart[], reply: string, seen: ReadonlySet<string> = new Set()): string {
  const paras: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (p.raw !== undefined) {
      const group: StoryPart[] = [];
      while (i < parts.length && parts[i]!.raw === p.raw) group.push(parts[i++]!);
      i -= 1;
      const unsure = group.some((g) => g.type === 'say' && (g.guess || g.tag === 'you'));
      paras.push(...(unsure ? [p.raw] : group.map((g) => (g.type === 'narration' ? g.text : `@${g.tag}${g.manner ? ` (${g.manner})` : ''}: ${spokenText(g)}`))));
      continue;
    }
    if (p.type === 'narration') paras.push(p.text);
    // A line the model tagged for the protagonist is left out: the player's words are in their own message,
    // and words they never gave are not to be shown back as the model's example.
    else if (p.tag !== 'you') paras.push(`@${p.tag}${p.manner ? ` (${p.manner})` : ''}: ${spokenText(p)}`);
  }
  // Paragraphs repeated word for word from earlier in the scene are left out, unless that would leave nothing.
  const fresh = paras.filter((x) => !(flatText(x).length >= REPEAT_MIN && seen.has(flatText(x))));
  const story = (fresh.length ? fresh : paras).join('\n\n');
  const facts = factLines(splitReply(reply).facts);
  return `${story}\n===${facts.length ? `\n${facts.join('\n')}` : ''}`;
}

export function parseReply(reply: string, ctx?: SpeechContext): ParsedReply {
  const { story, facts } = splitReply(reply);
  return { parts: parseStory(story, ctx), flags: parseFlags(facts) };
}
