// Who a speaker tag names.
//
// The contract asks the narrator to tag a spoken line with the person's id from the packet ("@mira"). Claude
// does; weaker open models write the tag in many other ways, all seen in play on Venice:
//   - the person's name instead of the id ("@Lantern seller" for lantern_seller);
//   - the first word of a long name ("@keth" for "Keth daughter of Mor", id keth_mor);
//   - an id-shaped name for someone the world does not hold ("@mirall_quillhaven");
//   - a plain word for a bystander ("@woman", "@porter", "@guarda1");
//   - "@you", or the protagonist's own name, for the protagonist.
// A tag that names nobody is shown as a name a reader would write ("Mirall Quillhaven", "Woman", "Guarda 1"),
// never as code.
//
// A match is strong or weak. Strong: the id, the whole name, the short name or an alias; such a speaker may
// be brought into the scene from elsewhere. Weak: one word of a name, a group from one of its members, a
// role ("@scout" for the scout who is here); these only ever name someone already present, and only label
// the line. A wrong label is a slip; a wrong person walking into the scene is a story changed.
import type { Person, Story } from './types';

export type Speaker =
  | { kind: 'person'; person: Person; strong: boolean }
  | { kind: 'you' }
  | { kind: 'label'; name: string };

/** Lower case, accents off, "_" "-" "." as spaces: the shape in which tags and names are compared. */
export const fold = (s: string): string =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").replace(/[_\-–—.]+/g, ' ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Articles a bystander's label may start with, in the two languages stories are told in. */
const ARTICLE = /^(?:the|an|a|o|os|as|um|uma)\s+/i;
/** "one of the watchmen", "a member of the crowd", "crowd member", "um dos guardas": a member of a group. */
const MEMBER = /^(?:one of (?:the )?|a member of (?:the )?|um dos |uma das |um das |uma dos )(.+)$|^(.+?) (?:member|members|membro)$/i;
/** Words that open a name without being one: "@warden" is any warden, not Warden Kessa. */
const TITLES = new Set(('warden captain sergeant guard master mistress lord lady sir dame father mother brother sister old young little big '
  + 'doctor healer priest elder chief guildmaster magister king queen prince princess duke baron count uncle aunt grandma grandpa '
  + 'capitao capitão senhor senhora dona dom mestre irmao irmão irma irmã pai mae mãe velho velha').split(' '));
/** What the protagonist is called in a tag, besides their name. */
const YOU_WORDS = new Set(['you', 'voce', 'tu', 'yourself']);

