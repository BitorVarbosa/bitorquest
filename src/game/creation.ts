// From a finished world to a story being played: a character for it, then the story itself.
//
// A character may be proposed by the model from the player's one-line premise. Whatever comes back is
// passed through the same rules as a hand-made one (engine/character.ts `repair`), so nothing illegal
// reaches a story: the proposal is a starting point the player edits, never something to be trusted.
import {
  ancestryOf, check, levelName, repair, sheetOf, traitDef,
  type CharacterDraft, type CreationRules, type Gift, type Path, type TableStyle,
  type PowerLevel,
} from '../engine';
import { t, tl } from '../i18n';
import { ABOUT_MAX, APPEARANCE_MAX, CARD_MAX, LOOK_MAX, clip } from './cards';
import { BudgetReached } from './builder';
import { HERO_KEY, ageEditProblem, ageOf, cleanAge, cleanBuild, isMinor, loveToFriendship, parseHeight, setDetails, type Details } from './details';
import { STARTING_MONEY, currenciesOf, startingIn } from './money';
import type { OwnOpening } from './ownStart';
import { strangerWorld } from './stranger';
import { heroScales, holdScales, type Scale } from './scales';
import { characterRequest, type CharacterOut } from './llm/architect';
import { costOf } from './llm/models';
import type { ModelChoice } from './llm/requests';
import type { Transport } from './llm/transport';
import type { Budget } from './session';
import type { StorySeed } from './story';
import type { Item, Person, Protagonist, StorySettings, UsageEntry, World, WorldTemplate } from './types';
import { DESTINY_BY_STYLE, creationRules } from './world';

/** The longest the player's own words on who they play are kept with a story (decision 102). */
export const PREMISE_MAX = 4000;

export interface CharacterProposal {
  draft: CharacterDraft;
  /** What they own that matters: a name and a line each. No numbers. */
  carrying: { name: string; text: string }[];
  /** Why each part was chosen, for showing next to it. Null for a character the player made from nothing. */
  reasons: { attributes: string; paths: string; skills: string; traits: string } | null;
  /** What had to be changed to make the proposal fit the rules, in words. */
  changes: string[];
  /** How they look at a glance, and in full. The player may change both. */
  look: string;
  appearance: string;
  /** Who they are, in a few sentences, for the narrator to keep in view (Protagonist.about). The player may change it. */
  about: string;
  /** Their age in years (null: not known yet, and the player must give one to begin), height in centimetres (null: not known) and build ('' for none). The player may change all three. */
  age: number | null;
  height: number | null;
  build: string;
}

const PATH_NAMES: readonly string[] = ['fire', 'water', 'air', 'earth', 'light', 'dark'];
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Turn the model's answer into a legal character for this world. `name` is the player's own, when they gave one: it wins. */
export function proposalFrom(out: CharacterOut, rules: CreationRules, name: string): CharacterProposal {
  const paths: Partial<Record<Path, number>> = {};
  for (const p of Array.isArray(out?.paths) ? out.paths : []) if (p && PATH_NAMES.includes(p.path)) paths[p.path] = Math.max(paths[p.path] ?? 0, num(p.level));
  const raw: CharacterDraft = {
    name: name.trim() || clip(typeof out?.name === 'string' ? out.name : '', 40),
    line: clip(typeof out?.line === 'string' ? out.line : '', 120),
    ancestry: typeof out?.ancestry === 'string' ? out.ancestry : '',
    attributes: { strength: num(out?.strength), skill: num(out?.skill), resistance: num(out?.resistance), armor: num(out?.armor), firepower: num(out?.firepower) },
    paths,
    skills: list(out?.skills) as CharacterDraft['skills'],
    advantages: list(out?.advantages).map((t) => clip(t, 60)),
    disadvantages: list(out?.disadvantages).map((t) => clip(t, 60)),
    abilities: list(out?.abilities),
    // Whatever was proposed as a power of their own goes to `repair` as it came: the rules cut it to what is allowed.
    ...(out?.gift && typeof out.gift === 'object' ? { gift: out.gift as unknown as Gift } : {}),
  };
  const { draft, changes } = repair(raw, rules);
  const seen = new Set<string>();
  const carrying = (Array.isArray(out?.carrying) ? out.carrying : [])
    .filter((c) => c && typeof c.name === 'string' && c.name.trim() && !seen.has(c.name.trim().toLowerCase()) && !!seen.add(c.name.trim().toLowerCase()))
    .slice(0, 5).map((c) => ({ name: clip(c.name, 40), text: clip(typeof c.text === 'string' ? c.text : '', 110) }));
  const r = out?.reasons;
  const reasons = r && typeof r === 'object'
    ? { attributes: clip(String(r.attributes ?? ''), 160), paths: clip(String(r.paths ?? ''), 160), skills: clip(String(r.skills ?? ''), 160), traits: clip(String(r.traits ?? ''), 160) }
    : null;
  const look = clip(typeof out?.look === 'string' ? out.look : '', LOOK_MAX);
  const appearance = clip(typeof out?.appearance === 'string' ? out.appearance : '', APPEARANCE_MAX);
  const about = clip(typeof out?.about === 'string' ? out.about : '', ABOUT_MAX);
  // An age, height or build that cannot be used is left for the player to give.
  return { draft, carrying, reasons, changes, look, appearance, about, age: cleanAge(out?.age), height: parseHeight(out?.height_cm), build: cleanBuild(out?.build) ?? '' };
}

