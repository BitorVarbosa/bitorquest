// Words that slip into another alphabet (decision 114): the floor under each word's chance that every
// request to Venice and NanoGPT carries, and the short question that puts a slip back into the answer's
// language. Finding slips and putting words in are tested on their own; then the floor and the question
// as each service is sent them, with what the question costs and what happens when it fails.
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  MAX_SLIPS, MEND_SYSTEM, MendOut, applyMend, materialOf, mendFor, mendRequest, slipsIn, splice, stringsOf, withStrings,
} from '../src/game/llm/foreign';
import { modelInfo } from '../src/game/llm/models';
import { nanoAdapter, nanoTransport } from '../src/game/llm/nanogpt';
import { FLOOR, WORDED_ROOM, chatBody, type ChatMessage } from '../src/game/llm/openai';
import type { RefereeOut, ScribeOut } from '../src/game/llm/schemas';
import type { LlmRequest, MessageParams } from '../src/game/llm/transport';
import { veniceAdapter, veniceTransport } from '../src/game/llm/venice';
import { choice, delta, fakeFetch, finish, json, model, realRequests, register, silentFetch, sse, streamed, usage, type Sent } from './fakeService';

describe('words in another alphabet', () => {
  it('are found one word or several in a row, in any alphabet but the Latin one, with where they are', () => {
    expect(slipsIn(['You зависит more on luck.'], '')).toEqual([{ at: 0, start: 4, end: 11, run: 'зависит' }]);
    const text = 'She presses closer,她的 arm tight. It is в зависимости от you. The sign says 東京駅.';
    expect(slipsIn([text], '').map((s) => s.run)).toEqual(['她的', 'в зависимости от', '東京駅']);
    expect(slipsIn(['one', 'two שלום'], '')).toEqual([{ at: 1, start: 4, end: 8, run: 'שלום' }]);
  });

  it('are never Latin letters, accents, digits, signs or emoji', () => {
    expect(slipsIn(['Não, você é açúcar: a 3ª vez, ½ pão — “ok”… 🎲 café Œuvre straße ﬁne µm'], '')).toEqual([]);
  });

  it('are not what the game itself sent, in any case: a name the world writes that way, the player’s own words', () => {
    const material = 'PEOPLE HERE\n- [sergei] Сергей, son of Петров, the ferryman\nThe player: I greet him with привет.';
    expect(slipsIn(['Сергей Петров nods. "Привет," he says. Он smiles.'], material).map((s) => s.run)).toEqual(['Он']);
  });
});

