// Decision 117: what the narrator is always told of a world (its core) is the player's to change, as its laws are: at the
// world's review (kept with the world; building the step that writes it again replaces it), on its card in the library
// (for stories begun afterwards), and in a story's settings (its own copy, from the next turn). Never by going back.
import { describe, expect, it } from 'vitest';
import { WorldBuilder, newDraft, type BuildInput } from '../src/game/builder';
import { mockTransport } from '../src/game/llm/mock';
import { fromFile, toFile } from '../src/game/save';
import { CORE_MAX, CORE_MIN, cleanCore } from '../src/game/world';
import { BALANCED, harness } from './helpers';

const MINE = 'A grim valley of mines, where the Lodge owns every lamp and every debt. Magic is a rumour. The dead stay dead, and the living owe.';
const worldBlock = (h: ReturnType<typeof harness>): string => {
  const req = h.requests.filter((r) => r.role === 'narrator').at(-1)!;
  return (req.params.system as { text: string }[])[1]!.text;
};

describe('the core as the player may write it', () => {
  it('is trimmed, keeps paragraphs, and is cut at a sentence past its limit', () => {
    expect(cleanCore('  One line.  \r\n\r\n\r\n\r\nTwo   lines.  ')).toBe('One line.\n\nTwo lines.');
    const long = 'The valley is cold. '.repeat(100);
    const cut = cleanCore(long);
    expect(cut.length).toBeLessThanOrEqual(CORE_MAX);
    expect(cut.endsWith('cold.')).toBe(true);
    expect(cleanCore(42)).toBe('');
  });
});

describe('in a story', () => {
  it('reaches the narrator from the next turn, for this story only', async () => {
    const h = harness();
    await h.session.submit('I look around.');
    expect(worldBlock(h)).not.toContain('Lodge owns every lamp');
    expect(h.session.setCore(MINE)).toBeNull();
    await h.session.submit('I look around again.');
    expect(worldBlock(h)).toContain(MINE);
    expect(h.saved.story!.world.core).toBe(MINE);
  });

  it('is refused when it says next to nothing, and left as it was', () => {
    const h = harness();
    const was = h.session.story.world.core;
    expect(h.session.setCore('Grim.')).toMatch(/Say a little more/);
    expect(h.session.story.world.core).toBe(was);
    expect('Grim.'.length).toBeLessThan(CORE_MIN);
  });

  it('is not taken back by going back, nor by undoing it', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    await s.submit('I look around again.');
    expect(s.setCore(MINE)).toBeNull();
    const point = s.rewindPoints().at(-1)!;
    expect(await s.rewindTo(point.keep)).toBe(true);
    expect(s.story.world.core).toBe(MINE);
    const other = `${MINE} Nobody remembers the old king.`;
    expect(s.setCore(other)).toBeNull();
    expect(s.undoGoingBack()).toBe(true);
    expect(s.story.world.core).toBe(other);
  });

  it('is held to its length when a story is read from a file', () => {
    const h = harness();
    const story = structuredClone(h.session.story);
    story.world.core = 'The valley is cold. '.repeat(200);
    const back = fromFile(toFile(story, [], 0));
    expect('story' in back && back.story.world.core.length).toBeLessThanOrEqual(CORE_MAX);
  });
});

describe('at a world\'s review', () => {
  const input: BuildInput = {
    source: { kind: 'description', text: 'A grim valley of mines.' }, premise: 'A clerk of the Lodge.', name: '',
    table: { style: 'adventure', powers: 'focus', companions: 0, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
  };
  const built = async () => {
    const builder = new WorldBuilder(newDraft('w1', input, 0), {
      transport: mockTransport({ now: () => 0, streamDelay: 0 }), models: () => BALANCED, budget: { spentToday: () => 0, cap: () => 100, record: () => {} }, save: () => {}, now: () => 0,
    });
    await builder.build();
    return builder;
  };

  it('is kept with the world, given back when emptied, and replaced when its step is built again', async () => {
    const builder = await built();
    const theirs = builder.world()!.core;
    expect(builder.setCore(MINE)).toBeNull();
    expect(builder.world()!.core).toBe(MINE);
    expect(builder.accept()!.world.core).toBe(MINE);
    expect(builder.setCore('Too short.')).toMatch(/Say a little more/);
    expect(builder.world()!.core).toBe(MINE);
    expect(builder.setCore('')).toBeNull();
    expect(builder.world()!.core).toBe(theirs);
    expect(builder.setCore(MINE)).toBeNull();
    await builder.regenerate('glossary');
    expect(builder.draft.core).toBeUndefined();
    expect(builder.world()!.core).not.toBe(MINE);
  });

  it('stays through building a later step again', async () => {
    const builder = await built();
    expect(builder.setCore(MINE)).toBeNull();
    await builder.regenerate('people');
    expect(builder.world()!.core).toBe(MINE);
  });
});