/** A word in the singular, roughly, for matching a group ("watchmen" -> "watchman", "guards" -> "guard"). */
export function singular(w: string): string {
  if (w.endsWith('men')) return `${w.slice(0, -3)}man`;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (/(?:ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}

/** The ways a person may be named in a tag, for a strong match. */
function namesOf(p: Person): string[] {
  return [p.id, p.name, p.short, ...(p.aliases ?? [])].map(fold).filter(Boolean).flatMap((n) => [n, n.replace(ARTICLE, '')]);
}

/**
 * The person, the protagonist, or the label a tag stands for. `here` are the ids of the people present:
 * they win over anyone of the same name elsewhere, and only they can be found by a weak match.
 */
export function resolveSpeaker(story: Story, tag: string, here: readonly string[] = []): Speaker {
  const raw = tag.trim().replace(/^@+/, '').trim();
  const people = story.world.people;
  const present = new Set(here);
  // Someone the tag may name from anywhere: whoever is here, or one person of the world with a card. A
  // crowd or a bystander elsewhere never is: "@crowd" in the tavern is the tavern's crowd, not the
  // market's, and the contract itself asks for plain labels ("@Cook") for the unnamed.
  const reachable = (p: Person) => present.has(p.id) || (p.count === 1 && p.tier !== 'extra');
  // The id itself, as the contract asks (only people's own ids: a tag is the model's text).
  for (const key of [raw, raw.toLowerCase()]) {
    const p = Object.hasOwn(people, key) ? people[key] : undefined;
    if (p && reachable(p)) return { kind: 'person', person: p, strong: true };
  }
  const f = fold(raw);
  if (!f) return { kind: 'label', name: humanizeTag(raw) };
  if (YOU_WORDS.has(f) || fold(story.protagonist.name) === f) return { kind: 'you' };

  const rank = (p: Person) => (present.has(p.id) ? 0 : p.away ? 2 : 1);
  /** The one person a match points to: the nearest, or nobody when two are equally near. */
  const best = (list: Person[]): Person | null => {
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => rank(a) - rank(b));
    if (sorted.length > 1 && rank(sorted[0]!) === rank(sorted[1]!)) return null;
    return sorted[0]!;
  };
  const all = Object.values(people).filter(reachable);
  const bare = f.replace(ARTICLE, '');
  // Strong: the whole name, the short name, an alias, or the id written as words ("Lantern seller").
  const whole = best(all.filter((p) => namesOf(p).some((n) => n === f || n === bare)));
  if (whole) return { kind: 'person', person: whole, strong: true };

  // Weak matches, among the people present only.
  const near = all.filter((p) => present.has(p.id));
  const only = (list: Person[]): Person | null => (list.length === 1 ? list[0]! : null);
  // A member of a group that is here ("watchman" for "Watchmen ×2", "one of the wardens", "crowd member").
  const member = MEMBER.exec(bare);
  const groupWord = singular(((member?.[1] ?? member?.[2] ?? bare).split(' ').pop()) ?? '');
  const group = groupWord.length >= 3 ? only(near.filter((p) => p.count > 1 && fold(p.name).split(' ').some((w) => singular(w) === groupWord))) : null;
  if (group && (member || !bare.includes(' '))) return { kind: 'person', person: group, strong: false };
  if (!bare.includes(' ') && bare.length >= 3) {
    // The first word of the name of one person here ("keth" for "Keth daughter of Mor"). Never the last
    // word: in a world that names people by a parent, that is someone else's name.
    const first = only(near.filter((p) => p.count === 1 && fold(p.name).split(' ')[0] === bare));
    if (first) return { kind: 'person', person: first, strong: false };
    // The protagonist's first name.
    if (fold(story.protagonist.name).split(' ')[0] === bare) return { kind: 'you' };
  }
  // A role: "@scout" for the scout who is here, "@stall keeper" for the stallholder.
  const words = bare.split(' ').filter((w) => w.length >= 4).map(singular);
  if (words.length) {
    const byRole = only(near.filter((p) => p.count === 1 && !p.inParty && fold(p.role).split(' ').some((r) => words.some((w) => singular(r) === w || (w.length >= 5 && singular(r).startsWith(w))))));
    if (byRole) return { kind: 'person', person: byRole, strong: false };
  }
  // The first name of one person of the world who is elsewhere ("@Oren" for Oren Hask): the line is
  // theirs by name only, weakly: nobody is moved, and no stranger is made under their name.
  if (!bare.includes(' ') && bare.length >= 3 && !TITLES.has(bare)) {
    const elsewhere = only(all.filter((p) => p.count === 1 && !p.away && !present.has(p.id) && fold(p.name).split(' ')[0] === bare));
    if (elsewhere) return { kind: 'person', person: elsewhere, strong: false };
  }
  return { kind: 'label', name: humanizeTag(raw) };
}

/**
 * What the people present may be called in the narration, as it is written (capitals matter: "the crowd"
 * is not the Crowd): name, short name, aliases, the id as words ("Keth Mor" for keth_mor, which models
 * also write), and the first and last capitalised words of a longer name ("Renton" for "Robbin son of
 * Renton"). For reading speech written as prose (speech.ts); only people present, so a word of an absent
 * person's name never makes them a speaker.
 */
export function speechNames(people: readonly Person[]): string[] {
  const out = new Set<string>();
  for (const p of people) {
    for (const n of [p.name, p.short, ...(p.aliases ?? [])]) if (n?.trim()) out.add(n.trim());
    out.add(p.id.split('_').filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' '));
    // Single words of a name only for one person with a card: "Lantern" is not the Lantern seller, nor
    // "Market" the Market crowd. Never a parent's name: in "Keth daughter of Mor", "Mor" is someone else.
    if (p.count !== 1 || p.tier === 'extra' || !p.name.includes(' ')) continue;
    const patronymic = /\s(?:of|son|daughter|filho|filha|da|de|do|dos|das)\s/i.test(p.name);
    const words = p.name.split(/\s+/).filter((w) => /^\p{Lu}[\p{L}'’-]{2,}$/u.test(w) && !/^(?:The|An|Of|Son|Daughter|Filho|Filha|Uma|Um)$/.test(w));
    if (words.length) out.add(words[0]!);
    if (words.length > 1 && !patronymic) out.add(words[words.length - 1]!);
  }
  return [...out].filter((n) => n.length >= 2);
}

/**
 * Whether a spoken line is the protagonist's: marked so (who "you"), or, on a line kept before lines were
 * resolved (who empty), tagged "you" or with the protagonist's name.
 */
export function isProtagonistLine(b: { who: string; name: string }, protagonist: string): boolean {
  if (b.who === 'you') return true;
  if (b.who) return false;
  const n = fold(b.name ?? '');
  return YOU_WORDS.has(n) || n === fold(protagonist);
}

/** The name a spoken line is shown under, in the log and in the book: the protagonist's own, the person's as the line keeps it, or a tag made readable. */
export function lineName(b: { who: string; name: string }, protagonist: string): string {
  return isProtagonistLine(b, protagonist) ? protagonist : b.who ? b.name : shownName(b.name ?? '');
}

/**
 * A tag that names nobody, as a reader would write it: "mirall_quillhaven" -> "Mirall Quillhaven",
 * "woman" -> "Woman", "guarda1" -> "Guarda 1", "the old woman" -> "Old woman". A tag with capitals is left
 * as it was written ("Lantern seller").
 */
export function humanizeTag(tag: string): string {
  const raw = tag.trim().replace(/^@+/, '');
  const idShaped = raw.includes('_');
  let s = raw.replace(/_+/g, ' ').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/\s+/g, ' ').trim().replace(ARTICLE, '');
  if (!s) return raw;
  if (s === s.toLowerCase()) {
    s = idShaped ? s.replace(/(^|\s)(\p{L})/gu, (_m, sp: string, c: string) => sp + c.toUpperCase()) : s[0]!.toUpperCase() + s.slice(1);
  }
  return s;
}

/** A tag kept before tags were resolved (a say beat with no person): shown as a name when it looks like code. */
export function shownName(name: string): string {
  return /_|^[\p{Ll}\d\s-]+$/u.test(name.trim()) ? humanizeTag(name) : name;
}
