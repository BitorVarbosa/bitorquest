// Cards and the scene packet: the text the narrator is given about the world.
//
// The whole point of this file is that its output has a FIXED size. A story that is 2,000 turns old
// produces a packet the same size as one that is 20 turns old: every card has a budget, lists have a
// maximum length, and older material only ever arrives as a short summary.
import { OWN_POWER, PATHS, POWERS_MAX, SCHOOLS, abilitiesOf, clockLabel, commandOf, libraryFor, maxEnergy, maxHp, powerById, powersOf, schoolsOf, stageName, storyTraits, type Ability, type Clock, type HeldPower } from '../engine';
import { CHAPTERS_SENT, chaptersForPacket } from './chapters';
import { BUILD_MAX, TEMPERAMENT_MAX, TEMPERAMENT_WORD_MAX, ageOf, bodyOf, heightLabel, kindShown, temperamentOf, type DetailsHolder } from './details';
import { hasMoney, purseWords } from './money';
import { frontDue } from './fronts';
import { heroWard, standingLine } from './standing';
import { SCALE_NAME, type Scale } from './scales';
import { RELICS_MAX, fighterLevelOf, neighbours, numbersLevel } from './world';
import type { Commitment, Contest, Fact, Front, GameEvent, Person, Place, Relic, Seed, Story, Thread, Wearing } from './types';

/** Roughly four characters per token for English prose. Used for budgets, never for billing. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Cut text to a budget at a word boundary. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.]+$/, '') + '…';
}

export const BUDGET = {
  place: 420,
  exits: 360,
  you: 700,
  /** The protagonist's own power, in a world of gifts, and each of the (at most three) others they hold. */
  power: 340,
  powerMore: 260,
  personParty: 460,
  personNamed: 300,
  personCrowd: 130,
  /** At most this many people get a card; the rest are listed by name, with their age when it is known. */
  peopleCards: 8,
  /** The line that lists them (ALSO HERE): whole entries only, and a count of whoever does not fit. */
  alsoHere: 400,
  knowledgeLine: 110,
  threads: 4,
  thread: 200,
  due: 160,
  /** A finished chapter sent in full, one sent as a line, and the chapter being played so far. */
  chapterFull: 420,
  chapterLine: 130,
  chapterSoFar: 700,
  lastScenes: 2,
  lastScene: 340,
  /** A situation waiting at the place, something in motion that shows there, and a piece of news being talked about. */
  seed: 420,
  /** An item of power where the scene is, in a world of gifts: two at most. */
  relic: 320,
  front: 300,
  talk: 240,
  /** How someone looks at a glance (every scene), and in full (the scene they are first met in). */
  look: 100,
  appearance: 340,
  /** What someone has on for now (decision 118), on every card and the YOU line. As long as the longest kept, so never cut. */
  wearing: 'Wearing now: '.length + 80 + ' (since day 99999).'.length,
  /**
   * Age, height and build ("Age 16 · 1.62 m · slight."), on every card and the YOU line; and temperament
   * ("Temperament: proud, aloof, quick to laugh."), on every person's card. Each is as long as the longest
   * the cleaners in details.ts let through, so neither is ever cut.
   */
  body: 'Age 1000 · 5.00 m · '.length + BUILD_MAX + 1,
  temperament: 'Temperament: '.length + TEMPERAMENT_MAX * TEMPERAMENT_WORD_MAX + (TEMPERAMENT_MAX - 1) * 2 + 1,
  /**
   * What the player kept as true about a person or a place, and about the story as a whole: room for all
   * that may be kept (FACTS_MAX), so that what is kept is what is sent.
   */
  facts: 'True of this place: '.length + 4 * 160 + 3 * 2 + 1,
  storyFacts: 'FACTS kept by the player: '.length + 6 * 160 + 5 * 2 + 1,
  /** Who the protagonist is, in the player's words; their traits; and how they measure up in a fight: each a segment of the YOU line with a budget of its own. */
  about: 'Who: '.length + 300,
  traits: 360,
  standing: 170,
  /** Open threads that are not in play, by title; the nearest situation a journey away, as a lead; and what presses now. */
  alsoOpen: 300,
  nearby: 230,
  pressing: 360,
  /** What the protagonist carries, and their purse: each with a budget of its own, so that a long sheet never cuts them off. */
  carrying: 260,
  purse: 120,
  /** The final chapter of a story with an ending, and something under way that takes several efforts. */
  ending: 520,
  contest: 160,
} as const;

/** What may be kept as true: about one person or place, about the story as a whole, and the length of each. */
export const FACTS_MAX = { about: 4, story: 6, chars: 160 } as const;

/** The longest who the protagonist is, in the player's words, is kept. */
export const ABOUT_MAX = 300;

/** The longest a look, a full appearance, and who someone is (their card) are kept. */
export const LOOK_MAX = 90;
/** The longest what someone has on for now is kept (decision 118). */
export const WEARING_MAX = 80;
export const APPEARANCE_MAX = 320;
export const CARD_MAX = 340;

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

export function parentChain(story: Story, placeId: string): Place[] {
  const out: Place[] = [];
  let p: Place | undefined = story.world.places[placeId];
  for (let i = 0; p && i < 12; i++) {
    out.unshift(p);
    p = p.parent ? story.world.places[p.parent] : undefined;
  }
  return out;
}

/** Where the protagonist can go from a place in one journey, nearest first: only places they know of. */
export function exitsFrom(story: Story, placeId: string): { place: Place; minutes: number; note?: string }[] {
  const out: { place: Place; minutes: number; note?: string }[] = [];
  for (const n of neighbours(story.world, placeId)) {
    const place = story.world.places[n.id];
    if (place && place.known !== 'hidden') out.push({ place, minutes: n.minutes, ...(n.note ? { note: n.note } : {}) });
  }
  return out.sort((a, b) => a.minutes - b.minutes || a.place.name.localeCompare(b.place.name));
}

/** Gone from the map: they left for good, they died, or they were beaten and are no longer about. */
export const isAway = (p: Person): boolean => !!p.away || p.placeId === 'nowhere';

/** Where someone is, for the narrator, when they are spoken of and are not in the scene. */
export function whereLine(story: Story, p: Person): string {
  if (p.away) return `${p.away.how === 'dead' ? 'Dead' : 'Gone'} since day ${p.away.day}: ${p.away.why}.`;
  if (p.placeId === 'nowhere') return 'No longer about.';
  if (p.inParty) return 'Travelling with you.';
  const place = story.world.places[p.placeId];
  return place ? `Now at ${place.name}.` : '';
}