export interface ProposeDeps {
  transport: Transport;
  models: () => ModelChoice;
  budget: Budget;
  now: () => number;
}

/**
 * Ask for a character that fits the premise. One small request. Throws BudgetReached when today's
 * limit is reached, and the transport's error when the request does not go through: the caller then
 * offers an empty sheet, which costs nothing.
 */
export async function proposeCharacter(
  world: World, who: { premise: string; name: string; /** The level the player chose for this hero (decision 121). */ level?: PowerLevel }, deps: ProposeDeps, ledger = `world:${world.id}`,
): Promise<{ proposal: CharacterProposal; usage: UsageEntry }> {
  const { budget } = deps;
  if (budget.spentToday() >= budget.cap()) throw new BudgetReached();
  const rules = creationRules(world, who.level);
  const res = await deps.transport.send(characterRequest(world, who, rules.level, deps.models()));
  const usage: UsageEntry = { at: deps.now(), role: 'architect', model: res.model, ...res.usage, cost: res.cost ?? costOf(res.model, res.usage), simulated: res.simulated };
  budget.record(usage, ledger);
  // No usable answer is not an error: the player gets an empty sheet with their name on it.
  const proposal = res.parsed
    ? proposalFrom(res.parsed as CharacterOut, rules, who.name)
    : { draft: { ...repair({ name: who.name, line: '', ancestry: '', attributes: { strength: 0, skill: 0, resistance: 0, armor: 0, firepower: 0 }, paths: {}, skills: [], advantages: [], disadvantages: [], abilities: [] }, rules).draft }, carrying: [], reasons: null, changes: [t('The world builder gave no usable character; this sheet is empty.')], look: '', appearance: '', about: '', age: null, height: null, build: '' };
  return { proposal, usage };
}

// ---------- Starting the story ----------

/** Common coins a new character has. Wealth and Poor change it; nothing else does. What that is in the world's own money is money.ts's. */
export const STARTING_SILVER = STARTING_MONEY;
/** Bandages a new character carries, by table style. Each restores 5 hit points. */
export const STARTING_DRESSINGS: Record<TableStyle, number> = { story: 2, adventure: 1, brutal: 0 };

const slug = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);

export interface StartOptions {
  /** The new story's id (the app makes sure it is free). */
  id: string;
  /** Where the dice start. */
  seed: number;
  /** A title other than the one the world suggests. */
  title?: string;
  /** Settings changed for this story. The table style may differ from the world's usual one; powers may not. */
  settings?: Partial<StorySettings>;
  /** How earlier heroes of this world are remembered in it: one line each, from the end of their stories. */
  legends?: string[];
  /** Who the player said they would play, in their own words: kept with the story for later requests. */
  premise?: string;
  /**
   * How the story begins in its world (decision 108): as the world was built, its first hero's start, with its
   * opening, companions and ties; or as a stranger, where the world began, with nobody known and nothing begun.
   */
  start?: 'first' | 'stranger' | 'own';
  /**
   * For a stranger's start or one of the player's own: the world as they find it (stranger.ts), with what spoke of the
   * first hero rewritten, and for their own start, that start written in (ownStart.ts). The clean copy alone when absent.
   */
  world?: World;
  /** For a start of the player's own (decision 111): how the story opens, written for this hero. */
  own?: OwnOpening;
}

/**
 * A person as the player described them: before the story began (a companion at their side), or on
 * their profile between turns. Look, appearance and card replace the world builder's words when they
 * are not empty. The rest, when given, follow details.ts: an emptied height, build or temperament is
 * taken away, and an age changes only as ageEditProblem allows. Not given: left as it was.
 */
export interface Described {
  look: string;
  appearance: string;
  card: string;
  /** In whole years; null when the field was emptied. */
  age?: number | null;
  /** In whole centimetres; null when the field was emptied. */
  height?: number | null;
  build?: string;
  /** A list, or the words as typed, separated by commas. */
  temperament?: string[] | string;
}

