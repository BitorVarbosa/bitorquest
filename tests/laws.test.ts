// Decision 109: laws of a world. The player's own sentences, eight at most, kept as written and sent word for
// word to the narrator (the world block), the referee and every request that writes the world; cleaned on
// every read, since a world or a story can come from a file.
import { describe, expect, it } from 'vitest';
import { BudgetReached, WorldBuilder, draftLaws, newDraft, type BuildInput } from '../src/game/builder';
import { canFindLaws, findLaws } from '../src/game/findLaws';
import { LAWS, cleanLaws, lawsForNarrator, lawsFromText, lawsOf } from '../src/game/laws';
import { mockTransport } from '../src/game/llm/mock';
import type { LlmRequest, Transport } from '../src/game/llm/transport';
import type { UsageEntry } from '../src/game/types';
import { characterRequest, expandRequest } from '../src/game/llm/architect';
import { narratorContract, worldCore } from '../src/game/llm/prompts';
import { fromFile, toFile } from '../src/game/save';
import { newStory } from '../src/game/story';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { glassRoadSeed } from '../src/packs/lanternCoast';
import { BALANCED, demoTemplate, harness } from './helpers';

const ACT = { kind: 'act', check: null, targets: [], mentions: [], recall: [], move_to: null, ability: null, minutes: 1, why_impossible: null };
const asText = (x: unknown) => JSON.stringify(x);

describe('laws as they are kept', () => {
  it('are strings, trimmed and within their length, with no empty ones or repeats, eight at most', () => {
    expect(cleanLaws(undefined)).toEqual([]);
    expect(cleanLaws('There is no magic')).toEqual([]);
    expect(cleanLaws(['  There is   no magic. ', 7, null, '', 'there is no magic.', 'The dead stay dead.'])).toEqual(['There is no magic.', 'The dead stay dead.']);
    expect(cleanLaws(['x'.repeat(500)])[0]!.length).toBeLessThanOrEqual(LAWS.chars);
    expect(cleanLaws(Array.from({ length: 12 }, (_, i) => `Law ${i}.`))).toHaveLength(LAWS.max);
    expect(lawsFromText('There is no magic.\n\nNobody flies.\r\nThe dead stay dead.')).toEqual(['There is no magic.', 'Nobody flies.', 'The dead stay dead.']);
  });
});

describe('laws as they are sent', () => {
  it('reach the narrator word for word in the world block, with what they may and may not do', () => {
    const story = newStory(glassRoadSeed(), 0);
    expect(worldCore(story)).not.toContain('LAWS');
    story.world.laws = ['There is no magic.', 'The dead stay dead.'];
    const core = worldCore(story);
    expect(core).toContain(lawsForNarrator(lawsOf(story.world)));
    expect(core).toContain('- There is no magic.\n- The dead stay dead.');
    expect(core).toContain('A law never makes anything certain to succeed and never changes an ENGINE result');
    // The rule on anyone under 18 outranks them too.
    expect(narratorContract(story)).toContain("whatever their stated age or kind, this world's customs or laws, or the player's wishes");
  });

  it('reach the referee, so that an attempt a law rules out is impossible before anything is told', async () => {
    const h = harness();
    h.session.story.world.laws = ['Nobody flies.'];
    h.referee.push(ACT);
    await h.session.submit('I leap from the roof and fly.');
    const referee = h.requests.find((r) => r.role === 'referee')!;
    expect(asText(referee.params.messages)).toContain('LAWS of this world, always true, for everyone: Nobody flies. An action a law rules out is \\"impossible\\"');
    const quiet = harness();
    quiet.referee.push(ACT);
    await quiet.session.submit('I look around.');
    expect(asText(quiet.requests.find((r) => r.role === 'referee')!.params.messages)).not.toContain('LAWS');
  });

  it('reach the requests that write the world: a place filled in and a character proposed', async () => {
    const template = await demoTemplate();
    template.world.laws = ['There is no magic.'];
    expect(asText(characterRequest(template.world, { premise: 'A clerk.', name: '' }, 'champion', BALANCED).params.messages)).toContain('LAWS of this world, always true, for everyone: There is no magic. Write nothing that breaks them.');
    const story = newStory(glassRoadSeed(), 0);
    story.world.laws = ['There is no magic.'];
    const place = Object.values(story.world.places).find((p) => p.kind === 'settlement')!;
    expect(asText(expandRequest(story, place.id, BALANCED).params.messages)).toContain('There is no magic.');
  });
});

/** The demo transport, with every request kept. */
function watched(): { transport: Transport; sent: LlmRequest[] } {
  const inner = mockTransport({ now: () => 0, streamDelay: 0 });
  const sent: LlmRequest[] = [];
  return { sent, transport: { simulated: true, send: (req, o) => { sent.push(req); return inner.send(req, o); } } };
}

