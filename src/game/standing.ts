// How the protagonist measures up in a fight, for the narrator (STANDING, on the YOU line).
//
// The narrator is never told numbers, and "Strength 5 Skill 4" means nothing to it without something to
// measure it against: a hero meant to be overwhelming was hurt by a barista. So code plays the hero, at
// full health, against one of this world's weak, able and dangerous fighters (the numbers world.ts gives
// those words), a few hundred times each, and puts the result into words that match the "Fights:" word on
// every card. The dice are its own, seeded from the hero's numbers: never the story's (decisions 27 and
// 48), and the same sheet always gives the same words. Worked out again only when the numbers change.
import { WARD_RANK, abilityCost, commandOf, fightsAtRange, has, libraryFor, makeRng, maxEnergy, maxHp, specialBonus, specialEnergy, winChance, type FightKit, type NewCombatant, type Sheet, type Strike } from '../engine';
import { SCALE_STEP, type Scale } from './scales';
import { fightStats, type FighterLevel } from './world';
import type { Story, World } from './types';

/** The id the protagonist fights under. */
export const HERO_FIGHTER = 'you';

/**
 * The protagonist as a fighter: as they stand now, or (`full`) rested, with every hit point and all
 * their energy. The same fighter a real fight is started with (Session.startFight).
 */
export function heroFighter(story: Story, full = false): NewCombatant {
  const p = story.protagonist;
  const s = p.sheet;
  return sheetFighter(s, story.world, p.scale, p.name, full ? maxHp(s) : s.hp, full ? maxEnergy(s) : s.energy);
}

/**
 * A sheet as a fighter: the protagonist in play, or a hero still being made (decision 121). Its fields are in the order
 * STANDING's dice are seeded from, so the same sheet always gives the same words.
 */
function sheetFighter(s: Sheet, world: Pick<World, 'rules' | 'disciplines' | 'library'>, scale: Scale | undefined, name: string, hp: number, energy: number): NewCombatant {
  const mode = world.rules.powers;
  const command = commandOf(s, mode, libraryFor(world.library));
  // The moves of a gift, and the abilities as this world knows them (its own among them): what each one is goes with the fighter.
  const moves = command.filter((a) => a.own || a.named);
  const ward = wardOf(s, world);
  return {
    id: HERO_FIGHTER, name, side: 'you', isProtagonist: true, strength: s.strength, skill: s.skill, armor: s.armor, firepower: s.firepower,
    // Whoever is better at range fights at range.
    ...(fightsAtRange(s) ? { ranged: true } : {}),
    hp, hpMax: maxHp(s), quick: s.advantages.includes('Quick Reflexes'), energy,
    abilities: command.map((a) => a.id),
    costs: Object.fromEntries(command.map((a) => [a.id, abilityCost(a, mode)])),
    // Looked up before the library, so a fight uses the world's names and its own abilities.
    ...(moves.length ? { own: Object.fromEntries(moves.map((a) => [a.id, a])) } : {}),
    // Their power scale (decision 112), their ward if their power has one, and the disciplines they practise (a way through someone else's).
    ...(scale ? { scale: SCALE_STEP[scale] } : {}),
    ...(ward ? { ward } : {}),
    ...((s.arts ?? []).some((a) => a.source === 'taught') ? { trains: (s.arts ?? []).filter((a) => a.source === 'taught').map((a) => a.id) } : {}),
    ...fightKit(s),
  };
}

/**
 * What a sheet brings to a fight beyond its numbers (decision 126): special attacks, the moves of advantages that work
 * there, and the drawbacks that bite there. Only what the sheet has; nothing for an ordinary one.
 */
export function fightKit(s: Sheet): FightKit & Pick<NewCombatant, 'fury'> {
  const a = s.advantages;
  const d = s.disadvantages;
  const focuses = ([['hidden power', 'hidden'], ['charged shot', 'charge'], ['last reserves', 'rally']] as const).filter(([k]) => has(a, k)).map(([, f]) => f);
  const flurry = ([['multiple attack', 'strength'], ['multiple shot', 'firepower']] as const).filter(([k]) => has(a, k)).map(([, b]) => b);
  const strikes: Strike[] = (s.attacks ?? []).map((x) => ({ id: x.id, name: x.name, base: x.base, bonus: specialBonus(x), cost: specialEnergy(x), mods: [...x.mods] }));
  return {
    resistance: s.resistance,
    ...(strikes.length ? { strikes } : {}),
    ...(flurry.length ? { flurry } : {}),
    ...(has(a, 'paralysis') ? { paralysis: true as const } : {}),
    ...(focuses.length ? { focuses } : {}),
    ...(has(a, 'regeneration') ? { regen: 1 } : {}),
    ...(has(a, 'magic resistance') ? { resists: true as const } : {}),
    ...(has(a, 'acceleration') ? { fleet: true as const } : {}),
    ...(has(d, 'fury') ? { fury: true as const } : {}),
    // A name people know, for good or ill, gives the weak point away from the start.
    ...(has(d, 'weak point') ? { weak: has(a, 'good name') || has(d, 'bad name') ? 'known' as const : 'hidden' as const } : {}),
    ...(has(d, 'limited ammo') && s.firepower > 0 ? { ammo: 3 * s.firepower } : {}),
    ...(has(d, 'vengeful power') ? { vengeful: true as const } : {}),
    ...(has(d, 'tormented') ? { tormented: true as const } : {}),
    ...(has(d, 'blind') ? { blind: true as const } : {}),
  };
}

