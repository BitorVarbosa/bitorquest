// Decision 116: fewer and fairer tests. The owner, on the Story style, was asked for an Investigation test at medium to
// walk up to a clerk in front of them ("You need 1 or less"). The referee was never told the table style, had nothing
// making it say what failing would cost, was told to name a skill the hero lacks (which costs a point), and "medium by
// default". Now the referee is told the style, says what is at stake before any check, and the engine drops a check
// whose stakes are nothing, unless someone resists, a hazard is there, or the task is hard.
import { describe, expect, it } from 'vitest';
import { STYLE_TESTS, refereeSystem } from '../src/game/llm/prompts';
import { RefereeOut } from '../src/game/llm/schemas';
import { nothingAtStake, stakesOf } from '../src/game/session';
import { harness } from './helpers';

const REF = { fight: null, check: null, targets: [] as string[], mentions: [], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5, why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false };
const check = (over: Record<string, unknown> = {}) => ({ attribute: 'skill', skill: 'Investigation', difficulty: 'medium', label: 'approach the clerk', opposed_by: null, hazard: null, ...over });
const narrated = (h: ReturnType<typeof harness>) => h.requests.filter((r) => r.role === 'narrator');
const lastNote = (h: ReturnType<typeof harness>): string => String(narrated(h).at(-1)!.params.messages.at(-1)!.content);
const checks = (h: ReturnType<typeof harness>) => h.session.lastTurn!.beats.filter((b) => b.type === 'check');

describe('the referee is told the table style', () => {
  it('says how often to test, by style, and to say what is at stake first', () => {
    for (const style of ['story', 'adventure', 'brutal'] as const) {
      const text = refereeSystem('focus', style);
      expect(text).toContain(STYLE_TESTS[style]);
      expect(text).toContain('First say in "stakes" what failing would cost');
      expect(text).toContain('walking up to someone');
      expect(text).not.toContain('medium by default');
      expect(text).not.toContain('Name the skill that applies even if the character does not have it');
    }
    expect(STYLE_TESTS.story).toContain('dramatic moment');
    expect(STYLE_TESTS.brutal).toContain('every real risk');
  });

  it('is sent the story\'s own style', async () => {
    const h = harness();
    h.session.story.settings.style = 'story';
    await h.session.submit('I look around.');
    const req = h.requests.find((r) => r.role === 'referee')!;
    expect(String(req.params.system)).toContain(STYLE_TESTS.story);
  });

  it('asks for stakes before the check, in the answer\'s shape', () => {
    const keys = Object.keys(RefereeOut.shape);
    expect(keys.indexOf('stakes')).toBeGreaterThan(keys.indexOf('kind'));
    expect(keys.indexOf('stakes')).toBeLessThan(keys.indexOf('check'));
    expect(RefereeOut.safeParse({ ...REF, kind: 'act', stakes: null }).success).toBe(true);
  });
});

describe('what is at stake', () => {
  it('is read as nothing when it is null, empty, or a word for nothing', () => {
    for (const s of [null, '', '  ', 'none', 'Nothing.', 'n/a', 'nada', '-']) expect(stakesOf({ stakes: s })).toBeNull();
    expect(stakesOf({ stakes: 'the guard raises the alarm' })).toBe('the guard raises the alarm');
    expect(nothingAtStake({ stakes: null })).toBe(true);
    expect(nothingAtStake({ stakes: 'she shuts the door' })).toBe(false);
    // An answer written before the field existed keeps its check.
    expect(nothingAtStake({ kind: 'act' })).toBe(false);
  });
});

describe('a check with nothing at stake', () => {
  it('is dropped: no die, no roll in the log, nothing to the narrator', async () => {
    const h = harness();
    const rolls = h.session.story.rolls.length;
    h.referee.push({ ...REF, kind: 'act', stakes: null, check: check() });
    await h.session.submit('I approach the clerk.');
    expect(checks(h)).toHaveLength(0);
    expect(h.session.story.rolls.length).toBe(rolls);
    expect(lastNote(h)).not.toContain('check:');
  });

  it('is dropped when the referee writes "nothing" instead of null', async () => {
    const h = harness();
    h.referee.push({ ...REF, kind: 'talk', stakes: 'Nothing', check: check({ skill: null }) });
    await h.session.submit('I say good morning to the clerk.');
    expect(checks(h)).toHaveLength(0);
  });

  it('is kept when someone resists, a hazard is there, or the task is hard', async () => {
    for (const over of [{ opposed_by: 'roth' }, { hazard: 'minor' }, { difficulty: 'hard' }]) {
      const h = harness();
      h.session.story.protagonist.sheet.skill = 5;
      h.referee.push({ ...REF, kind: 'act', stakes: null, check: check(over) });
      await h.session.submit('I try it.');
      expect(checks(h), JSON.stringify(over)).toHaveLength(1);
    }
  });

  it('is kept in an effort that adds up, which is at stake by itself', async () => {
    const h = harness();
    h.referee.push({ ...REF, kind: 'act', stakes: null, check: check({ attribute: 'skill', skill: 'Athletics', label: 'give chase' }), contest: { label: 'the chase', length: 'short' } });
    await h.session.submit('I give chase.');
    expect(checks(h)).toHaveLength(1);
    expect(h.session.story.contest?.label).toBe('the chase');
  });
});

describe('a check with something at stake', () => {
  it('is rolled, and the narrator is told what was at stake', async () => {
    const h = harness();
    h.referee.push({ ...REF, kind: 'talk', stakes: 'the clerk calls the watch.', check: check({ skill: 'Manipulation', label: 'talk past the clerk' }) });
    await h.session.submit('I tell the clerk I have an appointment.');
    expect(checks(h)).toHaveLength(1);
    expect(lastNote(h)).toMatch(/check: talk past the clerk .*At stake: the clerk calls the watch\./);
  });

  it('is rolled as before when the answer has no stakes field at all', async () => {
    const h = harness();
    const { stakes: _, ...old } = { ...REF, stakes: null };
    h.referee.push({ ...old, kind: 'act', check: check() });
    await h.session.submit('I search the desk.');
    expect(checks(h)).toHaveLength(1);
    expect(lastNote(h)).not.toContain('At stake:');
  });
});

describe('the demo referee', () => {
  it('gives stakes with every check it asks for, and none for plain talk', async () => {
    const h = harness();
    await h.session.submit('I try to pick the lock.');
    expect(checks(h)).toHaveLength(1);
    await h.session.submit('I ask Mira how she slept.');
    expect(checks(h)).toHaveLength(0);
  });
});