describe('laws when a world is built', () => {
  it('come from the box and from the description, keep an edit made at review when the step is built again, and go into the world', async () => {
    const input: BuildInput = {
      source: { kind: 'description', text: 'A grim valley of mines. There is no magic. The dead stay dead.' },
      premise: 'A clerk of the Lodge.', name: '', laws: ['Nobody flies.'],
      table: { style: 'adventure', powers: 'focus', companions: 0, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
    };
    const { transport, sent } = watched();
    const builder = new WorldBuilder(newDraft('w1', input, 0), {
      transport, models: () => BALANCED, budget: { spentToday: () => 0, cap: () => 100, record: () => {} }, save: () => {}, now: () => 0,
    });
    await builder.build();
    // The box's laws are in the brief that every step reads.
    expect(asText(sent.find((r) => r.architect?.step === 'skeleton')!.params.messages)).toContain('LAWS of this world, always true, for everyone: Nobody flies. Write nothing that breaks them.');
    // The glossary step finds those of the description, kept apart from the player's list.
    expect(builder.draft.steps.glossary!.laws).toEqual(['There is no magic.', 'The dead stay dead.']);
    expect(draftLaws(builder.draft)).toEqual(['Nobody flies.', 'There is no magic.', 'The dead stay dead.']);
    builder.setLaws(['Nobody flies.', 'The dead stay dead.']);
    await builder.regenerate('glossary');
    expect(draftLaws(builder.draft)).toEqual(['Nobody flies.', 'The dead stay dead.']);
    expect(builder.accept()!.world.laws).toEqual(['Nobody flies.', 'The dead stay dead.']);
  });
});

describe('finding the laws in a description', () => {
  it('is one request on the cheap model, which finds them and says which the core leaves out, and changes nothing', async () => {
    const template = await demoTemplate();
    template.source = { kind: 'description', text: 'A valley of mines. Nobody leaves the valley alive. There is no magic here.' };
    expect(canFindLaws(template)).toBe(true);
    const { transport, sent } = watched();
    const usage: UsageEntry[] = [];
    const deps = { transport, models: () => BALANCED, budget: { spentToday: () => 0, cap: () => 100, record: (e: UsageEntry) => { usage.push(e); } }, now: () => 0 };
    const out = await findLaws(template, deps);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.role).toBe('scribe');
    expect(sent[0]!.params.model).toBe(BALANCED.scribe);
    expect(asText(sent[0]!.params.messages)).toContain(template.world.core);
    expect(out.laws).toEqual(['Nobody leaves the valley alive.', 'There is no magic here.']);
    expect(out.contradicted).toEqual(out.laws); // the demo core says neither, word for word
    expect(usage).toHaveLength(1);
    expect(template.world.laws).toBeUndefined();
    // Not for a world from a setting or a document, whose words are not kept, and nothing is sent past today's limit.
    expect(canFindLaws({ ...template, source: { kind: 'setting', text: 'Dune' } })).toBe(false);
    expect(canFindLaws({ ...template, source: { kind: 'document', text: '', name: 'notes.pdf' } })).toBe(false);
    await expect(findLaws(template, { ...deps, budget: { spentToday: () => 5, cap: () => 5, record: () => {} } })).rejects.toBeInstanceOf(BudgetReached);
    expect(sent).toHaveLength(1);
  });
});

describe('laws from a file', () => {
  it('are cleaned when a world is imported, and the core is held to its length', async () => {
    const template = await demoTemplate();
    const file = JSON.parse(worldToFile(template, 0));
    file.world.world.laws = ['  Nobody flies. ', 42, 'x'.repeat(900), ...Array.from({ length: 10 }, (_, i) => `Law ${i}.`)];
    file.world.world.core = 'c'.repeat(9000);
    const back = worldFromFile(JSON.stringify(file));
    expect(back.world.laws![0]).toBe('Nobody flies.');
    expect(back.world.laws!.length).toBeLessThanOrEqual(LAWS.max);
    expect(back.world.laws!.every((l) => typeof l === 'string' && l.length <= LAWS.chars)).toBe(true);
    expect(back.world.core.length).toBeLessThanOrEqual(1500);
    file.world.world.laws = 'not a list';
    expect(worldFromFile(JSON.stringify(file)).world.laws).toBeUndefined();
  });

  it('are cleaned when a story is read', () => {
    const story = newStory(glassRoadSeed(), 0);
    (story.world as { laws?: unknown }).laws = ['  There is no magic. ', { evil: true }, 'There is no magic.'];
    const { story: back } = fromFile(toFile(story, [], 0));
    expect(back.world.laws).toEqual(['There is no magic.']);
  });
});