/**
 * The protagonist's ward (decision 112): their own power's, from rank 2, in a world of gifts, with its way through when
 * that is a discipline of the world (else it only halves). Null when they have none that works.
 */
export function heroWard(story: Story): { through: string | null } | null {
  return wardOf(story.protagonist.sheet, story.world);
}

function wardOf(s: Sheet, world: Pick<World, 'rules' | 'disciplines'>): { through: string | null } | null {
  const g = s.gift;
  if (world.rules.powers !== 'gift' || !g || !g.kinds.includes('ward') || g.rank < WARD_RANK) return null;
  return { through: g.through && (world.disciplines ?? []).some((d) => d.id === g.through) ? g.through : null };
}

/**
 * How a hero still being made measures up, one against one (decision 121): against a weak, an able and a dangerous
 * fighter of their own scale, at full health, played as STANDING plays a hero in play, with the chance of winning each
 * and its words. What the player sees beside the level they choose: how much stronger they are than people here.
 */
export function measureSheet(s: Sheet, world: Pick<World, 'rules' | 'disciplines' | 'library'>, scale?: Scale): { level: (typeof MEASURED)[number]; chance: number; words: string }[] {
  const hero = sheetFighter(s, world, scale && scale !== 'ordinary' ? scale : undefined, '', maxHp(s), maxEnergy(s));
  const key = JSON.stringify(hero, (k, v) => (k === 'name' ? undefined : v));
  return MEASURED.map((level) => {
    const foe: NewCombatant = { id: `measure_${level}`, name: level, side: 'foe', ...fightStats(level), ...(hero.scale ? { scale: hero.scale } : {}) };
    const chance = winChance([hero, foe], makeRng(hashOf(`${key}|${level}`)), RUNS);
    return { level, chance, words: standingWords(chance) };
  });
}

/** The fighters the hero is measured against, in the words the cards use. */
export const MEASURED: readonly Exclude<FighterLevel, 'no'>[] = ['weak', 'able', 'dangerous'];

/** Fights played against each of them. Enough to tell "an even fight" from "usually yours". */
const RUNS = 300;

/** What a chance of winning one against one is called. The words are the narrator's; the edges are ours. */
export function standingWords(chance: number): string {
  if (chance >= 0.95) return 'no match for you';
  if (chance >= 0.7) return 'a fight you usually win';
  if (chance >= 0.35) return 'an even fight';
  if (chance >= 0.1) return 'usually too much for you';
  return 'far beyond you';
}

/** A number from a string (FNV-1a), to seed the dice of a measurement. */
function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** Words already worked out, by the hero's fighter as JSON. A few dozen sheets at most in a session. */
const known = new Map<string, string>();

/**
 * 'STANDING one against one, by "Fights:": weak, no match for you; able, a fight you usually win; dangerous,
 * an even fight.' Keyed to the words on the cards, so that "weak" reads as a rating and not as frailty. Fixed
 * for a given fighter: the same numbers give the same line.
 */
export function standingLine(story: Story): string {
  const hero = heroFighter(story, true);
  const key = JSON.stringify(hero, (k, v) => (k === 'name' ? undefined : v));
  const had = known.get(key);
  if (had !== undefined) return had;
  const words = MEASURED.map((level) => {
    // Of the hero's own scale: a card names a scale only where it differs from the hero's (cards.ts fightsLine).
    const foe: NewCombatant = { id: `measure_${level}`, name: level, side: 'foe', ...fightStats(level), ...(hero.scale ? { scale: hero.scale } : {}) };
    return standingWords(winChance([hero, foe], makeRng(hashOf(`${key}|${level}`)), RUNS));
  });
  const line = `STANDING one against one, by "Fights:": weak, ${words[0]}; able, ${words[1]}; dangerous, ${words[2]}.`;
  if (known.size > 64) known.clear();
  known.set(key, line);
  return line;
}
