// How a story is told (decision 110): a writing sample whose voice the narrator takes, and the player's wishes.
//
// A sample is a passage the player keeps on this device (a page of a book they like, or a passage of one of their
// own stories), chosen for a story. It replaces the writing style's rule; the rule that the player never has to
// guess what happened stays. It never travels in a world or a world file: it is someone's text, the player's to keep.
//
// Wishes are two boxes of the player's words: how it is told ("raw, not poetic", "swearing welcome") and what they
// want from the story ("a mystery with a twist"). They are read by models and never parsed: they shape the telling,
// and what the world's writers bring forward, and never change an ENGINE result or the rule about anyone under 18.
import { approxTokens, clip } from './cards';

/** chars: the most one sample, and all of a story's together, may hold. perStory: how many a story may use (decision 120). */
export const SAMPLE = { chars: 2400, name: 60, library: 30, perStory: 3 } as const;
export const NOTES = { chars: 300 } as const;

/** A story's writing sample. `own`: a passage of this story, which needs a framing of its own. */
export interface Sample { name: string; text: string; own: boolean }
/** The player's wishes, each at most 300 characters; either may be empty. */
export interface Notes { telling: string; story: string }
/** A sample kept on this device, newest first. */
export interface LibrarySample { id: string; name: string; text: string; added: number }

/** A sample's text as it may be kept: its paragraphs, trimmed, at most 2,400 characters, cut at a paragraph or a sentence. */
export function cleanSampleText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length <= SAMPLE.chars) return text;
  const cut = text.slice(0, SAMPLE.chars);
  const at = Math.max(cut.lastIndexOf('\n\n'), cut.search(/[.!?…]["”’)]?\s[^.!?…]*$/) + 1);
  return (at > SAMPLE.chars * 0.6 ? cut.slice(0, at) : cut).trim();
}

/** A story's sample as it may be kept, or undefined when there is none worth keeping. */
export function cleanSample(raw: unknown): Sample | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const x = raw as Record<string, unknown>;
  const text = cleanSampleText(x.text);
  if (text.length < 40) return undefined;
  return { name: clip(typeof x.name === 'string' ? x.name : '', SAMPLE.name) || clip(text, 40), text, own: x.own === true };
}

/**
 * A story's samples as they may be kept (decision 120): each cleaned, no two with the same text, at most three, taken in
 * order for as long as they fit in one sample's room together (a later one that does not fit is left out).
 */
export function cleanSamples(raw: unknown): Sample[] {
  if (!Array.isArray(raw)) return [];
  const out: Sample[] = [];
  let used = 0;
  for (const x of raw) {
    const sample = cleanSample(x);
    if (!sample || out.some((y) => y.text === sample.text) || used + sample.text.length > SAMPLE.chars) continue;
    out.push(sample);
    used += sample.text.length;
    if (out.length >= SAMPLE.perStory) break;
  }
  return out;
}

/** The samples a story uses: its list, or the one a story kept before decision 120 has. */
export function samplesOf(s: { samples?: unknown; sample?: unknown }): Sample[] {
  return cleanSamples(Array.isArray(s.samples) ? s.samples : s.sample ? [s.sample] : []);
}

/** The player's wishes as they may be kept, or undefined when both boxes are empty. */
export function cleanNotes(raw: unknown): Notes | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const x = raw as Record<string, unknown>;
  const telling = typeof x.telling === 'string' ? clip(x.telling, NOTES.chars) : '';
  const story = typeof x.story === 'string' ? clip(x.story, NOTES.chars) : '';
  return telling || story ? { telling, story } : undefined;
}

/** The samples kept on this device, cleaned: at most thirty, newest first, no two with the same text. */
export function cleanLibrary(raw: unknown): LibrarySample[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LibrarySample[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const r = x as Record<string, unknown>;
    const sample = cleanSample({ ...r, own: false });
    if (!sample || seen.has(sample.text)) continue;
    seen.add(sample.text);
    out.push({ id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : `s${out.length + 1}`, name: sample.name, text: sample.text, added: typeof r.added === 'number' ? r.added : 0 });
  }
  return out.sort((a, b) => b.added - a.added).slice(0, SAMPLE.library);
}

/** About how many tokens a sample adds to every narrator request: its text and its framing. */
export function sampleTokens(text: string): number {
  return approxTokens(text) + 90;
}

/** About how many tokens a story's samples add to every narrator request together. */
export function samplesTokens(samples: readonly Sample[]): number {
  return samples.length ? approxTokens(samples.map((x) => x.text).join('')) + 90 + 12 * (samples.length - 1) : 0;
}