/**
 * Put the player's words on a person: how they look at a glance, in full, who they are, and their age,
 * height, build and temperament. `day` is the story's day (1 before a story begins): an age is true on
 * it. An age the rules do not let the player give is left as it was, the rest is still put on, and the
 * reason is returned (in English, for t()); otherwise null. Someone made younger than 18 is nobody's
 * love from then on: a romance becomes a friendship.
 */
export function describe(p: Person, d: Partial<Described>, day = 1): string | null {
  if (d.look?.trim()) p.look = clip(d.look.trim(), LOOK_MAX);
  if (d.appearance?.trim()) p.appearance = clip(d.appearance.trim(), APPEARANCE_MAX);
  if (d.card?.trim()) p.card = clip(d.card.trim(), CARD_MAX);
  const today = { clock: { day } };
  // Whether the game is under way or not makes no difference for a person: only the protagonist may be made older at creation.
  const problem = d.age === undefined ? null : ageEditProblem(ageOf(p, today), cleanAge(d.age), 'play', 'person');
  const details: Details = {};
  if (d.age !== undefined && !problem) details.age = d.age;
  if (d.height !== undefined) details.height = d.height;
  if (d.build !== undefined) details.build = d.build;
  if (d.temperament !== undefined) details.temperament = d.temperament;
  setDetails(p, details, day, p.id);
  if (p.kind === 'romance' && isMinor(ageOf(p, today))) p.kind = 'friendship';
  return problem;
}

/** Who starts a story in this world at the protagonist's side: as many as the table allows, in the world's order. */
export function startingCompanions(template: WorldTemplate): Person[] {
  return Object.values(template.world.people).filter((p) => p.inParty).slice(0, template.table.companions);
}

/** The day a story begun from a built world starts on. */
const FIRST_DAY = 1;

/**
 * Everything a new story starts from: day 1, chapter 1, the world's opening thread, a full sheet.
 * Throws when the character does not pass the rules of the world, or has no age: a story never starts
 * with an illegal sheet, nor without knowing whether its protagonist is under 18.
 */