/** Everyone at a place, in the order the interface and the narrator see them: party first, then named people, then crowds. */
export function castOf(story: Story, placeId: string): string[] {
  const people = Object.values(story.world.people);
  const rank = (p: Person) => (p.tier === 'major' ? 0 : p.tier === 'recurring' ? 1 : 2);
  const party = people.filter((p) => p.inParty).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.bond - a.bond || a.name.localeCompare(b.name));
  const here = people
    .filter((p) => !p.inParty && p.placeId === placeId)
    .sort((a, b) => rank(a) - rank(b) || b.bond - a.bond || a.name.localeCompare(b.name));
  return [...party, ...here].map((p) => p.id);
}

/** How a person comes to know of something: they were there, they were told, or it is talk they have heard. */
export type Knowing = 'there' | 'told' | 'heard';
export interface Known { event: GameEvent; how: Knowing }

/**
 * How long news takes to get about, in minutes of story time. What an event's reach means:
 *   secret  only those who were there, or were told, ever know.
 *   local   after a while it is talk in the settlement where it happened.
 *   public  the same, and later it is known across the region (or the whole known world, where there are no regions).
 * Nothing is written down when news spreads: what a person has heard is worked out, when it is asked
 * for, from where they are and how long ago the thing happened.
 */
export const NEWS = { local: 6 * 60, publicNear: 6 * 60, publicFar: 3 * 1440 } as const;

const minutesOf = (c: Clock) => c.day * 1440 + c.minute;

/**
 * The settlement a place lies in, and the country around it. The country is the whole map: a world is
 * one country's worth of places, and public news crosses all of it in a few days, the open land
 * between towns included.
 */
export function reachOf(story: Story, placeId: string): { town: string | null; wide: string | null } {
  const chain = parentChain(story, placeId);
  let town: string | null = null;
  for (const p of chain) if (p.kind === 'settlement') town = p.id;
  return { town, wide: chain[0]?.id ?? null };
}

type Scope = { town: string | null; wide: string | null };

/** Whether talk of an event has got from where it happened to somewhere else, `age` minutes later. A secret never does. */
function talkReaches(event: GameEvent, at: Scope, home: Scope, samePlace: boolean, age: number): boolean {
  if (event.reach === 'secret' || age < 0) return false;
  const sameTown = at.town !== null ? at.town === home.town : samePlace;
  const sameCountry = at.wide !== null && at.wide === home.wide;
  return event.reach === 'local'
    ? sameTown && age >= NEWS.local
    : (sameTown && age >= NEWS.publicNear) || (sameCountry && age >= NEWS.publicFar);
}

/** Whether what happened is being talked about at a place by now. Something that happened in several places is talked about from each of them. */
export function hasReached(story: Story, event: GameEvent, placeId: string, now: Clock = story.clock): boolean {
  const home = reachOf(story, placeId);
  const age = minutesOf(now) - minutesOf(event.clock);
  return [event.placeId, ...(event.also ?? [])].some((from) => talkReaches(event, reachOf(story, from), home, from === placeId, age));
}

/** News of the world is talked about for this many days; after that it is simply how things are. */
export const TALK_DAYS = 10;

/**
 * The talk of a place: news of the world moving (not of what the protagonist did) that has reached
 * it and is still fresh, newest first. This is what anyone there might bring up.
 */
export function newsFor(story: Story, placeId: string, max = 2, now: Clock = story.clock): GameEvent[] {
  const t = minutesOf(now);
  return story.events
    .filter((e) => e.front && t - minutesOf(e.clock) <= TALK_DAYS * 1440 && hasReached(story, e, placeId, now))
    .sort((a, b) => minutesOf(b.clock) - minutesOf(a.clock))
    .slice(0, max);
}

/**
 * What a character knows of what has happened: the events they took part in or saw, the ones they
 * were told about, and what has reached them as talk (never a secret). Most important first.
 */
export function knowledgeOf(story: Story, personId: string, now: Clock = story.clock): Known[] {
  const out: Known[] = [];
  const person = story.world.people[personId];
  const seen = new Map<string, { town: string | null; wide: string | null }>();
  const scope = (placeId: string) => {
    let s = seen.get(placeId);
    if (!s) { s = reachOf(story, placeId); seen.set(placeId, s); }
    return s;
  };
  const home = person ? scope(person.placeId) : null;
  const t = minutesOf(now);
  for (const event of story.events) {
    if (event.actors.includes(personId) || event.witnesses.includes(personId)) { out.push({ event, how: 'there' }); continue; }
    if (event.told.includes(personId)) { out.push({ event, how: 'told' }); continue; }
    if (!person || !home) continue;
    const age = t - minutesOf(event.clock);
    if ([event.placeId, ...(event.also ?? [])].some((from) => talkReaches(event, scope(from), home, from === person.placeId, age))) out.push({ event, how: 'heard' });
  }
  return out.sort((a, b) => b.event.importance - a.event.importance || minutesOf(b.event.clock) - minutesOf(a.event.clock));
}

/**
 * The few memories that go on a person's card: what they would have in mind now. Not simply the most
 * important ones ever (in a long story those are the same three for ever), and not simply the newest
 * (a trifle from this morning does not push out the day you saved their life). Each memory is weighed:
 *   - how they know it: being there counts most, hearsay least, and only notable hearsay counts at all;
 *   - how much it mattered, and how long ago it was, with a floor so that what mattered most never fades away;
 *   - whether it was something done to or for this person, and more so if it hurt;
 *   - whether the player chose to keep it in view on the person's profile;
 *   - whether it bears on the scene: it happened in this place, or involved someone else who is here.
 * At most one of them is hearsay.
 */
