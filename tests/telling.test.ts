// Decision 110: how a story is told. A writing sample whose voice the narrator takes (it replaces the style's rule,
// never the rule that the player must not have to guess), and the player's wishes, read by every model that writes
// the story or its world and never parsed. Neither changes an ENGINE result, and a sample never leaves the device in
// a world.
import { describe, expect, it } from 'vitest';
import { harness, BALANCED, demoTemplate } from './helpers';
import { briefOf, expandRequest } from '../src/game/llm/architect';
import { PROSE, narratorContract } from '../src/game/llm/prompts';
import { fromFile, toFile } from '../src/game/save';
import { newStory } from '../src/game/story';
import { SAMPLE, cleanLibrary, cleanNotes, cleanSample, cleanSampleText } from '../src/game/telling';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { glassRoadSeed } from '../src/packs/lanternCoast';
import type { LlmRequest } from '../src/game/llm/transport';

const VOICE = 'The rain came sideways off the harbour, and the lamps went out one by one. Nobody on the quay said a word.\n\nHe counted the boats twice. Seven. There had been eight at dusk.';
const asText = (x: unknown) => JSON.stringify(x);
const system = (req: LlmRequest) => (req.params.system as { text: string }[]).map((b) => b.text).join('\u0002');

describe('what is kept', () => {
  it('a sample keeps its paragraphs, is cut at a sentence past 2,400 characters, and is nothing when too short to carry a voice', () => {
    expect(cleanSampleText('  One.\r\n\r\n\r\n\r\nTwo   words.  ')).toBe('One.\n\nTwo words.');
    const long = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} goes here.`).join(' ');
    const cut = cleanSampleText(long);
    expect(cut.length).toBeLessThanOrEqual(SAMPLE.chars);
    expect(cut).toMatch(/\.$/);
    expect(cleanSample({ name: 'x', text: 'Too short.' })).toBeUndefined();
    expect(cleanSample({ name: '', text: VOICE, own: 'yes' })).toMatchObject({ text: VOICE, own: false });
    expect(cleanSample(null)).toBeUndefined();
  });

  it('wishes are two boxes of 300 characters, and nothing when both are empty', () => {
    expect(cleanNotes({ telling: '', story: ' ' })).toBeUndefined();
    expect(cleanNotes({ telling: 'x'.repeat(900), story: 'A twist.' })!.telling.length).toBeLessThanOrEqual(300);
    expect(cleanNotes({ telling: 7, story: 'A twist.' })).toEqual({ telling: '', story: 'A twist.' });
  });

  it('the samples on a device are thirty at most, newest first, none twice', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, name: `n${i}`, text: `${VOICE} ${i}`, added: i }));
    const lib = cleanLibrary([...many, { id: 'dup', name: 'again', text: `${VOICE} 39`, added: 1 }, 'junk']);
    expect(lib).toHaveLength(SAMPLE.library);
    expect(lib[0]!.id).toBe('s39');
    expect(lib.filter((x) => x.text === `${VOICE} 39`)).toHaveLength(1);
  });
});

describe('what the narrator is told', () => {
  it('a sample replaces the style\'s rule, framed as a voice to take, and the rule that nobody has to guess stays', () => {
    const story = newStory(glassRoadSeed(), 0);
    story.settings.prose = 'plain';
    const plain = narratorContract(story);
    expect(plain).toContain(PROSE.plain.rule);
    expect(plain).not.toContain('SAMPLE');
    story.settings.sample = { name: 'Harbour', text: VOICE, own: false };
    const voiced = narratorContract(story);
    expect(voiced).not.toContain(PROSE.plain.rule);
    expect(voiced).toContain('Write in the voice of the SAMPLE below: its kind of words');
    expect(voiced).toContain('None of its people, places or events exist in this story');
    expect(voiced).toContain(`"""\n${VOICE}\n"""`);
    expect(voiced).toContain('the player must never have to guess what happened');
    story.settings.sample = { name: 'Turn 4', text: VOICE, own: true };
    expect(narratorContract(story)).toContain('a passage of this story the player liked: keep its voice, and do not repeat what happens in it');
  });

  it('wishes are a section of their own, only when a box has words, and never outrank the engine or the rule about anyone under 18', () => {
    const story = newStory(glassRoadSeed(), 0);
    expect(narratorContract(story)).not.toContain("THE PLAYER'S WISHES");
    story.settings.notes = { telling: '', story: '' };
    expect(narratorContract(story)).not.toContain("THE PLAYER'S WISHES");
    story.settings.notes = { telling: 'Raw, not poetic', story: '' };
    const told = narratorContract(story);
    expect(told).toContain("THE PLAYER'S WISHES\nHow it is told: Raw, not poetic\nLet these shape");
    expect(told).not.toContain('What they want from this story');
    expect(told).toContain('They never change an ENGINE result or the layout, and never touch the rule about anyone under 18.');
    expect(told).toContain("whatever their stated age or kind, this world's customs or laws, or the player's wishes");
  });

  it('keeps the cached instructions the same from turn to turn with a sample and wishes', async () => {
    const h = harness();
    const s = h.session;
    s.updateSettings({ sample: { name: 'Harbour', text: VOICE, own: false }, notes: { telling: 'Raw, not poetic', story: 'A mystery with a twist' } });
    await s.submit('I look around.');
    await s.submit('I wait.');
    const [a, b] = h.requests.filter((r) => r.role === 'narrator');
    expect(system(a!)).toBe(system(b!));
    expect(system(a!)).toContain(VOICE);
  });
});

describe('what the world\'s writers read', () => {
  it('the build reads what the player wants from stories in the world, and a place filled in what they want from this one', async () => {
    const template = await demoTemplate();
    const input = { source: { kind: 'description' as const, text: 'A valley.' }, premise: 'A clerk.', name: '', table: { ...template.table, style: 'adventure' as const, powers: 'focus' as const, notes: { telling: '', story: 'A mystery with a twist' } } };
    expect(briefOf(input, [])).toContain('WHAT THE PLAYER WANTS FROM STORIES HERE (a wish, not an order');
    expect(briefOf({ ...input, table: { ...input.table, notes: undefined } }, [])).not.toContain('WHAT THE PLAYER WANTS');
    const story = newStory(glassRoadSeed(), 0);
    story.settings.notes = { telling: 'Raw', story: 'Schemes and politics' };
    const place = Object.values(story.world.places).find((p) => p.kind === 'settlement')!;
    const filled = asText(expandRequest(story, place.id, BALANCED).params.messages);
    expect(filled).toContain('WHAT THE PLAYER WANTS FROM THIS STORY (a wish, not an order): Schemes and politics');
    expect(filled).not.toContain('Raw');
  });
});

describe('where a sample may go', () => {
  it('never in a world or its file, and with its story in a story file', async () => {
    const template = await demoTemplate();
    expect('sample' in template.table).toBe(false);
    // Even a table that somehow holds one does not hand it on.
    (template.table as Record<string, unknown>).sample = { name: 'x', text: VOICE, own: false };
    template.table.notes = { telling: 'Raw', story: '' };
    const file = worldToFile(template, 0);
    expect(file).not.toContain('rain came sideways');
    const back = worldFromFile(file);
    expect('sample' in back.table).toBe(false);
    expect(back.table.notes).toEqual({ telling: 'Raw', story: '' });
    const story = newStory(glassRoadSeed(), 0);
    story.settings.sample = { name: 'Harbour', text: VOICE, own: false };
    story.settings.notes = { telling: '', story: 'A twist' };
    const read = fromFile(toFile(story, [], 0)).story;
    // A story kept before decision 120 has one sample: it is read into the list.
    expect(read.settings.samples).toEqual([story.settings.sample]);
    expect(read.settings.sample).toBeUndefined();
    expect(read.settings.notes).toEqual(story.settings.notes);
    // A story from a file holds them to their shape.
    const odd = structuredClone(story);
    (odd.settings as unknown as Record<string, unknown>).sample = { text: 42 };
    (odd.settings as unknown as Record<string, unknown>).notes = { telling: 'x'.repeat(5000) };
    const cleaned = fromFile(toFile(odd, [], 0)).story.settings;
    expect(cleaned.sample).toBeUndefined();
    expect(cleaned.samples).toBeUndefined();
    expect(cleaned.notes!.telling.length).toBeLessThanOrEqual(300);
  });
});

describe('in play', () => {
  it('changes how it is told between turns, never while a turn is held, and keeps romance off for a hero under 18', async () => {
    const h = harness();
    const s = h.session;
    await s.submit('I look around.');
    expect(s.updateSettings({ violence: 'graphic', leaveOut: 'spiders', notes: { telling: 'Raw', story: '' } })).toBe(true);
    await s.submit('I wait.');
    const contract = system(h.requests.filter((r) => r.role === 'narrator').at(-1)!);
    expect(contract).toContain('Never include: spiders.');
    expect(contract).toContain('How it is told: Raw');
    h.refuse.next = true;
    await s.submit('I shout.');
    expect(s.updateSettings({ violence: 'mild' })).toBe(false);
    s.dismiss();
    expect(s.describeHero({ look: '', appearance: '', age: 16 })).toBeNull();
    expect(s.updateSettings({ romance: true, notes: { telling: '', story: 'Slow-burn romance' } })).toBe(true);
    expect(s.story.settings.romance).toBe(false);
  });
});