export function startSeed(
  template: WorldTemplate,
  character: Pick<CharacterProposal, 'draft' | 'carrying'> & Pick<Details, 'age' | 'height' | 'build'> & { look?: string; appearance?: string; about?: string; companions?: Record<string, Described>; scale?: Scale; /** The level the player chose (decision 121). */ level?: PowerLevel },
  opts: StartOptions,
): StorySeed {
  const rules = creationRules(template.world, character.level);
  const found = check(character.draft, rules);
  // Shown to the player who pressed Start, in the interface language.
  if (!found.ok) throw new Error(t('the character cannot start a story: {problem}', { problem: found.problems[0]?.text ?? t('it does not fit the rules') }));
  // Whether the story may have romance at all turns on it.
  const age = cleanAge(character.age);
  if (age === null) throw new Error(t('the character cannot start a story: {problem}', { problem: t('Give your character an age.') }));
  const settings: StorySettings = { style: template.world.rules.style, ...template.table, ...opts.settings };
  // What is written into the story is in the story's language.
  const l = settings.language;
  // The story plays in its own copy of the world, with the table style chosen for this story.
  // A stranger finds the world as a newcomer does (stranger.ts); anyone else, as it was built for its first hero.
  const stranger = opts.start === 'stranger';
  // A start of the player's own: a stranger's clean copy, with this hero's start written into it (ownStart.ts).
  const own = opts.start === 'own' ? opts.own ?? null : null;
  const fresh = stranger || opts.start === 'own';
  const world = structuredClone(fresh ? opts.world ?? strangerWorld(template.world, settings.language) : template.world);
  world.rules.style = settings.style;
  world.rules.destinyPerChapter = DESTINY_BY_STYLE[settings.style];
  // Nobody more than the table allows starts at the protagonist's side.
  let beside = 0;
  for (const p of Object.values(world.people)) if (p.inParty && ++beside > settings.companions) { p.inParty = false; p.met = false; }
  // How the player said the companions look and who they are, where they said it. An age the rules refuse
  // was shown to the player as they typed it; here it is simply left as the world builder wrote it.
  for (const [id, d] of Object.entries(character.companions ?? {})) { const p = world.people[id]; if (p?.inParty) describe(p, d, FIRST_DAY); }
  // Nobody known to be under 18 is anyone's love. A protagonist under 18 has no romance in their story at
  // all: the setting is off for it (as the narrator's instructions follow the settings alone), and every
  // love in its world is a friendship.
  const minor = isMinor(age);
  if (minor) settings.romance = false;
  loveToFriendship(world, FIRST_DAY, minor);
  // Power scales as the world has them now (decision 112): the library may have lowered or switched them off since its people were made.
  holdScales(world);
  // Earlier heroes of this world, as it remembers them.
  if (opts.legends?.length) world.legends = [...(world.legends ?? []), ...opts.legends.map((x) => clip(x, 200))].slice(-3);

  const sheet = sheetOf(character.draft, rules);
  const has = (key: string) => [...sheet.advantages, ...sheet.disadvantages].some((t) => traitDef(t)?.name.toLowerCase() === key);
  const taken = new Set<string>();
  const items: Item[] = character.carrying.slice(0, 5).map((c, i) => {
    let id = slug(c.name) || `thing_${i + 1}`;
    while (taken.has(id)) id = `${id}_${i + 1}`;
    taken.add(id);
    return { id, name: c.name, kind: 'gear', text: c.text, qty: 1 };
  });
  const dressings = STARTING_DRESSINGS[settings.style];
  if (dressings > 0) items.push({ id: 'dressing', name: tl(l, 'Bandages and salve'), kind: 'consumable', text: tl(l, 'Restores 5 hit points.'), qty: dressings, heal: 5 });
  // Money: the world's common money, as much as Wealth or Poor say. A world without money gives none.
  const first = currenciesOf(world, l)[0];
  const wealth = has('wealth') ? 'wealthy' : has('poor') ? 'poor' : 'usual';
  const coins = first ? startingIn(wealth, first) : 0;
  const destiny = world.rules.destinyPerChapter;
  const hour = Math.max(0, Math.min(23, Math.round(own?.hour ?? template.opening.hour ?? 9)));
  const protagonist: Protagonist = {
    name: character.draft.name.trim(), line: character.draft.line.trim() || tl(l, 'someone of {world}', { world: template.world.name }),
    ancestry: ancestryOf(character.draft, rules).name, level: levelName(rules.level), sheet,
    destiny, destinyMax: destiny, xp: 0, xpEarned: 0, items,
    silver: coins, purse: first ? { [first.id]: coins } : {},
    ...(character.look?.trim() ? { look: clip(character.look, LOOK_MAX) } : {}),
    ...(character.appearance?.trim() ? { appearance: clip(character.appearance, APPEARANCE_MAX) } : {}),
    ...(character.about?.trim() ? { about: clip(character.about, ABOUT_MAX) } : {}),
    // Their power scale (decision 112): free, up to the highest the world allows a starting hero.
    ...(character.scale && character.scale !== 'ordinary' && heroScales(template.world).includes(character.scale) ? { scale: character.scale } : {}),
  };
  // What a stranger could take up where they arrive: a situation planted there, or in a place inside it.
  const hereNow = stranger ? (world.seeds ?? []).find((s) => !s.over && (s.placeId === world.startPlace || world.places[s.placeId]?.parent === world.startPlace))?.title ?? null : null;
  // Their age as a birth day, counted from the story's first day; their height and build.
  setDetails(protagonist, { age, height: character.height ?? null, build: character.build ?? null }, FIRST_DAY, HERO_KEY);
  return {
    id: opts.id,
    title: (opts.title ?? (own?.title || (fresh ? template.world.name : template.opening.title))).trim() || template.world.name,
    world,
    protagonist,
    clock: { day: FIRST_DAY, minute: hour * 60 },
    chapter: { n: 1, title: (own ? own.chapter : fresh ? '' : template.opening.chapter.trim()) || tl(l, stranger ? 'Arrival' : 'Chapter One'), fromDay: FIRST_DAY },
    chapters: [],
    // A stranger has no task given them: the world offers, and the player leads.
    threads: (() => {
      // Their own start sets its own task, or none for a player who would rather wander.
      const main = own ? own.thread ?? '' : stranger ? '' : template.opening.thread.trim();
      return main ? [{ id: 'main', title: main, kind: 'main' as const, status: 'open' as const, next: null, clues: [], since: FIRST_DAY }] : [];
    })(),
    commitments: [],
    events: [],
    summary: '',
    settings,
    sceneNumber: 1,
    turnsBefore: 0,
    seed: opts.seed,
    ...(own
      ? { opening: own.line, openingUrgent: own.urgent }
      : stranger
      ? { opening: `${protagonist.name} has just arrived at ${world.places[world.startPlace]?.name ?? world.name}, a stranger here: nobody knows them yet, and nobody has asked anything of them.${hereNow ? ` Here, something is going on that they could take up: ${hereNow}.` : ''}`, openingUrgent: false }
      : template.opening.line.trim() ? { opening: template.opening.line.trim() } : {}),
    ...(!fresh && template.opening.line.trim() && typeof template.opening.urgent === 'boolean' ? { openingUrgent: template.opening.urgent } : {}),
    ...(opts.premise?.trim() ? { premise: clip(opts.premise, PREMISE_MAX) } : {}),
    ...(opts.start ? { start: opts.start } : {}),
  };
}