export function memoriesFor(story: Story, p: Person, scene?: { placeId: string; cast: string[] }, max = p.inParty ? 3 : 2): Known[] {
  const now = minutesOf(story.clock);
  const here = new Set(scene?.cast ?? []);
  here.delete(p.id);
  const weigh = (k: Known): number => {
    const e = k.event;
    if (k.how === 'heard' && e.importance < 2) return 0;
    const how = k.how === 'there' ? 1 : k.how === 'told' ? 0.8 : 0.4;
    const mattered = e.importance === 3 ? 3 : e.importance === 2 ? 1.8 : 1;
    const days = Math.max(0, now - minutesOf(e.clock)) / 1440;
    const fresh = 0.35 + 0.65 / (1 + days / 4);
    const theirs = e.bond?.who === p.id ? (e.bond.delta < 0 ? 1.8 : 1.4) : 1;
    const kept = e.kept ? 1.5 : 1;
    // Asked to remember it (decision 119): what they were asked to keep in mind is what they have in mind.
    const asked = e.asked && e.witnesses.includes(p.id) ? 3 : 1;
    const place = scene && e.placeId === scene.placeId ? 1.15 : 1;
    const company = [...e.actors, ...e.witnesses].some((id) => here.has(id)) ? 1.15 : 1;
    return how * mattered * fresh * theirs * kept * asked * place * company;
  };
  const ranked = knowledgeOf(story, p.id)
    .map((k) => ({ k, score: weigh(k) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || minutesOf(b.k.event.clock) - minutesOf(a.k.event.clock));
  const chosen: Known[] = [];
  const texts = new Set<string>();
  let hearsay = 0;
  for (const { k } of ranked) {
    if (chosen.length >= max) break;
    if (texts.has(k.event.text)) continue; // the same sentence recorded twice says nothing new
    if (k.how === 'heard' && hearsay >= 1) continue;
    if (k.how === 'heard') hearsay += 1;
    texts.add(k.event.text);
    chosen.push(k);
  }
  return chosen;
}

const KNOWS: Record<Knowing, string> = { there: 'Knows', told: 'Was told', heard: 'Has heard' };

/** Whether the moment that is waiting with someone is the one in which they ask for help with what they want: the bond has become Close, and they have not asked before. */
export const asksIn = (p: Person): boolean => !!p.pendingMoment && p.bond >= 60 && !!p.wish?.trim() && !p.quest;

/** How someone stands with the protagonist, for their card. The kind is the one that may be shown (a love is a friendship for anyone under 18, and in a story with no romance). */
export function bondLine(story: Story, p: Person): string {
  // Someone made for a scene has no attitude (people of the world always have one).
  // A tie to the protagonist (decision 111) is said beside the bond: "kinship (your younger sister)".
  const tie = p.tie?.trim() ? ` (${p.tie.trim()})` : '';
  if (p.bond <= 0) return p.attitude ? `no bond${tie}; ${p.attitude.toLowerCase()}` : `no bond${tie}`;
  return `${kindShown(story, p)}${tie}, ${stageName(p.bond)} (${p.bond}/100); ${p.attitude.toLowerCase()}`;
}

/** What the player kept as true about someone or something ("" for the story as a whole), newest first. */
export function factsAbout(story: Story, about: string, max: number = FACTS_MAX.about): Fact[] {
  return (story.facts ?? []).filter((f) => f.about === about).slice(-max).reverse();
}

/** Those facts as one line for a card, with a budget of its own. Empty when there are none. */
function factsLine(story: Story, about: string, lead: string, budget: number, max: number = FACTS_MAX.about): string {
  const facts = factsAbout(story, about, max);
  return facts.length ? clip(`${lead} ${facts.map((f) => f.text.replace(/[.\s]+$/, '')).join('; ')}.`, budget) : '';
}

/** The words a card gives for how someone looks: in full when `full` and there is a full description, else at a glance. Empty when nothing is said. */
function looksText(who: { look?: string; appearance?: string }, full: boolean): string {
  return full && who.appearance?.trim() ? clip(who.appearance, BUDGET.appearance) : who.look?.trim() ? clip(who.look, BUDGET.look) : '';
}

/** How someone looks, for a card: in full when `full` and there is a full description, else at a glance. Empty when nothing is said. */
export function looksLine(who: { look?: string; appearance?: string }, full: boolean): string {
  const text = looksText(who, full);
  return text ? `Looks: ${text.replace(/[.\s]+$/, '')}.` : '';
}

/** What someone has on for now (decision 118), for a card or the YOU line: "Wearing now: a black suit (since day 3)." Empty when nothing is said. */
export function wearingLine(who: { wearing?: Wearing }): string {
  const what = who.wearing?.what?.trim().replace(/[.\s]+$/, '');
  return what ? clip(`Wearing now: ${what} (since day ${who.wearing!.since}).`, BUDGET.wearing) : '';
}

/**
 * Whether a text already says these words, as whole words, whatever their case ("lean" is not in
 * "clean-shaven"). Written without a lookbehind, which older Safari cannot read.
 */
function says(text: string, words: string): boolean {
  const quoted = words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${quoted}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

/**
 * Age, height and build for a card, "Age 16 · 1.62 m · slight.", with only what is known; empty when
 * nothing is. The game sets them (details.ts), so they are a segment of their own that nothing else on
 * the card can cut, and a story kept before they existed gets no segment at all. The build is left out
 * when `looks`, the words the card gives for how they look, already say it; a build with nothing before
 * it is labelled ("Build: slight."), since one word alone could be read as part of the line next to it.
 * Heights are in metres with a decimal point, whatever the story's language, like every other word a
 * card gives the narrator.
 */
export function bodyLine(story: Story, who: DetailsHolder, looks = ''): string {
  const { age, height, build } = bodyOf(who, story);
  const said = build && !says(looks, build) ? build : '';
  const parts = [age !== null ? `Age ${age}` : '', height !== null ? heightLabel(height, 'en') : ''].filter(Boolean);
  if (!parts.length) return said ? clip(`Build: ${said}.`, BUDGET.body) : '';
  return clip(`${[...parts, said].filter(Boolean).join(' · ')}.`, BUDGET.body);
}

/** A person's temperament for their card, "Temperament: proud, aloof, quick to laugh.": the words anyone who knows them would use. Empty when none are known. */
export function temperamentLine(p: Person): string {
  const words = temperamentOf(p);
  return words.length ? clip(`Temperament: ${words.join(', ')}.`, BUDGET.temperament) : '';
}

/**
 * A person as the narrator is told of them. `scene` is where they are about to be met, when that is
 * known: it helps choose what they have in mind. `full`: they are being met for the first time, and
 * their full appearance is told; after that a few words stand in for it.
 */
export function personCard(story: Story, p: Person, scene?: { placeId: string; cast: string[] }, full = false): string {
  if (p.count > 1) return `${clip(`[${p.id}] ${p.name} ×${p.count} — ${p.role}. ${p.card}`, BUDGET.personCrowd)} ${fightsLine(p, story.protagonist.scale)}`;
  // Companions and the story's major people have more to them (goals, a secret): they get the larger card.
  const budget = p.inParty || p.tier === 'major' ? BUDGET.personParty : BUDGET.personNamed;
  const head = `[${p.id}] ${p.name}${p.role ? ` — ${p.role}` : ''}${p.inParty ? ', in your party' : ''}. ${cap(bondLine(story, p))}${p.attitudeWhy ? ` (${p.attitudeWhy})` : ''}.`;
  const parts = [head];
  if (p.values.length) parts.push(`Values ${p.values.join(', ')}.`);
  if (p.grievance) parts.push(`Open grievance: ${p.grievance}`);
  if (p.pendingMoment) parts.push(`A moment is waiting since the bond became ${p.pendingMoment}.${asksIn(p) ? ` In it they ask for help with something of their own: ${clip(p.wish!, 140)}` : ''}`);
  // A power of their own, in a world of gifts: said before the description, so that a long description never costs the narrator the power.
  if (p.power && story.world.rules.powers === 'gift') parts.push(`Power: ${p.power.name}${p.power.text ? ` (${clip(p.power.text, 90)})` : ''}.`);
  // A discipline they practise (its words are in the world's description): said before the description, for the same reason.
  const trains = p.trains && story.world.rules.powers === 'gift' ? (story.world.disciplines ?? []).find((d) => d.id === p.trains) : undefined;
  if (trains) parts.push(`Practises ${trains.name}${trains.taught ? ' and can teach it' : ''}.`);
  parts.push(p.card);
  // Someone who practises a path can teach it, to a person they know well enough: the narrator should know they have it.
  const lessons = lessonsFrom(story, p);
  if (lessons.length) parts.push(`Can teach ${lessons.slice(0, 3).map((a) => a.name).join(', ')}${lessons.length > 3 ? ` and ${lessons.length - 3} more` : ''}.`);
  if (p.secret) parts.push(`Secret: ${p.secret}`);
  // What the person has in mind is added after the description has been cut to its budget, each
  // memory with a budget of its own: a long description must never cost the person their memories.
  const known = memoriesFor(story, p, scene).map((k) => `${KNOWS[k.how]}: ${clip(k.event.text, BUDGET.knowledgeLine)} (day ${k.event.clock.day})`);
  // Their temperament, their age, height and build, how they look, and what the player kept as true
  // about them, each with a budget of its own for the same reason. Every card has them, a card for
  // someone named in passing too: an age must reach the narrator wherever the person does.
  const looks = looksText(p, full);
  return [clip(parts.join(' '), budget), fightsLine(p, story.protagonist.scale), temperamentLine(p), bodyLine(story, p, looks), looksLine(p, full), wearingLine(p), factsLine(story, p.id, 'True of them:', BUDGET.facts), ...known].filter(Boolean).join(' ');
}

/**
 * How able someone is in a fight, in the word the world builder gave and the rules hold them to: no, weak,
 * able or dangerous; and, for someone with a fighter's numbers who stays out of fights ("Fights: dangerous,
 * keeps out of fights"), that too, so that a cold villain is not played as a timid one. A segment of its
 * own, never cut: STANDING on the YOU line is told in the same words, and neither "no" nor someone who keeps
 * out of fights ever harms the protagonist by force (the contract).
 */
export function fightsLine(p: Person, hero?: Scale): string {
  const f = p.fight;
  // A power scale is said only where it differs from the protagonist's (decision 112).
  const scale = (p.scale ?? 'ordinary') !== (hero ?? 'ordinary') ? `, ${SCALE_NAME[p.scale ?? 'ordinary']}` : '';
  if (f && !f.fights) { const level = numbersLevel(f); return level === 'no' ? `Fights: no${scale}.` : `Fights: ${level}${scale}, keeps out of fights.`; }
  return `Fights: ${fighterLevelOf(f)}${scale}.`;
}

/** What the protagonist carries, for the narrator: things that matter to the story first, the rest after, and a count of what does not fit. */
function carryingLine(story: Story): string {
  const order = { quest: 0, relic: 1, keepsake: 2, gear: 3, consumable: 4 } as const;
  const items = [...story.protagonist.items].sort((a, b) => order[a.kind] - order[b.kind]);
  if (!items.length) return '';
  const names: string[] = [];
  let used = 'Carrying '.length;
  for (const [i, it] of items.entries()) {
    const name = it.qty > 1 ? `${it.name} ×${it.qty}` : it.name;
    const left = items.length - i - 1;
    if (used + name.length + 2 + (left ? 14 : 0) > BUDGET.carrying) { names.push(`and ${items.length - i} more`); break; }
    names.push(name);
    used += name.length + 2;
  }
  return `Carrying ${names.join(', ')}.`;
}

/**
 * The protagonist as the narrator is told of them. `full`: the story's first scene, in which their full
 * appearance is told; after that a few words stand in for it. Their age, height and build, what they
 * carry and their purse each have a budget of their own, after the sheet.
 */
export function protagonistCard(story: Story, full = false): string {
  const p = story.protagonist;
  const s = p.sheet;
  // Paths, abilities and schools by the world's own names, where it has them (decision 123).
  const lib = libraryFor(story.world.library);
  const paths = PATHS.filter((k) => (s.paths[k] ?? 0) > 0).map((k) => `${lib.paths[k]?.name ?? cap(k)} ${s.paths[k]}`).join(', ');
  // In the Extreme mode the character commands whole schools: naming every ability would cost a hundred tokens a scene for nothing.
  // In a world of gifts the power has a line of its own (powerLine), and its moves are told when they are used.
  const mode = story.world.rules.powers;
  const abilities = mode === 'focus' ? commandOf(s, mode, lib).map((a) => a.name).join(', ') : '';
  const schools = mode === 'extreme' ? schoolsOf(s).map((id) => lib.schools[id]?.name ?? SCHOOLS[id].name).join(', ') : '';
  const sheet = clip(
    `YOU ${p.name}, ${p.line}. Strength ${s.strength} Skill ${s.skill} Resistance ${s.resistance} Armor ${s.armor} Firepower ${s.firepower}. ` +
      `Hit points ${s.hp}/${maxHp(s)}, energy ${s.energy}/${maxEnergy(s)}, destiny ${p.destiny}.` +
      (paths ? ` Paths ${paths}.` : '') + (abilities ? ` Abilities ${abilities}.` : '') + (schools ? ` Powers: ${schools} (broad and showy; the engine says what each use costs).` : '') +
      (s.skills.length ? ` Skills ${s.skills.join(', ')}.` : ''),
    BUDGET.you,
  );
  // Who they are, in the player's words: a budget of its own, so the narrator keeps the character in view (decision 106).
  const about = p.about?.trim() ? clip(`Who: ${p.about}`, BUDGET.about) : '';
  // Traits the rules do not apply by themselves reach the narrator here; without this line they would do
  // nothing. A budget of their own, drawbacks first: a long sheet never costs the story its pressure.
  const traits = storyTraits(s);
  const traitLine = clip([traits.drawbacks.length ? `Drawbacks ${traits.drawbacks.join('; ')}.` : '', traits.advantages.length ? `Advantages ${traits.advantages.join('; ')}.` : ''].filter(Boolean).join(' '), BUDGET.traits);
  // Special attacks (decision 126): their names and what they look like, which the narrator shows when one is used.
  const specials = (s.attacks ?? []).length ? clip(`Special attacks ${(s.attacks ?? []).map((a) => (a.text.trim() ? `${a.name} (${a.text.trim()})` : a.name)).join('; ')}.`, BUDGET.traits) : '';
  // The purse, in the world's own money. A world without money says so once, in the narrator's contract.
  const purse = hasMoney(story.world) ? clip(`Purse ${purseWords(story)}.`, BUDGET.purse) : '';
  // Their power scale, when it is not the ordinary (decision 112): cards say others' only where it differs from this.
  const scale = p.scale && p.scale !== 'ordinary' ? `Scale: ${SCALE_NAME[p.scale]}.` : '';
  return [sheet, about, traitLine, specials, scale, clip(standingLine(story), BUDGET.standing), bodyLine(story, p, looksText(p, full)), looksLine(p, full), wearingLine(p), carryingLine(story), purse].filter(Boolean).join(' ');
}

/** Where a power the protagonist holds came from, for the narrator. */
function powerOrigin(story: Story, held: HeldPower): string {
  const a = held.art;
  if (!a) return '';
  if (a.source === 'taught') return ' (a discipline learned)';
  if (a.source === 'item') {
    const item = story.protagonist.items.find((i) => i.id === a.from);
    return ` (from ${item ? item.name : 'an item'} they carry, while they hold it)`;
  }
  const who = a.from ? story.world.people[a.from] : undefined;
  return ` (${a.stolen ? 'taken from' : 'copied from'} ${who ? who.name : 'someone'} until this scene ends)`;
}

/**
 * One of the protagonist's powers, in a world of gifts: what it is, in the player's words (or the
 * world's), and how far it goes. A line of its own with a budget of its own, so that a long sheet never
 * cuts it short. Null when they hold no such power. How the narrator is to treat it is in the contract
 * (prompts.ts).
 */
export function powerLine(story: Story, id: string = OWN_POWER): string | null {
  if (story.world.rules.powers !== 'gift') return null;
  const held = powerById(story.protagonist.sheet, id);
  if (!held) return null;
  const g = held.gift;
  const line = clip(`POWER ${g.name}${powerOrigin(story, held)}, rank ${g.rank} of 4. ${g.text}${g.limit ? ` Limit: ${g.limit}` : ''}`, held.art ? BUDGET.powerMore : BUDGET.power);
  // A ward is a rule, with a segment of its own that the budget never cuts (decision 112).
  const ward = held.art ? null : heroWard(story);
  if (!ward) return line;
  const through = ward.through ? story.world.disciplines?.find((d) => d.id === ward.through)?.name : undefined;
  return `${line} Ward: ordinary blows and weapons ${through ? `do nothing to you; ${through} gets through` : 'do you half harm'}.`;
}

/** Every power the protagonist holds, a line each: the one by nature first. Empty outside a world of gifts. */
export function powerLines(story: Story): string[] {
  if (story.world.rules.powers !== 'gift') return [];
  return powersOf(story.protagonist.sheet).map((p) => powerLine(story, p.id)).filter((l): l is string => !!l);
}

/**
 * The items of power where a scene is, in a world of gifts: lying at the scene's place or a place it is
 * inside, or carried by someone in it. Those the protagonist has are no longer in the world.
 */
export function relicsHere(story: Story, scene: { placeId: string; cast: string[] }): Relic[] {
  if (story.world.rules.powers !== 'gift') return [];
  const chain = new Set(parentChain(story, scene.placeId).map((p) => p.id));
  return (story.world.relics ?? []).filter((r) => !r.taken && (r.holder ? scene.cast.includes(r.holder) : !!r.placeId && chain.has(r.placeId))).slice(0, RELICS_MAX);
}

/** An item of power, for the narrator alone: what it is, what its power is, and on what terms it can be had. */
export function relicLine(story: Story, r: Relic): string {
  const holder = r.holder ? story.world.people[r.holder] : undefined;
  const gives = r.use === 'eaten' ? `Whoever eats it gains, for good, ${r.power.name}: ${r.power.text}` : `Whoever holds it can use ${r.power.name}: ${r.power.text}`;
  const terms = holder ? `${holder.name} carries it, and would give it only to someone Close; beaten, they would drop it.`
    : r.seed && !(story.world.settled ?? []).includes(r.seed) ? `It lies here, bound up with [${r.seed}]: it can be had once that is dealt with.`
      : 'It lies here, to be found.';
  // The terms first: a long description must never cost the narrator the terms.
  return `ITEM OF POWER [${r.id}] ${r.name}. ${terms} ${r.text} ${gives}${r.power.limit ? ` Limit: ${r.power.limit}` : ''}`;
}

/** Whether two places are in the same town (or are the same place, out in the open). */
export function hasSameTown(story: Story, a: string, b: string): boolean {
  const ta = reachOf(story, a).town;
  return ta !== null ? ta === reachOf(story, b).town : a === b;
}

/** What a person could teach the protagonist: the abilities they practise that the protagonist has neither learned nor been shown. Only in a world of paths. */
export function lessonsFrom(story: Story, p: Person): Ability[] {
  if (story.world.rules.powers !== 'focus' || !p.teaches?.length) return [];
  const me = story.protagonist;
  const have = new Set([...me.sheet.abilities, ...(me.found ?? []).map((f) => f.id)]);
  const lib = libraryFor(story.world.library);
  return p.teaches.filter((id) => !have.has(id)).map((id) => lib.byId[id]).filter((a): a is Ability => !!a);
}

/** Everything someone in a place could teach the protagonist, with who teaches it. */
export function teachableHere(story: Story, placeId: string, max = 8): { ability: Ability; teacher: Person }[] {
  const out: { ability: Ability; teacher: Person }[] = [];
  const seen = new Set<string>();
  for (const id of castOf(story, placeId)) {
    const teacher = story.world.people[id];
    if (!teacher) continue;
    for (const ability of lessonsFrom(story, teacher)) if (!seen.has(ability.id)) { seen.add(ability.id); out.push({ ability, teacher }); }
  }
  return out.slice(0, max);
}

/** Abilities the protagonist has not learned but has the Focus to attempt, lowest tier first. Only in a world of paths. */
export function withinReach(story: Story, max = 12): Ability[] {
  if (story.world.rules.powers !== 'focus') return [];
  const s = story.protagonist.sheet;
  const lib = libraryFor(story.world.library);
  return PATHS.flatMap((k) => abilitiesOf(k, lib).filter((a) => a.tier <= (s.paths[k] ?? 0) && !s.abilities.includes(a.id))).sort((a, b) => a.tier - b.tier).slice(0, max);
}

/** How many situations, things in motion and pieces of news one packet carries. */
export const WORLD_SENT = { seeds: 2, fronts: 2, talk: 2 };

/** The situations of the world still open: not over, not settled, at a place the world has. */
function openSeeds(story: Story): Seed[] {
  const settled = new Set(story.world.settled ?? []);
  return (story.world.seeds ?? []).filter((s) => !s.over && !settled.has(s.id) && story.world.places[s.placeId]);
}

/** The situations to put in front of the narrator at a place: those planted there or inside it. Settled ones are left out. */
export function seedsFor(story: Story, placeId: string): Seed[] {
  const inside = (id: string): boolean => { for (let cur: string | null = id, i = 0; cur && i < 20; cur = story.world.places[cur]?.parent ?? null, i++) if (cur === placeId) return true; return false; };
  return openSeeds(story).filter((s) => inside(s.placeId)).slice(0, WORLD_SENT.seeds);
}

/**
 * When nothing is waiting at a place, the nearest situation a journey away, as a lead: its title, where, and
 * who wants what, for when the player asks around (what is in the way and what it truly is stay unsaid). It is not put in front of the narrator in full
 * and does not count as seen (story.seedsSeen), so one left alone runs its days from when the protagonist
 * was at it (decision 106). Null when something is waiting here, or nothing is near.
 */
export function nearbySeed(story: Story, placeId: string): { seed: Seed; minutes: number } | null {
  if (seedsFor(story, placeId).length) return null;
  const near = new Map(exitsFrom(story, placeId).map((e) => [e.place.id, e.minutes]));
  const seed = openSeeds(story).filter((s) => near.has(s.placeId)).sort((a, b) => near.get(a.placeId)! - near.get(b.placeId)!)[0];
  return seed ? { seed, minutes: near.get(seed.placeId)! } : null;
}

/** Everything in motion that shows at a place: fronts that touch it or a place it lies inside. One that was stopped before anything came of it is left out. */
export function frontsAt(story: Story, placeId: string): Front[] {
  const chain = new Set(parentChain(story, placeId).map((p) => p.id));
  return (story.world.fronts ?? []).filter((f) => f.stages.length > 0 && !(f.stopped && f.stage === 0) && f.touches.some((t) => chain.has(t)));
}

/** The ones the narrator is told about there: those still going first, then the ones that have run their course. */
export function frontsFor(story: Story, placeId: string): Front[] {
  const going = (f: Front) => !f.stopped && f.stage < f.stages.length;
  return frontsAt(story, placeId).sort((a, b) => Number(going(b)) - Number(going(a))).slice(0, WORLD_SENT.fronts);
}

/** One front as the narrator is told of it: what has come to pass, and what comes next if nobody stops it. */
export function frontLine(f: Front): string {
  const soFar = f.stage > 0 ? `So far: ${f.stages[f.stage - 1]} ` : '';
  const next = f.stopped ? 'It was stopped, and goes no further.' : f.stage >= f.stages.length ? 'It has run its course.' : `Coming, if nobody stops it: ${f.stages[f.stage]}`;
  return `IN MOTION ${f.name}. ${soFar}${next}`;
}

/**
 * Everyone past the packet's cards, on one line: by id and name, a group with its number, and a single
 * person with their age when it is known ("[sela] Sela of the Old Mill (Age 15)"), since an age must
 * reach the narrator wherever the person does. At most BUDGET.alsoHere characters, of whole entries only,
 * so that an age is never cut off its name; whoever does not fit is counted. A story kept before ages
 * existed gets the line it had whenever that fits.
 */
function alsoHereLine(story: Story, rest: Person[]): string {
  const entries = rest.map((p) => {
    const age = ageOf(p, story);
    return `[${p.id}] ${p.name}${p.count > 1 ? ` ×${p.count}` : ''}${age !== null ? ` (Age ${age})` : ''}`;
  });
  const whole = `ALSO HERE ${entries.join(', ')}`;
  if (whole.length <= BUDGET.alsoHere) return whole;
  const shown: string[] = [];
  let used = 'ALSO HERE '.length;
  for (const [i, entry] of entries.entries()) {
    // Room is kept for the count of whoever would come after this one.
    if (used + entry.length + 2 + `and ${entries.length - i - 1} more`.length > BUDGET.alsoHere) { shown.push(`and ${entries.length - i} more`); break; }
    shown.push(entry);
    used += entry.length + 2;
  }
  return `ALSO HERE ${shown.join(', ')}`;
}

/** For how many days after the day a thread last moved its next step and clues are still sent. */
export const THREAD_FOCUS_DAYS = 1;

/**
 * Whether a thread is in play on a day: it moved (begun, given a next step or a clue, or taken up by the
 * player's words) that day or the day before. Counted in days, not scenes: a few short walks while the player
 * pursues it must not cost the narrator its next step. Only threads in play carry their next step and clues;
 * the rest are titles on one line (ALSO OPEN), offers the narrator leaves be unless the player takes one up.
 * So a "Next:" written once does not push the player back to it for the rest of the story (decision 106).
 */
export function threadInPlay(t: Thread, today: number): boolean {
  return t.movedOn !== undefined && t.movedOn >= today - THREAD_FOCUS_DAYS;
}

/** A thread as the narrator is told of it: its id, title, next step and last two clues. */
export function threadLine(t: Thread): string {
  const clues = t.clues.slice(-2).map((c) => c.text).join(' ');
  return clip(`[${t.id}] ${t.title}${t.next ? ` Next: ${t.next}` : ''}${clues ? ` Clues: ${clues}` : ''}`, BUDGET.thread);
}

/** The open threads that are not in play, on one line, by id and title: whole entries only, and a count of whoever does not fit. */
function alsoOpenLine(threads: Thread[]): string {
  const entries = threads.map((t) => `[${t.id}] ${clip(t.title, 70)}`);
  const shown: string[] = [];
  let used = 'ALSO OPEN '.length;
  for (const [i, entry] of entries.entries()) {
    const left = entries.length - i - 1;
    if (used + entry.length + 3 + (left ? `· and ${left} more`.length : 0) > BUDGET.alsoOpen) { shown.push(`and ${entries.length - i} more`); break; }
    shown.push(entry);
    used += entry.length + 3;
  }
  return `ALSO OPEN ${shown.join(' · ')}`;
}

/** Words that put what a promise is due by within a day, in English and Portuguese. Matched as whole words. */
const SOON = ['now', 'at once', 'right away', 'today', 'tonight', 'this morning', 'this afternoon', 'this evening', 'this night', 'tomorrow', 'at dawn', 'by dawn', 'before dawn', 'at dusk', 'by dusk', 'by nightfall', 'before nightfall',
  'at sundown', 'by sundown', 'before sundown', 'at sunset', 'by sunset', 'at noon', 'by noon', 'at midnight', 'by midnight', 'by morning', 'by evening', 'within the hour', 'in an hour',
  'agora', 'hoje', 'esta noite', 'à noite', 'esta manhã', 'esta tarde', 'esta madrugada', 'amanhã', 'ao amanhecer', 'antes do amanhecer', 'ao anoitecer', 'antes do anoitecer', 'ao pôr do sol', 'ao meio-dia', 'à meia-noite', 'dentro de uma hora', 'em uma hora'];
/** Words that put it further off, whatever else the "when" says: "three days from now", "the day after tomorrow", "for now". */
const LATER = ['from now', 'from today', 'after tomorrow', 'for now', 'days', 'week', 'weeks', 'month', 'depois de amanhã', 'daqui a', 'por enquanto', 'dias', 'semana', 'semanas', 'mês'];

/**
 * Whether a promise falls due within a day. A day kept with it says so by itself (an overdue one presses
 * too). Otherwise its "when" must say so in words (tonight, tomorrow, at dawn), never also say it is further
 * off, and it must have been made today or yesterday, so that a "tomorrow" said a week ago presses nobody.
 * The narrator gives the "when" in words, so most promises are read this way; one kept before the game noted
 * the day a promise was made, with no due day, never presses.
 */
export function dueSoon(c: Commitment, today: number): boolean {
  if (c.done) return false;
  if (c.dueDay !== null) return c.dueDay <= today + 1;
  if (c.day === undefined || today - c.day > 1) return false;
  return SOON.some((w) => says(c.dueLabel, w)) && !LATER.some((w) => says(c.dueLabel, w));
}

/**
 * What presses now, worked out by code for what the player can see (decision 106): the emergency the story
 * opens on, in its first scene, until it is dealt with; an effort under way; a promise that falls due within a
 * day; and something in motion that shows here and may take its next stage any day now, once people here talk
 * of it (news of a stage it has already reached has come here), so that nobody warns of what nobody could know.
 * ENGINE results, and dangers that arise in the scene, press besides (the contract). The packet says these once
 * (PRESSING); something that comes to press in the middle of a scene is said in that turn's ENGINE note.
 */
export function pressingNow(story: Story, scene: { n: number; placeId: string }): string[] {
  const out: string[] = [];
  const first = story.scenes[0]?.n ?? scene.n;
  if (story.openingUrgent === true && scene.n === first) out.push('the emergency the story opens on, until it is dealt with');
  if (story.contest) out.push(`${story.contest.label}, under way`);
  for (const c of story.commitments) if (dueSoon(c, story.clock.day)) out.push(`a promise due ${c.dueLabel}: ${c.text}`);
  for (const f of frontsFor(story, scene.placeId)) {
    const talked = story.events.some((e) => e.front === f.id && hasReached(story, e, scene.placeId));
    if (talked && frontDue(story, f)) out.push(`${f.name} may come to its next stage any day now`);
  }
  return out.map((x) => clip(x, 140));
}

/**
 * The first message of a scene's conversation. Built once when the scene starts and never changed.
 * `firstMet`: the people of the cast being met for the first time in this scene. The scene marks them as
 * met before its packet is built, so they are named here, and are described in full.
 */
export function buildPacket(story: Story, scene: { n: number; placeId: string; cast: string[] }, firstMet: ReadonlySet<string> = new Set()): string {
  const w = story.world;
  const place = w.places[scene.placeId];
  if (!place) throw new Error(`unknown place ${scene.placeId}`);
  const chain = parentChain(story, scene.placeId);
  const within = chain.slice(0, -1).reverse().map((p) => p.name).join(', ');
  const lines: string[] = [];

  lines.push('SCENE PACKET (written by the game, not by the player)');
  lines.push(`STORY ${story.title} · chapter ${story.chapter.n} "${story.chapter.title}" · scene ${scene.n}`);
  lines.push(`WHEN ${clockLabel(story.clock).replace(' · ', ', ')}`);
  const placeFacts = factsLine(story, place.id, 'True of this place:', BUDGET.facts, FACTS_MAX.about);
  lines.push(`PLACE [${place.id}] ${place.name}${within ? ` (in ${within})` : ''}. ${clip(place.card, BUDGET.place)}${placeFacts ? ` ${placeFacts}` : ''}`);

  const exits = exitsFrom(story, scene.placeId).map((e) => `[${e.place.id}] ${e.place.name} ${e.minutes} min${e.note ? ` (${e.note})` : ''}`);
  if (exits.length) lines.push(`WAYS OUT ${clip(exits.join(' · '), BUDGET.exits)}`);

  // The first scene of the story tells how the protagonist looks in full; later ones in a few words.
  lines.push(protagonistCard(story, scene.n === 1));
  lines.push(...powerLines(story));

  const cast = scene.cast.map((id) => w.people[id]).filter((p): p is Person => !!p);
  if (cast.length) {
    lines.push('PEOPLE HERE');
    // Someone met for the first time is described in full; after that a few words stand in for it.
    for (const p of cast.slice(0, BUDGET.peopleCards)) lines.push(personCard(story, p, scene, firstMet.has(p.id) || !p.met || scene.n === 1));
    const rest = cast.slice(BUDGET.peopleCards);
    if (rest.length) lines.push(alsoHereLine(story, rest));
  } else {
    lines.push('PEOPLE HERE nobody else');
  }

  const open = story.threads.filter((t) => t.status === 'open');
  const order = { main: 0, mystery: 1, personal: 2, small: 3 } as const;
  open.sort((a, b) => order[a.kind] - order[b.kind]);
  // Threads that moved today or yesterday are in play, with their next step and clues; every other
  // open thread is a title on one line, for the narrator to leave be unless the player takes it up.
  const inPlay = open.filter((t) => threadInPlay(t, story.clock.day)).slice(0, BUDGET.threads);
  if (inPlay.length) {
    lines.push('THREADS');
    for (const t of inPlay) lines.push(threadLine(t));
  }
  const resting = open.filter((t) => !inPlay.includes(t));
  if (resting.length) lines.push(alsoOpenLine(resting));
  const due = story.commitments.filter((c) => !c.done);
  for (const c of due.slice(0, 2)) lines.push(clip(`DUE ${c.dueLabel}: ${c.text}`, BUDGET.due));
  // What the player kept as true about the story as a whole.
  const kept = factsLine(story, '', 'FACTS kept by the player:', BUDGET.storyFacts, FACTS_MAX.story);
  if (kept) lines.push(kept);
  // Something under way that takes several efforts, as it stood when the scene began.
  if (story.contest) lines.push(clip(contestLine(story.contest), BUDGET.contest));
  // The final chapter of a story with an ending: what it should come to.
  if (story.chapter.final) lines.push(clip(endingLine(story), BUDGET.ending));
  // What presses now: only these may press, besides ENGINE results (the contract).
  const pressing = pressingNow(story, scene);
  if (pressing.length) lines.push(clip(`PRESSING ${pressing.join(' · ')}`, BUDGET.pressing));

  // What the world has waiting here, for the narrator alone: situations planted at this place (or, when
  // there is none, the nearest one a journey away, as a lead only), and what is in motion that shows here.
  for (const s of seedsFor(story, scene.placeId)) {
    const where = s.placeId === scene.placeId ? '' : ` (at ${w.places[s.placeId]?.name ?? s.placeId})`;
    lines.push(clip(`SITUATION [${s.id}] ${s.title}${where}. ${s.wants} In the way: ${s.obstacle} If left alone: ${s.ifIgnored} Not what it seems: ${s.secret}`, BUDGET.seed));
  }
  const near = nearbySeed(story, scene.placeId);
  if (near) lines.push(clip(`NEARBY ${near.seed.title} (at ${w.places[near.seed.placeId]?.name ?? near.seed.placeId}, ${near.minutes} min away): ${near.seed.wants}`, BUDGET.nearby));
  for (const f of frontsFor(story, scene.placeId)) lines.push(clip(frontLine(f), BUDGET.front));
  // Items of power where the scene is, for the narrator alone: what each is, what it gives, and on what terms it can be had.
  for (const r of relicsHere(story, scene)) lines.push(clip(relicLine(story, r), BUDGET.relic));
  // What people here are saying of the world: news that has reached this place. Anyone may bring it up.
  for (const e of newsFor(story, scene.placeId, WORLD_SENT.talk)) {
    const origin = [e.placeId, ...(e.also ?? [])].some((from) => hasSameTown(story, from, scene.placeId)) ? '' : ` (word from ${w.places[e.placeId]?.name ?? 'elsewhere'})`;
    lines.push(clip(`TALK HERE ${e.text}${origin}`, BUDGET.talk));
  }

  // The story so far: earlier chapters as they were written when they ended (never rewritten, so they
  // cannot drift), then the chapter being played, which the scribe updates at each scene end.
  const earlier = chaptersForPacket(story, { full: BUDGET.chapterFull, line: BUDGET.chapterLine });
  if (earlier.length) lines.push('EARLIER CHAPTERS', ...earlier);
  if (story.summary) lines.push(`THIS CHAPTER SO FAR ${clip(story.summary, BUDGET.chapterSoFar)}`);
  const last = story.scenes.filter((s) => s.ended && s.summary).slice(-BUDGET.lastScenes);
  if (last.length) {
    lines.push('LAST SCENES');
    for (const s of last) lines.push(`- ${clip(s.summary ?? '', BUDGET.lastScene)}`);
  }
  return lines.join('\n');
}

/** Something under way that takes several efforts, for the narrator: how far it has got. */
export function contestLine(c: Contest): string {
  return `UNDER WAY ${c.label}: ${c.wins} of ${c.goal} efforts have gone the protagonist's way, ${c.losses} of ${c.limit} against them. It is won at ${c.goal} and lost at ${c.limit}; the engine counts, and says when it is decided.`;
}

/**
 * The final chapter of a story with an ending, for the narrator: what the story was about, what is
 * still coming, and that it should now be brought to a close. Nothing here ends the story: the chapter
 * ends by its own rule, and the story with it.
 */
export function endingLine(story: Story): string {
  const main = story.threads.filter((t) => t.status === 'open' && (t.kind === 'main' || t.kind === 'personal')).slice(0, 2).map((t) => t.title);
  const coming = (story.world.fronts ?? []).filter((f) => !f.stopped && f.stage > 0 && f.stage < f.stages.length).slice(0, 2).map((f) => `${f.name} (${f.stages[f.stage]})`);
  return `ENDING This is the story's final chapter. Bring it toward its close through what ${story.protagonist.name} chooses: let the open questions come to a head where ${story.protagonist.name} takes them up, be answered by what they do, and give the people who matter their last moments.${main.length ? ` Still open: ${main.join('; ')}.` : ''}${coming.length ? ` Still coming: ${coming.join('; ')}.` : ''} Never end it for the player: the last choices are theirs.`;
}

/** The longest "Fights:" segment of a card. */
const FIGHTS_MAX = 'Fights: dangerous, keeps out of fights.'.length;

/** The largest a packet can get, in characters: the sum of every budget above. Checked by the playtest. */
export const PACKET_MAX_CHARS =
  200 + 120 + BUDGET.place + BUDGET.facts + 2 + 160 + BUDGET.exits + BUDGET.you + BUDGET.about + 1 + BUDGET.traits + 1 + BUDGET.standing + 1 + BUDGET.body + 1 + BUDGET.appearance + 9 + BUDGET.carrying + 1 + BUDGET.purse + 1 + BUDGET.power + 1 + (POWERS_MAX - 1) * (BUDGET.powerMore + 1) +
  BUDGET.peopleCards * (BUDGET.personParty + FIGHTS_MAX + 1 + BUDGET.temperament + 1 + BUDGET.body + 1 + BUDGET.appearance + 9 + BUDGET.facts + 2 + 3 * (BUDGET.knowledgeLine + 28)) + 'PEOPLE HERE\n'.length + BUDGET.alsoHere + 1 +
  BUDGET.storyFacts + 1 + BUDGET.contest + 1 + BUDGET.ending + 1 + BUDGET.pressing + 1 +
  'THREADS\n'.length + BUDGET.threads * (BUDGET.thread + 1) + BUDGET.alsoOpen + 1 + 2 * BUDGET.due + BUDGET.nearby + 1 +
  WORLD_SENT.seeds * (BUDGET.seed + 1) + WORLD_SENT.fronts * (BUDGET.front + 1) + WORLD_SENT.talk * (BUDGET.talk + 1) + RELICS_MAX * (BUDGET.relic + 1) +
  20 + CHAPTERS_SENT.full * (BUDGET.chapterFull + 70) + CHAPTERS_SENT.lines * (BUDGET.chapterLine + 16) + BUDGET.chapterSoFar + 30 +
  40 + BUDGET.lastScenes * (BUDGET.lastScene + 4);
