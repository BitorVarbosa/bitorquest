// Laws of a world (decision 109): what is always true there, in the player's own words, sent word for word.
//
// The narrator once saw only the builder's summary of a world (its core), so a law the player wrote in the
// description could be lost on the way and nobody could tell. Laws are kept apart, as written: shown, edited,
// and sent word for word to the narrator (the world block, worldCore), to the referee (an attempt a law rules out
// is impossible before anything is told) and to every request that writes the world.
//
// A law rules something out, for everyone: "There is no magic", "The dead stay dead", "Nobody flies". It never
// names anyone, the hero included, never makes an attempt certain to succeed and never changes an ENGINE result
// (decision 75): where a law and a result meet, the result stands and is told within the law. A law can come in
// a shared world file, so laws are cleaned on every read.
import { clip } from './cards';
import type { World } from './types';

/** At most this many laws, each this long at most. */
export const LAWS = { max: 8, chars: 160 } as const;

/** Laws as they may be kept: strings, trimmed, within their length, no empty ones, no repeats, eight at most. */
export function cleanLaws(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const law = clip(x, LAWS.chars);
    const key = law.toLowerCase();
    if (!law || seen.has(key)) continue;
    seen.add(key);
    out.push(law);
    if (out.length >= LAWS.max) break;
  }
  return out;
}

/** Laws from a box where each line is one. */
export function lawsFromText(text: string): string[] {
  return cleanLaws(text.split(/\r?\n/));
}

/** A world's laws, cleaned. */
export function lawsOf(world: Pick<World, 'laws'>): string[] {
  return cleanLaws(world.laws);
}

/** The laws as the narrator reads them, in the world block. Empty when there are none. */
export function lawsForNarrator(laws: readonly string[]): string {
  if (!laws.length) return '';
  return `LAWS of this world, always true, for everyone:\n${laws.map((l) => `- ${l}`).join('\n')}\nWhen anyone tries what a law forbids, it does not happen. A law never makes anything certain to succeed and never changes an ENGINE result: where they meet, the result stands and is told within the law.`;
}

/** Laws on one line, each without its closing stop: "There is no magic · Nobody flies". */
const oneLine = (laws: readonly string[]): string => laws.map((l) => l.replace(/[.\s]+$/, '')).join(' · ');

/** The laws as the referee reads them. Empty when there are none. */
export function lawsForReferee(laws: readonly string[]): string {
  if (!laws.length) return '';
  return `LAWS of this world, always true, for everyone: ${oneLine(laws)}. An action a law rules out is "impossible": say which law. A law never makes an attempt certain to succeed: judge any test as usual.`;
}

/** The laws as a request that writes the world reads them. Empty when there are none. */
export function lawsForBuilder(laws: readonly string[]): string {
  if (!laws.length) return '';
  return `LAWS of this world, always true, for everyone: ${oneLine(laws)}. Write nothing that breaks them.`;
}
