// Decision 124: someone the narrator brings into a fight by a label ("fight: @Label | word") fights no better than most
// people of the world: weak where most do not fight, able where they hold their own, dangerous where they are trained
// fighters, able where the world does not say. The ceiling rises a word for every 30 experience the hero has earned (a
// run of tournaments grows harder), never past dangerous: anyone who could match the hero is a person of the world, known
// by name. Played (2026-12-01): a Legend among people who do not fight met a slum arena fighter the narrator called
// "dangerous", about 11 points against the hero's 12.
import { describe, expect, it } from 'vitest';
import { worldCore } from '../src/game/llm/prompts';
import type { Person } from '../src/game/types';
import { MADE_STEP_XP, PEOPLE_NORM_RULE, fighterLevelOf, heldTo, madeCeiling, numbersLevel } from '../src/game/world';
import { harness } from './helpers';

const ends = (story: string, ...facts: string[]) => `${story}\n===\n${facts.join('\n')}`;
const lastNote = (h: ReturnType<typeof harness>): string => String(h.requests.filter((r) => r.role === 'narrator').at(-1)!.params.messages.at(-1)!.content);
const made = (h: ReturnType<typeof harness>, name: string): Person | undefined => Object.values(h.session.story.world.people).find((p) => p.name === name);

/** The narrator calls a fighter up by a label in a world whose people are `people`, the hero having earned `xp`. */
async function calledUp(people: 'ordinary' | 'hardy' | 'martial' | undefined, xp: number, word = 'dangerous') {
  const h = harness();
  const s = h.session;
  if (people) s.story.world.rules.people = people; else delete s.story.world.rules.people;
  s.story.protagonist.xpEarned = xp;
  h.narrator.push(ends('A wiry fighter steps through the ropes and raises her fists.', `fight: @Arena brawler | ${word}`));
  await s.submit('I step into the ring.');
  return h;
}

describe('the ceiling', () => {
  it('starts at most people of the world, and rises a word for each 30 experience earned, never past dangerous', () => {
    const at = (people: 'ordinary' | 'hardy' | 'martial' | undefined, xp: number) => madeCeiling({ rules: { powers: 'off', pathCap: 0, style: 'story', destinyPerChapter: 5, ...(people ? { people } : {}) } }, xp);
    expect(at('ordinary', 0)).toBe('weak');
    expect(at('hardy', 0)).toBe('able');
    expect(at('martial', 0)).toBe('dangerous');
    expect(at(undefined, 0)).toBe('able');
    expect(at('ordinary', MADE_STEP_XP - 1)).toBe('weak');
    expect(at('ordinary', MADE_STEP_XP)).toBe('able');
    expect(at('ordinary', 2 * MADE_STEP_XP)).toBe('dangerous');
    expect(at('ordinary', 50 * MADE_STEP_XP)).toBe('dangerous');
    expect(at(undefined, MADE_STEP_XP)).toBe('dangerous');
    expect(heldTo('dangerous', 'weak')).toBe('weak');
    expect(heldTo('weak', 'dangerous')).toBe('weak');
  });
});

describe('a fighter the narrator calls up', () => {
  it('fights no better than most people where most do not fight, and the narrator is told', async () => {
    const h = await calledUp('ordinary', 0);
    const brawler = made(h, 'Arena brawler')!;
    expect(h.session.combat).toBeTruthy();
    expect(fighterLevelOf(brawler.fight)).toBe('weak');
    expect(numbersLevel(brawler.fight!)).toBe('weak');
    await h.session.combatAct({ type: 'defend' });
    expect(lastNote(h)).toContain('Arena brawler fights as "weak", not "dangerous"');
  });

  it('may be stronger as the hero earns experience, a run of tournaments growing harder', async () => {
    expect(fighterLevelOf(made(await calledUp('ordinary', MADE_STEP_XP), 'Arena brawler')!.fight)).toBe('able');
    expect(fighterLevelOf(made(await calledUp('ordinary', 2 * MADE_STEP_XP), 'Arena brawler')!.fight)).toBe('dangerous');
  });

  it('is able at most in a world that does not say, and as the narrator wrote it where it fits', async () => {
    expect(fighterLevelOf(made(await calledUp(undefined, 0), 'Arena brawler')!.fight)).toBe('able');
    expect(fighterLevelOf(made(await calledUp('martial', 0), 'Arena brawler')!.fight)).toBe('dangerous');
    const h = await calledUp('ordinary', 0, 'weak');
    expect(fighterLevelOf(made(h, 'Arena brawler')!.fight)).toBe('weak');
    await h.session.combatAct({ type: 'defend' });
    expect(lastNote(h)).not.toContain('fights as');
  });

  it('never touches someone of the world the label names', async () => {
    const h = harness();
    const s = h.session;
    s.story.world.rules.people = 'ordinary';
    const roth = s.story.world.people.roth!;
    Object.assign(roth, { placeId: s.scene.placeId, fight: { strength: 3, skill: 3, armor: 2, firepower: 0, hp: 15, fights: true } });
    if (!s.scene.cast.includes('roth')) s.scene.cast.push('roth');
    h.narrator.push(ends('Roth squares up to you.', 'fight: @Roth | dangerous'));
    await s.submit('I wait.');
    expect(fighterLevelOf(roth.fight)).toBe('dangerous');
  });
});

describe('what the narrator is told of the world', () => {
  it('says how strong most people are and how strong a fighter it brings in may be, only where the world says', () => {
    const h = harness();
    const story = h.session.story;
    delete story.world.rules.people;
    expect(worldCore(story)).not.toContain('Whoever you bring into a fight');
    story.world.rules.people = 'ordinary';
    story.protagonist.xpEarned = 0;
    const text = worldCore(story);
    expect(text).toContain(PEOPLE_NORM_RULE.ordinary);
    expect(text).toContain('Whoever you bring into a fight by a label fights no better than "weak" for now');
    expect(text).toContain(`anyone who could match ${story.protagonist.name} is a person of this world, known by name`);
    story.protagonist.xpEarned = MADE_STEP_XP;
    expect(worldCore(story)).toContain('no better than "able" for now');
  });
});
