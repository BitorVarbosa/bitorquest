// Tests: roll one die at or under a target. A 6 always fails. On a success the number rolled is the quality.
import { has, type Attribute, type Difficulty, type Sheet, type SkillName, type TableStyle } from './types';
import { roll, type Rng } from './rng';

export interface TestSpec {
  attribute: Attribute;
  /** The skill that applies, if any. The character may or may not have it. */
  skill?: SkillName | null;
  difficulty: Difficulty;
  /** Situational bonus or penalty, for example +1 for help from a companion. */
  modifier?: number;
  /** A short label for the roll log: "bluff past Captain Roth". */
  label?: string;
}

export type TestOutcome =
  | 'success' // it works
  | 'cost' // Story style: a failed roll becomes a success at a cost
  | 'forward' // Adventure style: a failure that still leaves a way forward
  | 'fail'; // it does not work

export interface TestResult {
  kind: 'test';
  attribute: Attribute;
  skill: SkillName | null;
  hasSkill: boolean;
  difficulty: Difficulty;
  /** Roll this or less. */
  target: number;
  /** The die that was rolled, or null when no roll was needed. */
  die: number | null;
  /** True when the roll itself succeeded (before the table style softens a failure). */
  passed: boolean;
  outcome: TestOutcome;
  /** On a pass: the number rolled, 1 to 5. Otherwise 0. */
  quality: number;
  /** Why there was no roll: an easy task for someone with the skill, or a target of 0 or less. */
  auto: 'success' | 'impossible' | null;
  label: string;
  /** Set when a destiny point bought a second roll: the die that was replaced. */
  rerolled?: number;
  /** Set when a destiny point made the test a critical before its die was thrown (decision 122): a success at its best, no die shown. */
  destiny?: true;
  /**
   * Set when a contest of force was decided by power scales, with no roll (decision 112): how many scales the
   * character stood above the other side (positive) or below it (negative).
   */
  scaled?: number;
}

// How the target moves with difficulty.
//                         easy   medium  hard
// has the skill           no roll  +1     -2
// no skill applies         +1       0     -2
// skill applies, lacks it   0      -1     -3
const LADDER: Record<'skilled' | 'raw' | 'unskilled', Record<Difficulty, number | 'auto'>> = {
  skilled: { easy: 'auto', medium: 1, hard: -2 },
  raw: { easy: 1, medium: 0, hard: -2 },
  unskilled: { easy: 0, medium: -1, hard: -3 },
};

export function testTarget(sheet: Sheet, spec: TestSpec): { target: number; hasSkill: boolean; auto: 'success' | 'impossible' | null } {
  const hasSkill = !!spec.skill && sheet.skills.includes(spec.skill);
  const row = !spec.skill ? 'raw' : hasSkill ? 'skilled' : 'unskilled';
  const step = LADDER[row][spec.difficulty];
  if (step === 'auto') return { target: 6, hasSkill, auto: 'success' };
  // Traits that make a kind of test a point easier or harder: Keen Senses for noticing, Iron Will for holding out; Genius
  // for anything done with a skill one has; Blind and Deaf for noticing (decision 126).
  const noticing = spec.skill === 'Investigation';
  const trait = (noticing && has(sheet.advantages, 'keen senses') ? 1 : 0)
    + (spec.attribute === 'resistance' && has(sheet.advantages, 'iron will') ? 1 : 0)
    + (hasSkill && has(sheet.advantages, 'genius') ? 1 : 0)
    - (noticing && has(sheet.disadvantages, 'blind') ? 1 : 0)
    - (noticing && has(sheet.disadvantages, 'deaf') ? 1 : 0);
  const target = sheet[spec.attribute] + step + trait + (spec.modifier ?? 0);
  return { target, hasSkill, auto: target <= 0 ? 'impossible' : null };
}

function soften(style: TableStyle): TestOutcome {
  return style === 'story' ? 'cost' : style === 'adventure' ? 'forward' : 'fail';
}

