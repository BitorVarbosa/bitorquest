// Special attacks (decision 126): what each one costs in points and in energy, and whether it is allowed.
//
// A special attack raises Strength or Firepower by 2 a level for one blow, for energy. What can be added to it changes
// the blow (it pierces armour, finds the gap, hits everyone, waits for the moment near death) and its price. What it
// looks like is the player's and changes nothing: a slash of fire and a thunder touch with the same numbers are the
// same attack to the rules. The numbers follow the source: a point and an energy a level, and the modifiers its own.
import { t } from '../i18n';
import { SPECIAL_MODS, type SpecialAttack, type SpecialMod } from './types';

export interface SpecialModDef {
  /** Character points it adds to the attack's cost (or takes off it). */
  points: number;
  /** Energy it adds to each use (or takes off it). */
  energy: number;
  /** Only for attacks made with Firepower. */
  firepower?: true;
  /** What it does, in a few words, for the sheet. */
  does: string;
}

export const SPECIAL_MOD_INFO: Record<SpecialMod, SpecialModDef> = {
  wide: { points: 2, energy: 2, firepower: true, does: 'Hits every opponent at once, each defending on their own' },
  slow: { points: -1, energy: 0, firepower: true, does: 'Easy to see coming: the target defends at +2' },
  paralysing: { points: 1, energy: 2, does: 'A target it hurts tests Resistance or loses their next action, defenceless' },
  piercing: { points: 1, energy: 1, does: 'The target’s Armor counts 2 less' },
  dangerous: { points: 1, energy: 1, does: 'A 5 on the die is a critical too' },
  near_death: { points: -2, energy: -1, does: 'Can only be used when you are near death' },
  powerful: { points: 1, energy: 1, does: 'A critical triples Strength or Firepower instead of doubling it' },
  precise: { points: 1, energy: 0, does: 'Finds the gap, or homes in: the target’s Skill counts 2 less in defence' },
};

/** The names of the modifiers, for the sheet: translated where they are shown. */
export const SPECIAL_MOD_NAME: Record<SpecialMod, string> = {
  wide: 'Wide', slow: 'Slow', paralysing: 'Paralysing', piercing: 'Piercing', dangerous: 'Dangerous', near_death: 'Near death', powerful: 'Powerful', precise: 'Precise',
};

/** Special attacks a character may have, and the highest level one may reach. */
export const SPECIALS_MAX = 3;
export const SPECIAL_LEVEL_MAX = 5;
/** Strength or Firepower added for each level. */
export const SPECIAL_BONUS_PER_LEVEL = 2;

/** Character points a special attack costs: a point a level, with its modifiers; never less than 1. */
export function specialPoints(a: Pick<SpecialAttack, 'level' | 'mods'>): number {
  return Math.max(1, a.level + a.mods.reduce((sum, m) => sum + SPECIAL_MOD_INFO[m].points, 0));
}

/** What points a special attack cost when it was made, at level 1: raising it later is paid with experience. */
export function specialPointsAtStart(a: Pick<SpecialAttack, 'mods'>): number {
  return specialPoints({ level: 1, mods: a.mods });
}

/** Energy one use costs: one a level, with its modifiers; never less than 1. */
export function specialEnergy(a: Pick<SpecialAttack, 'level' | 'mods'>): number {
  return Math.max(1, a.level + a.mods.reduce((sum, m) => sum + SPECIAL_MOD_INFO[m].energy, 0));
}

/** What it adds to Strength or Firepower for its blow. */
export function specialBonus(a: Pick<SpecialAttack, 'level'>): number {
  return SPECIAL_BONUS_PER_LEVEL * a.level;
}

/** A special attack in a line, by the rules, in the interface language: what it adds, what a use costs, what was added to it. */
export function specialSummary(a: Pick<SpecialAttack, 'base' | 'level' | 'mods'>): string {
  const adds = a.base === 'firepower' ? t('+{n} Firepower', { n: specialBonus(a) }) : t('+{n} Strength', { n: specialBonus(a) });
  return [adds, t('{n} energy a use', { n: specialEnergy(a) }), ...a.mods.map((m) => t(SPECIAL_MOD_NAME[m]))].join(' · ');
}

export const isSpecialMod = (m: unknown): m is SpecialMod => (SPECIAL_MODS as readonly unknown[]).includes(m);

export type SpecialProblem = 'name' | 'level' | 'mods' | 'firepower' | 'slow_precise';

/** What is wrong with a special attack, or nothing. */
export function specialProblems(a: SpecialAttack, maxLevel = SPECIAL_LEVEL_MAX): SpecialProblem[] {
  const out: SpecialProblem[] = [];
  if (!a.name.trim()) out.push('name');
  if (!Number.isInteger(a.level) || a.level < 1 || a.level > maxLevel) out.push('level');
  if (a.mods.some((m) => !isSpecialMod(m)) || new Set(a.mods).size !== a.mods.length) out.push('mods');
  else if (a.base !== 'firepower' && a.mods.some((m) => SPECIAL_MOD_INFO[m].firepower)) out.push('firepower');
  // A blow easy to see coming that also finds the gap: the two undo each other, and only one is taken.
  if (a.mods.includes('slow') && a.mods.includes('precise')) out.push('slow_precise');
  return out;
}

/**
 * A special attack as the player or a model wrote it, made legal with as little change as possible: unknown modifiers
 * and those its kind cannot have are dropped, the level is brought into range. Null when there is nothing to keep.
 */
export function cleanSpecial(raw: unknown, id: string, maxLevel = SPECIAL_LEVEL_MAX): SpecialAttack | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof SpecialAttack, unknown>>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 40) : '';
  if (!name) return null;
  const base = r.base === 'firepower' ? 'firepower' : 'strength';
  const level = Math.max(1, Math.min(maxLevel, Number.isFinite(r.level) ? Math.round(r.level as number) : 1));
  const mods = [...new Set(Array.isArray(r.mods) ? r.mods.filter(isSpecialMod) : [])]
    .filter((m) => base === 'firepower' || !SPECIAL_MOD_INFO[m].firepower);
  const kept = mods.includes('slow') && mods.includes('precise') ? mods.filter((m) => m !== 'slow') : mods;
  return { id, name, text: typeof r.text === 'string' ? r.text.trim().slice(0, 160) : '', base, level, mods: kept };
}

/** The next free id for a special attack on a sheet. */
export function nextSpecialId(list: readonly Pick<SpecialAttack, 'id'>[]): string {
  let n = 1;
  while (list.some((a) => a.id === `s${n}`)) n += 1;
  return `s${n}`;
}
