// Decision 121: a world's power is the player's to set before it is built (what a new hero starts as, how strong most
// people are, its power scales), and each hero chooses how strong they start, the world's level being only the default.
// The character screen shows how the sheet measures up against people of the world, one against one, played in code.
import { describe, expect, it } from 'vitest';
import { PLAIN_ANCESTRY, blankDraft, check, sheetOf, type CharacterDraft } from '../src/engine';
import { proposeCharacter, startSeed } from '../src/game/creation';
import { briefOf, expandRequest, powerBrief } from '../src/game/llm/architect';
import { mockTransport } from '../src/game/llm/mock';
import type { LlmRequest } from '../src/game/llm/transport';
import { fromFile, toFile } from '../src/game/save';
import { measureSheet, standingLine } from '../src/game/standing';
import { newStory } from '../src/game/story';
import { worldFromFile, worldToFile } from '../src/game/worldFile';
import { PEOPLE_NORM_RULE, creationRules } from '../src/game/world';
import { BALANCED, demoTemplate, harness } from './helpers';

const TABLE = { style: 'adventure', powers: 'off', companions: 0, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' } as const;

/** A legal sheet of `points` points, all in attributes, with a name. */
const sheetOfPoints = (points: number): CharacterDraft => {
  const d = blankDraft({ level: 'champion', powers: 'off', pathCap: 0, ancestries: [PLAIN_ANCESTRY] });
  d.name = 'Robin';
  d.line = 'a courier';
  const order = ['skill', 'strength', 'resistance', 'armor', 'firepower'] as const;
  for (let i = 0; i < points; i++) d.attributes[order[i % 5]!] += 1;
  return d;
};

describe('the world\'s power, set before building', () => {
  it('is told to every step of the build, and only what the player set', () => {
    expect(powerBrief({})).toBe('');
    const text = powerBrief({ level: 'legend', people: 'martial', scales: { highest: 'titan', hero: 'superhuman' } });
    expect(text).toContain('A new hero starts as a Legend (12 points).');
    expect(text).toContain(PEOPLE_NORM_RULE.martial);
    expect(text).toContain('the highest anyone has is Titan, and a new hero may start up to Superhuman');
    expect(powerBrief({ scales: null })).toContain('There are no power scales here');
    const brief = briefOf({ source: { kind: 'description', text: 'A valley.' }, premise: 'A courier.', name: '', table: { ...TABLE, people: 'ordinary' } }, []);
    expect(brief).toContain(PEOPLE_NORM_RULE.ordinary);
    expect(briefOf({ source: { kind: 'description', text: 'A valley.' }, premise: 'A courier.', name: '', table: { ...TABLE } }, [])).not.toContain('POWER, AS THE PLAYER SET IT');
  });

  it('wins over what the rules step chose, and stays out of the table a story begins with', async () => {
    const template = await demoTemplate({ level: 'novice', people: 'martial', scales: { highest: 'titan', hero: 'superhuman' } });
    expect(template.world.rules.level).toBe('novice');
    expect(template.world.rules.people).toBe('martial');
    expect(template.world.rules.scales).toEqual({ highest: 'titan', hero: 'superhuman' });
    for (const key of ['level', 'people', 'scales']) expect(key in template.table).toBe(false);
    const none = await demoTemplate({ scales: null });
    expect(none.world.rules.scales).toBeUndefined();
  });

  it('reaches whoever writes people for the world later: a place filled in', async () => {
    const h = harness();
    h.session.story.world.rules.people = 'hardy';
    const sketch = Object.values(h.session.story.world.places).find((p) => p.kind === 'settlement' && p.id !== h.session.scene.placeId)!;
    sketch.sketch = true;
    const req: LlmRequest = expandRequest(h.session.story, sketch.id, BALANCED);
    const text = (req.params.messages as { content: { text?: string }[] }[]).flatMap((m) => m.content.map((c) => c.text ?? '')).join(' ');
    expect(text).toContain(PEOPLE_NORM_RULE.hardy);
  });

  it('is held to its words when a world or a story is read from a file', async () => {
    const template = await demoTemplate();
    (template.world.rules as Record<string, unknown>).people = 'giants';
    expect(worldFromFile(worldToFile(template, 0)).world.rules.people).toBeUndefined();
    const story = newStory(startSeed(template, { draft: sheetOfPoints(10), carrying: [], age: 30, height: null, build: '' }, { id: 's', seed: 1 }), 0);
    (story.world.rules as Record<string, unknown>).people = 'giants';
    const back = fromFile(toFile(story, [], 0));
    expect('story' in back && back.story.world.rules.people).toBeFalsy();
  });
});

describe('how strong a hero starts', () => {
  it('is the world\'s level unless the player chooses another', async () => {
    const template = await demoTemplate({ level: 'champion' });
    expect(creationRules(template.world).level).toBe('champion');
    expect(creationRules(template.world, 'legend').level).toBe('legend');
    // Twelve points do not fit a Champion's budget, and do a Legend's.
    expect(check(sheetOfPoints(12), creationRules(template.world)).ok).toBe(false);
    expect(check(sheetOfPoints(12), creationRules(template.world, 'legend')).ok).toBe(true);
  });

  it('begins a story with the chosen level, and is named on the sheet', async () => {
    const template = await demoTemplate({ level: 'champion' });
    const legend = startSeed(template, { draft: sheetOfPoints(12), carrying: [], age: 30, height: null, build: '', level: 'legend' }, { id: 's', seed: 1 });
    expect(legend.protagonist.level).toBe('Legend');
    expect(() => startSeed(template, { draft: sheetOfPoints(12), carrying: [], age: 30, height: null, build: '' }, { id: 's', seed: 1 })).toThrow();
  });

  it('is what a proposal is asked for', async () => {
    const template = await demoTemplate({ level: 'champion' });
    const sent: LlmRequest[] = [];
    const inner = mockTransport({ now: () => 0, streamDelay: 0 });
    const transport = { simulated: true, send: (req: LlmRequest, o?: { signal?: AbortSignal }) => { sent.push(req); return inner.send(req, o); } };
    await proposeCharacter(template.world, { premise: 'A courier.', name: 'Robin', level: 'novice' }, { transport, models: () => BALANCED, budget: { spentToday: () => 0, cap: () => 100, record: () => {} }, now: () => 0 });
    const text = JSON.stringify(sent[0]!.params.messages);
    expect(text).toContain('Novice');
    expect(text).not.toContain('Champion');
  });
});

describe('how a sheet measures up', () => {
  it('against a weak, an able and a dangerous fighter, stronger sheets winning more, the same sheet the same', async () => {
    const template = await demoTemplate();
    const weak = measureSheet(sheetOf(sheetOfPoints(5), creationRules(template.world, 'novice')), template.world);
    const strong = measureSheet(sheetOf(sheetOfPoints(12), creationRules(template.world, 'legend')), template.world);
    expect(weak.map((x) => x.level)).toEqual(['weak', 'able', 'dangerous']);
    for (let i = 0; i < 3; i++) expect(strong[i]!.chance).toBeGreaterThanOrEqual(weak[i]!.chance);
    expect(strong[2]!.chance).toBeGreaterThan(weak[2]!.chance);
    expect(measureSheet(sheetOf(sheetOfPoints(12), creationRules(template.world, 'legend')), template.world)).toEqual(strong);
    // A higher scale than everyone measured is no match for any of them.
    const titan = measureSheet(sheetOf(sheetOfPoints(5), creationRules(template.world, 'novice')), template.world, 'titan');
    expect(titan[2]!.chance).toBeGreaterThanOrEqual(weak[2]!.chance);
  });

  it('tells the narrator what it always did in play (STANDING is worked out the same way)', () => {
    const h = harness();
    const line = standingLine(h.session.story);
    expect(line).toMatch(/^STANDING one against one, by "Fights:": weak, .+; able, .+; dangerous, .+\.$/);
    const sheet = h.session.story.protagonist.sheet;
    const words = measureSheet({ ...sheet, hp: 1 }, h.session.story.world, h.session.story.protagonist.scale).map((x) => x.words);
    expect(line).toBe(`STANDING one against one, by "Fights:": weak, ${words[0]}; able, ${words[1]}; dangerous, ${words[2]}.`);
  });
});