export function runTest(sheet: Sheet, spec: TestSpec, style: TableStyle, rng: Rng): TestResult {
  const { target, hasSkill, auto } = testTarget(sheet, spec);
  const base = {
    kind: 'test' as const,
    attribute: spec.attribute,
    skill: spec.skill ?? null,
    hasSkill,
    difficulty: spec.difficulty,
    target,
    label: spec.label ?? '',
  };
  if (auto === 'success') return { ...base, die: null, passed: true, outcome: 'success', quality: 3, auto };
  if (auto === 'impossible') return { ...base, die: null, passed: false, outcome: soften(style), quality: 0, auto };
  const die = roll(rng);
  const passed = die !== 6 && die <= target;
  return { ...base, die, passed, outcome: passed ? 'success' : soften(style), quality: passed ? die : 0, auto: null };
}

/**
 * A contest of force against someone of another power scale (decision 112): no roll, the higher side wins. A loss is
 * softened by the table style, as a test no roll could pass is; a win is of the best quality.
 */
export function scaleTest(sheet: Sheet, spec: TestSpec, gap: number, style: TableStyle): TestResult {
  const { hasSkill } = testTarget(sheet, spec);
  const won = gap > 0;
  return {
    kind: 'test', attribute: spec.attribute, skill: spec.skill ?? null, hasSkill, difficulty: spec.difficulty, target: 0, label: spec.label ?? '',
    die: null, passed: won, outcome: won ? 'success' : soften(style), quality: won ? 5 : 0, auto: won ? 'success' : 'impossible', scaled: gap,
  };
}

/**
 * Hazards: what a test is taken against when failing it would hurt the body by itself (a fall, fire, a trap,
 * poison, icy water), as the referee judges it. A person is never a hazard: that is a fight. In dice, after the
 * source's falling rule (one die for each ten metres): minor is a short fall, a burn, smoke; serious a long
 * fall, a burning house, a strong poison.
 */
export const HAZARD_DICE = { minor: 1, serious: 3 } as const;
export type Hazard = keyof typeof HAZARD_DICE;

/**
 * What a hazard costs after a test against it: nothing on a success. Otherwise its dice, less Armor when the test
 * was on Skill or Strength (dodging a fall, getting clear of a trap: a hardened body takes the edge off what lands);
 * a test on Armor or Resistance has measured that toughness already, and poison ignores Armor, as in the source.
 * Halved under the Story style, where a failure is a success at a cost. `dealt` never leaves the character below 1
 * hit point: a hazard hurts, it never brings anyone down (fights do). `raw` is what it would have cost without that.
 */
export function hazardDamage(hazard: Hazard, result: Pick<TestResult, 'outcome' | 'attribute'>, sheet: Pick<Sheet, 'armor' | 'hp'>, rng: Rng): { raw: number; dealt: number } {
  if (result.outcome === 'success') return { raw: 0, dealt: 0 };
  let dice = 0;
  for (let i = 0; i < HAZARD_DICE[hazard]; i++) dice += roll(rng);
  const armor = result.attribute === 'skill' || result.attribute === 'strength' ? sheet.armor : 0;
  let raw = Math.max(0, dice - armor);
  if (result.outcome === 'cost') raw = Math.ceil(raw / 2);
  return { raw, dealt: Math.max(0, Math.min(raw, sheet.hp - 1)) };
}

/**
 * A test made a critical with a destiny point before its die was thrown (decision 122, after the source's automatic
 * success "bought before rolling", never for a test no roll could pass): it succeeds at its best, quality 5. A 6 is not
 * shown, since a 6 always fails a test.
 */
export function criticalTest(previous: TestResult): TestResult {
  return { ...previous, die: null, passed: true, outcome: 'success', quality: 5, auto: null, destiny: true };
}

/** A destiny point buys one new roll of a test that was actually rolled. */
export function rerollTest(previous: TestResult, style: TableStyle, rng: Rng): TestResult {
  if (previous.die === null) return previous;
  const die = roll(rng);
  const passed = die !== 6 && die <= previous.target;
  return { ...previous, die, passed, outcome: passed ? 'success' : soften(style), quality: passed ? die : 0, rerolled: previous.die };
}