describe('the question that mends them', () => {
  const told = 'The rain stops. You зависит more on luck than skill if this is your strategy. She waits.\n\nShe presses closer,她的 arm tightening around your waist. A long pause.';

  it('shows each slip in its own sentence, marked and numbered', () => {
    expect(mendFor([told], '')?.lines).toEqual([
      'You ⟦1: зависит⟧ more on luck than skill if this is your strategy.',
      'She presses closer,⟦2: 她的⟧ arm tightening around your waist.',
    ]);
  });

  it('gives slips in one sentence one line, and numbers them on across texts', () => {
    const texts = ['Она said 她的 name twice, and the whole crowded harbour fell quiet around them.', 'And then, after a long and careful pause, she answered: «Да».'];
    expect(mendFor(texts, '')?.lines).toEqual([
      '⟦1: Она⟧ said ⟦2: 她的⟧ name twice, and the whole crowded harbour fell quiet around them.',
      'And then, after a long and careful pause, she answered: «⟦3: Да⟧».',
    ]);
  });

  it('cuts a long sentence at a word, about two hundred characters on each side of the slip', () => {
    const [line] = mendFor([`${'word '.repeat(80)}зависит${' word'.repeat(80)}.`], '')!.lines;
    expect(line).toContain(' ⟦1: зависит⟧ ');
    expect(line!.startsWith('word ')).toBe(true);
    expect(line!.endsWith('word')).toBe(true);
    expect(line!.length).toBeLessThan(420);
  });

  it('is not asked when nothing slipped, when too much did, or when the answer is in another language', () => {
    expect(mendFor(['All in English, with Não and café.'], '')).toBeNull();
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i} has 她 in it.`).join(' ');
    expect(mendFor([lines(MAX_SLIPS)], '')).not.toBeNull();
    expect(mendFor([lines(MAX_SLIPS + 1)], '')).toBeNull();
    expect(mendFor(['Она сказала, что всё зависит от тебя. You nod.'], '')).toBeNull();
  });

  it('is asked of the same model, for the same role, with the room its words need and no thinking where the model can stop', () => {
    const m = model('venice:fx-asked', { thinks: true, efforts: ['none', 'low'] });
    const req: LlmRequest = { role: 'scribe', params: { model: m.id, max_tokens: 900, system: 'Write it up.', messages: [{ role: 'user', content: 'The scene.' }] } };
    const mend = mendFor([told], '')!;
    const q = mendRequest(req, m, mend);
    expect(q.role).toBe('scribe');
    expect(q.schema).toBe(MendOut);
    expect(q.params).toMatchObject({ model: m.id, max_tokens: 100, system: MEND_SYSTEM, thinking: { type: 'disabled' } });
    expect(q.params.messages).toEqual([{ role: 'user', content: mend.lines.join('\n\n') }]);
    // A model that cannot stop thinking is not told to.
    expect(mendRequest(req, { ...m, thinkingOff: null }, mend).params.thinking).toBeUndefined();
  });
});

describe('putting the words in', () => {
  const told = 'You зависит more on luck. She presses closer,她的 arm tight.';
  const mend = () => mendFor([told], '')!;
  const fixed = 'You depend more on luck. She presses closer, her arm tight.';

  it('puts each word in place of its slip, with the spaces the sentence needs', () => {
    expect(applyMend([told], mend(), ['depend', 'her'])).toEqual([fixed]);
    expect(splice('her她的arm', 3, 5, 'own')).toBe('her own arm');
    expect(splice('“她的 turn,” she says', 1, 3, 'Your')).toBe('“Your turn,” she says');
    expect(splice('she said.”她的 Then', 10, 12, 'Her')).toBe('she said.” Her Then');
  });

  it('keeps a slip given back unchanged, and takes out one given as nothing, with one of its spaces', () => {
    expect(applyMend([told], mend(), ['зависит', ''])).toEqual(['You зависит more on luck. She presses closer, arm tight.']);
    expect(splice('She smiles 她的 softly.', 11, 13, '')).toBe('She smiles softly.');
    expect(splice('She smiles 她的, softly.', 11, 13, '')).toBe('She smiles, softly.');
    expect(splice('她的 She smiles.', 0, 2, '')).toBe('She smiles.');
    expect(splice('He waits.\n她的 She smiles.', 10, 12, '')).toBe('He waits.\nShe smiles.');
  });

  it('leaves a slip whose word cannot be used, and takes off the marks, numbers and quotes a model copies', () => {
    expect(applyMend([told], mend(), ['他依赖', 'her\nand more'])).toEqual([told]);
    expect(applyMend([told], mend(), ['x'.repeat(80), 7])).toEqual([told]);
    expect(applyMend([told], mend(), ['⟦1: depend⟧', '“her”'])).toEqual([fixed]);
    expect(applyMend([told], mend(), ['1. depend', '2) her'])).toEqual([fixed]);
  });

  it('uses nothing when the answer does not give one word for each slip', () => {
    expect(applyMend([told], mend(), ['depend'])).toBeNull();
    expect(applyMend([told], mend(), null)).toBeNull();
    expect(applyMend([told], mend(), 'depend, her')).toBeNull();
  });

  it('reads the strings of a structured answer in order, and writes them back in the same places', () => {
    const answer = { summary: 'A', events: [{ text: 'B', actors: ['c'] }], chapter: null, n: 3, ok: true };
    expect(stringsOf(answer)).toEqual(['A', 'B', 'c']);
    expect(withStrings(answer, ['X', 'Y', 'Z'])).toEqual({ summary: 'X', events: [{ text: 'Y', actors: ['Z'] }], chapter: null, n: 3, ok: true });
  });

  it('looks in the words of a request for what the game sent, never in its pictures', () => {
    const params = {
      system: [{ type: 'text', text: 'You narrate. NAMES Сергей' }],
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'I wave.' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } }] },
        { role: 'assistant', content: 'He waves back.' },
      ],
    } as unknown as Pick<MessageParams, 'system' | 'messages'>;
    expect(materialOf(params)).toBe('You narrate. NAMES Сергей\nI wave.\nHe waves back.');
  });
});

// ---------- As each service is sent them ----------

// Models for these tests alone: what a service turns down is remembered for the session, model by model.
const fx = (p: string) => ({
  writer: model(`${p}fx-writer`),
  judge: model(`${p}fx-judge`, { structured: true }),
  floorless: model(`${p}fx-floorless`),
  floorlessInStream: model(`${p}fx-floorless-in-stream`),
  floorLate: model(`${p}fx-floor-late`),
  floorlessJson: model(`${p}fx-floorless-json`, { structured: true }),
  refusesBoth: model(`${p}fx-refuses-both`, { structured: true }),
  quiet: model(`${p}fx-quiet`, { structured: true }),
});
const V = fx('venice:');
const N = fx('nanogpt:');
register(...Object.values(V), ...Object.values(N));
const SERVICES = [
  { name: 'Venice', adapter: veniceAdapter, connect: veniceTransport, x: V },
  { name: 'NanoGPT', adapter: nanoAdapter, connect: nanoTransport, x: N },
];

const REFEREE: RefereeOut = {
  fight: null,
  kind: 'talk',
  stakes: 'Roth sees through it',
  check: { attribute: 'skill', skill: 'Manipulation', difficulty: 'medium', label: 'bluff past Captain Roth', opposed_by: 'roth', hazard: null },
  targets: ['roth'], mentions: ['the harbour master'], recall: [], move_to: null, held: null, ability: null, improvise: null, minutes: 5,
  why_impossible: null, ask: null, ask_options: [], trade: null, contest: null, toward_contest: false,
};
const SCRIBE: ScribeOut = {
  summary: 'You watched the bridge and asked Mira about the Watch. She thinks they are nervous about something.',
  story_so_far: 'You reached the canal bridge with Mira. The Watch is on edge, and nobody will say why.',
  events: [{ text: 'You asked Mira what she made of the Watch.', importance: 'small', reach: 'secret', actors: ['mira'], witnesses: ['mira'] }],
  attitudes: [{ who: 'mira', attitude: 'warmer', why: 'you asked her opinion' }],
  people: [], fronts: [], looks: [], dress: [], remember: [], chapter: null,
};

const bodyOf = (s: Sent | undefined) => s!.body as Record<string, unknown>;
const turnedDown = (message: string) => json({ error: { message } }, 400);

describe.each(SERVICES)('the floor under each word’s chance, at $name', ({ adapter, connect, x }) => {
  const opts = { privateOnly: false };

  it('is on every request: the story and every judging role', async () => {
    expect(FLOOR).toBe(0.1);
    const { narrator, referee, scribe } = await realRequests(choice(x.writer, x.judge));
    for (const req of [narrator, referee, scribe]) expect(chatBody(req, modelInfo(req.params.model), adapter, opts).min_p).toBe(FLOOR);
  });

  it('is taken off and the request sent again when the service turns it down by name, and that model is sent none from then on', async () => {
    const { narrator } = await realRequests(choice(x.floorless, x.judge));
    const seen: Sent[] = [];
    const tr = connect('k', opts, {
      fetch: fakeFetch((sent) => (sent.body?.min_p !== undefined ? turnedDown('Unrecognized request argument supplied: min_p') : sse([...streamed('The door opens.'), finish('stop')])), seen),
    });
    expect((await tr.send(narrator)).text).toBe('The door opens.');
    expect(seen.map((s) => bodyOf(s).min_p)).toEqual([FLOOR, undefined]);
    await tr.send(narrator);
    expect(seen.map((s) => bodyOf(s).min_p)).toEqual([FLOOR, undefined, undefined]);
    // Another model keeps it.
    const { narrator: other } = await realRequests(choice(x.writer, x.judge));
    await connect('k', opts, { fetch: fakeFetch(() => sse([delta('Yes.'), finish('stop')]), seen) }).send(other);
    expect(bodyOf(seen[3]).min_p).toBe(FLOOR);
  });

  it('is what is taken off when the error names it and speaks of JSON too, not the schema', async () => {
    const { referee } = await realRequests(choice(x.writer, x.floorlessJson));
    const seen: Sent[] = [];
    const tr = connect('k', opts, {
      fetch: fakeFetch((sent) => (sent.body?.min_p !== undefined ? turnedDown('Invalid JSON payload received. Unknown name "min_p": Cannot find field.')
        : sse([...streamed(JSON.stringify(REFEREE)), finish('stop')])), seen),
    });
    expect((await tr.send(referee)).parsed).toEqual(REFEREE);
    expect(seen.map((s) => [(bodyOf(s).response_format as { type: string }).type, bodyOf(s).min_p])).toEqual([['json_schema', FLOOR], ['json_schema', undefined]]);
  });

  it('is taken off as well when the company the request was passed to turns it down in the stream, before a word', async () => {
    const { narrator } = await realRequests(choice(x.floorlessInStream, x.judge));
    const seen: Sent[] = [];
    const tr = connect('k', opts, {
      fetch: fakeFetch((sent) => sse(sent.body?.min_p !== undefined
        ? [{ error: { message: 'Invalid sampling parameter min_p for this provider', status: 400 } }]
        : [...streamed('The door opens.'), finish('stop')]), seen),
    });
    expect((await tr.send(narrator)).text).toBe('The door opens.');
    expect(seen).toHaveLength(2);
  });

  it('is not taken off once words have arrived, nor for an error that does not name it', async () => {
    const { narrator } = await realRequests(choice(x.floorLate, x.judge));
    const seen: Sent[] = [];
    // Requests to write, not the list of models a refusal may have read (decision 115).
    const asked = () => seen.filter((s) => s.method === 'POST');
    const late = connect('k', opts, { fetch: fakeFetch(() => sse([delta('The door '), { error: { message: 'min_p rejected upstream', status: 400 } }]), seen) });
    await expect(late.send(narrator)).rejects.toMatchObject({ kind: 'bad_request' });
    expect(asked()).toHaveLength(1);
    const other = connect('k', opts, { fetch: fakeFetch(() => turnedDown('Too many messages in the conversation'), seen) });
    await expect(other.send(narrator)).rejects.toMatchObject({ kind: 'bad_request', message: 'Too many messages in the conversation' });
    expect(asked()).toHaveLength(2);
    expect(bodyOf(asked()[1]).min_p).toBe(FLOOR);
  });

  it('is taken off after the schema when the service turns both down, one after the other', async () => {
    const { referee } = await realRequests(choice(x.writer, x.refusesBoth));
    const seen: Sent[] = [];
    const tr = connect('k', opts, {
      fetch: fakeFetch((sent) => (sent.body?.response_format ? turnedDown('response_format json_schema is not supported for this model')
        : sent.body?.min_p !== undefined ? turnedDown('min_p is not supported for this model')
          : sse([...streamed(JSON.stringify(REFEREE)), finish('stop')])), seen),
    });
    expect((await tr.send(referee)).parsed).toEqual(REFEREE);
    expect(seen.map((s) => [!!bodyOf(s).response_format, bodyOf(s).min_p])).toEqual([[true, FLOOR], [false, FLOOR], [false, undefined]]);
  });
});

describe.each(SERVICES)('the question that mends an answer, at $name', ({ connect, x }) => {
  const opts = { privateOnly: false };
  const TOLD = 'The rain stops. You зависит more on luck than skill if this is your strategy.\n\nShe presses closer,她的 arm tightening around your waist.';
  const MENDED = 'The rain stops. You depend more on luck than skill if this is your strategy.\n\nShe presses closer, her arm tightening around your waist.';
  const isQuestion = (s: Sent) => JSON.stringify(s.body?.messages ?? '').includes('⟦');
  const telling = (text = TOLD, cost?: number) =>
    sse([...streamed(text, 7), finish('stop'), usage({ prompt_tokens: 9000, completion_tokens: 60, ...(cost !== undefined ? { cost } : {}) })], 5);
  const words = (w: unknown, cost?: number) =>
    sse([...streamed(JSON.stringify({ words: w })), finish('stop'), usage({ prompt_tokens: 210, completion_tokens: 12, ...(cost !== undefined ? { cost } : {}) })]);

  it('puts the slips back into the telling’s language, and counts the question with the telling', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const seen: Sent[] = [];
    const tr = connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? words(['depend', 'her'], 0.0001) : telling(TOLD, 0.002)), seen) });
    const pieces: string[] = [];
    const res = await tr.send(narrator, { onText: (d) => pieces.push(d) });
    expect(res.text).toBe(MENDED);
    // The telling is shown as it arrives; the question never is.
    expect(pieces.join('')).toBe(TOLD);
    expect(seen).toHaveLength(2);
    const [told, asked] = seen.map((s) => s.body as { model: string; messages: ChatMessage[]; max_tokens: number; min_p?: number });
    expect(asked!.model).toBe(told!.model);
    expect(asked!.messages).toHaveLength(2);
    expect(String(asked!.messages[0]!.content).startsWith(MEND_SYSTEM)).toBe(true);
    expect(asked!.messages[1]).toEqual({
      role: 'user',
      content: 'You ⟦1: зависит⟧ more on luck than skill if this is your strategy.\n\nShe presses closer,⟦2: 她的⟧ arm tightening around your waist.',
    });
    // This model is told the shape in words, with the room that takes.
    expect(asked!.max_tokens).toBe(100 + WORDED_ROOM);
    expect(asked!.min_p).toBe(FLOOR);
    expect(res.usage).toEqual({ input: 9210, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, output: 72 });
    expect(res.cost).toBeCloseTo(0.0021, 10);
  });

  it('leaves the cost to be worked out from the usage when the service gave no exact charge for the question', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const res = await connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? words(['depend', 'her']) : telling(TOLD, 0.002))) }).send(narrator);
    expect(res.text).toBe(MENDED);
    expect(res.cost).toBeUndefined();
  });

  it('asks nothing when the telling has no slip, or only words the game sent itself', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    narrator.params.messages.push({ role: 'user', content: 'I greet Сергей, the ferryman.' });
    const seen: Sent[] = [];
    const said = 'Сергей nods to you. Não, he says; the café is shut.';
    expect((await connect('k', opts, { fetch: fakeFetch(() => telling(said), seen) }).send(narrator)).text).toBe(said);
    expect(seen).toHaveLength(1);
  });

  it('keeps the telling as it came when the question fails or its answer cannot be used, and counts what it cost', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const failing = await connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? json({ error: { message: 'Internal error' } }, 500) : telling(TOLD))) }).send(narrator);
    expect(failing.text).toBe(TOLD);
    expect(failing.usage.input).toBe(9000);
    for (const answer of [['depend'], 'depend, her', null]) {
      const res = await connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? words(answer) : telling(TOLD))) }).send(narrator);
      expect(res.text).toBe(TOLD);
      expect(res.usage.input).toBe(9210);
    }
    const rambling = await connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? sse([delta('I would say "depend" and "her".'), finish('stop')]) : telling(TOLD))) }).send(narrator);
    expect(rambling.text).toBe(TOLD);
  });

  it('asks nothing about a refusal', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const seen: Sent[] = [];
    const refusal = (text: string) => ({ choices: [{ index: 0, delta: { refusal: text }, finish_reason: null }] });
    const res = await connect('k', opts, {
      fetch: fakeFetch(() => sse([delta('You зависит more on luck than skill, and the whole harbour knows it. '), refusal('I won’t write this.'), finish('stop')]), seen),
    }).send(narrator);
    expect(res.stop).toBe('refusal');
    expect(seen).toHaveLength(1);
  });

  it('mends one slip and leaves another whose word cannot be used', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const res = await connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? words(['他依赖', 'her']) : telling(TOLD))) }).send(narrator);
    expect(res.text).toBe(TOLD.replace('closer,她的', 'closer, her'));
  });

  it('stops when the player stops it while the question is asked', async () => {
    const { narrator } = await realRequests(choice(x.writer, x.judge));
    const player = new AbortController();
    const story = fakeFetch(() => telling(TOLD));
    const quiet = silentFetch();
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(init?.body ?? '').includes('⟦')) return story(input, init);
      setTimeout(() => player.abort(), 0);
      return quiet(input, init);
    }) as typeof fetch;
    await expect(connect('k', opts, { fetch: f }).send(narrator, { signal: player.signal })).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('gives up on a question that goes quiet after half a minute, keeps the telling, and still holds the model to its schema after', async () => {
    const { narrator, referee } = await realRequests(choice(x.quiet, x.quiet));
    const seen: Sent[] = [];
    const answers = fakeFetch((sent) => (sent.body?.response_format ? sse([...streamed(JSON.stringify(REFEREE)), finish('stop')]) : telling(TOLD)), seen);
    const quiet = silentFetch(seen);
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => (String(init?.body ?? '').includes('⟦') ? quiet(input, init) : answers(input, init))) as typeof fetch;
    vi.useFakeTimers();
    try {
      const told = connect('k', opts, { fetch: f }).send(narrator);
      await vi.advanceTimersByTimeAsync(30_000);
      expect((await told).text).toBe(TOLD);
      expect((await connect('k', opts, { fetch: f }).send(referee)).parsed).toEqual(REFEREE);
      expect((bodyOf(seen[seen.length - 1]).response_format as { type: string } | undefined)?.type).toBe('json_schema');
    } finally {
      vi.useRealTimers();
    }
  });

  it('mends the strings of a structured answer, which must still fit its schema', async () => {
    const { scribe } = await realRequests(choice(x.writer, x.judge));
    const slipped: ScribeOut = { ...SCRIBE, summary: 'You watched the bridge. Mira 认为 the Watch is nervous about something.' };
    const seen: Sent[] = [];
    const tr = connect('k', opts, { fetch: fakeFetch((sent) => (isQuestion(sent) ? words(['thinks']) : sse([...streamed(JSON.stringify(slipped)), finish('stop')])), seen) });
    expect((await tr.send(scribe)).parsed).toEqual({ ...SCRIBE, summary: 'You watched the bridge. Mira thinks the Watch is nervous about something.' });
    expect(seen).toHaveLength(2);
    // Held to its own small schema, where the model can be.
    expect((bodyOf(seen[1]).response_format as { json_schema?: { name: string } } | undefined)?.json_schema?.name).toBe('answer');

    // A word that would break the answer's schema leaves it as it was.
    const Short = z.object({ label: z.string().max(40) });
    const req: LlmRequest = { role: 'referee', params: { model: x.judge.id, max_tokens: 100, system: 'Label the moment.', messages: [{ role: 'user', content: 'Mira looks at the Watch.' }] }, schema: Short };
    const asked: Sent[] = [];
    const long = connect('k', opts, {
      fetch: fakeFetch((sent) => (isQuestion(sent) ? words(['thinks long and hard about whether']) : sse([...streamed('{"label":"Mira 认为 the Watch is nervous"}'), finish('stop')])), asked),
    });
    expect((await long.send(req)).parsed).toEqual({ label: 'Mira 认为 the Watch is nervous' });
    expect(asked).toHaveLength(2);
  });
});
