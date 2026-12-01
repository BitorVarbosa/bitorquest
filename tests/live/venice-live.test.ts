// A live check on Venice with a real key, for decisions 114 and 115. Never part of the ordinary run: it
// runs only with BQ_LIVE=1 and the key in BQ_LIVE_KEY, read from the environment and never written,
// printed or kept. What it spends is counted from Venice's own charges, and it stops past BQ_LIVE_CAP
// dollars (0.60 when not set).
//
//   floor      Gemma 4 tells turns of the sample story with the chances of its candidate words shown
//              (the one Gemma left on Venice that shows them): how often a word in another alphabet
//              would be written, with no floor, with Venice's likely top_p, and with a floor.
//   narrators  Each model plays the same turns of the sample story, with the Venice plan's referee:
//              speech written in the game's format, words mended, what a turn costs, how long it takes.
//   builders   Each model builds the same world from a description.
//
// Run it with tests/live/run-live.ps1, which asks for the key with the typing hidden and clears it
// afterwards. BQ_LIVE_PART is floor, narrators, builders or all; BQ_LIVE_OUT names a file for the full
// report; --silent=false shows the progress. BQ_LIVE_DRY=1 runs it all on the demo client instead,
// sending nothing, to check the harness itself.
import { beforeAll, describe, it } from 'vitest';
import { WorldBuilder, newDraft, type BuildInput } from '../../src/game/builder';
import { slipsIn } from '../../src/game/llm/foreign';
import { mockTransport } from '../../src/game/llm/mock';
import { costOf, modelInfo, registerModel, type TokenUsage } from '../../src/game/llm/models';
import { chatBody } from '../../src/game/llm/openai';
import { parseReply } from '../../src/game/llm/parse';
import type { ModelChoice } from '../../src/game/llm/requests';
import type { Transport } from '../../src/game/llm/transport';
import { VENICE_BASE, listVeniceModels, veniceAdapter, veniceTransport } from '../../src/game/llm/venice';
import { Session } from '../../src/game/session';
import { newStory } from '../../src/game/story';
import { glassRoadSeed } from '../../src/packs/lanternCoast';
import { model as standIn } from '../fakeService';
import { harness, memoryScenes } from '../helpers';

// Node's environment, read here only: the game itself never touches it, and has no Node types.
const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const KEY = env.BQ_LIVE === '1' ? (env.BQ_LIVE_KEY ?? '').trim() : '';
const DRY = env.BQ_LIVE_DRY === '1';
const capAsked = Number((env.BQ_LIVE_CAP ?? '').replace(',', '.'));
/** Never without a cap: what cannot be read as dollars is the default. */
const CAP = Number.isFinite(capAsked) && capAsked > 0 ? capAsked : 0.6;
const PART = env.BQ_LIVE_PART ?? 'all';
const OUT = env.BQ_LIVE_OUT ?? '';
const doing = (part: string) => PART === 'all' || PART === part;

const v = (id: string) => `venice:${id}`;
const FLOOR_MODEL = v('google-gemma-4-26b-a4b-it');
const JUDGE = v('deepseek-v4-flash');
const WRITERS = [v('deepseek-v4-1-flash-1017-uncensored'), v('glm-5-3-flash-uncensored'), v('olafangensan-glm-4.7-flash-heretic')];
/** How many times each narrator request is told again for the floor. */
const ROUNDS = 2;

/** Turns of the sample story that make people talk, which is where the format shows. */
const ACTIONS = [
  'I look around and take stock of who is watching the bridge.',
  'I ask Mira what she makes of the Watch.',
  'I tell Mira we should find out what came through the gate, and ask her who might know.',
  'I walk up to the nearest guard and ask, politely, what happened at the gate last night.',
  'I ask the guard whether anyone was hurt, and who gave the order to close the gate.',
  'I thank him, step back, and ask Mira quietly what she thinks he left out.',
];

const INPUT: BuildInput = {
  source: { kind: 'description', text: 'A mining valley where the ore is running out and nobody will say so.' },
  premise: 'A clerk of the Miners’ Lodge who notices that the numbers do not add up.',
  name: 'Robin',
  table: { style: 'adventure', powers: 'focus', companions: 0, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
};

// ---------- What is spent, and what is found ----------

let spent = 0;
const report: Record<string, unknown> = { at: new Date().toISOString(), dry: DRY, cap: CAP };
async function save(): Promise<void> {
  report.spent = Number(spent.toFixed(5));
  if (!OUT) return;
  const fs = (await import(/* @vite-ignore */ 'node:fs' as string)) as { writeFileSync: (path: string, data: string) => void };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
}
function spend(dollars: number): void {
  spent += dollars;
  if (spent > CAP) throw new Error(`Stopped: $${spent.toFixed(4)} spent, past the cap of $${CAP}.`);
}
const round = (n: number, places = 4) => Number(n.toFixed(places));
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : null);

interface Call { role: string; model: string; ms: number; cost: number; usage: TokenUsage; text: string; stop: string | null }

/** A connection that counts what each answer cost and stops past the cap. */
function counted(inner: Transport, log: Call[]): Transport {
  return {
    simulated: inner.simulated,
    async send(req, o) {
      if (spent > CAP) throw new Error('Past the cap: nothing more is sent.');
      const t0 = Date.now();
      const res = await inner.send(req, o);
      const cost = res.simulated ? 0 : res.cost ?? costOf(res.model, res.usage);
      log.push({ role: req.role, model: res.model, ms: Date.now() - t0, cost, usage: res.usage, text: req.schema ? '' : res.text, stop: res.stop });
      spend(cost);
      return res;
    },
  };
}

type Mended = { role: string; slips: string[] };
/** The browser's fetch, watched for the questions that mend words in another alphabet (decision 114). */
function watched(mends: Mended[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? init.body : '';
    if (body.includes('⟦')) {
      const sent = JSON.parse(body) as { prompt_cache_key?: string; messages: { content: unknown }[] };
      const lines = String(sent.messages[sent.messages.length - 1]?.content ?? '');
      mends.push({ role: String(sent.prompt_cache_key ?? '').replace(/^bq-/, ''), slips: [...lines.matchAll(/⟦\d+: ([^⟧]+)⟧/g)].map((m) => m[1]!) });
    }
    return fetch(input, init);
  }) as typeof fetch;
}

const connect = (mends: Mended[]): Transport => (DRY ? mockTransport({ streamDelay: 0 }) : veniceTransport(KEY, { privateOnly: true }, { fetch: watched(mends) }));
const budget = { spentToday: () => 0, cap: () => 100, record: () => {} };

// ---------- The floor ----------

const OTHER = new RegExp(String.raw`(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L}`, 'u');
interface Position { token: string; logprob: number; top_logprobs?: { token: string; logprob: number }[] }

/**
 * From the chances shown at each word: how many words in another alphabet would be written, on average,
 * by sampling straight from the model, from its likeliest 95% (top_p 0.95), and above a floor of 0.05
 * and of 0.1 (min_p), each among the candidates it keeps. Only the 20 likeliest candidates are shown,
 * so these are a little low.
 */
function weigh(positions: Position[]) {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const w = { positions: 0, withOther: 0, writtenOther: 0, raw: 0, nucleus95: 0, floor05: 0, floor10: 0, ratios: { under1: 0, to5: 0, to10: 0, over10: 0 }, near: [] as string[] };
  for (const pos of positions) {
    const cands = (pos.top_logprobs ?? []).map((c) => ({ token: c.token, p: Math.exp(c.logprob) }));
    if (!cands.length) continue;
    w.positions++;
    if (OTHER.test(pos.token)) w.writtenOther++;
    const top = Math.max(...cands.map((c) => c.p));
    const best = cands.find((c) => c.p === top)!.token;
    const other = cands.filter((c) => OTHER.test(c.token));
    if (other.length) w.withOther++;
    for (const c of other) {
      const r = c.p / top;
      if (r < 0.01) w.ratios.under1++; else if (r < 0.05) w.ratios.to5++; else if (r < 0.1) w.ratios.to10++; else w.ratios.over10++;
      if (r >= 0.03 && w.near.length < 15) w.near.push(`${JSON.stringify(c.token)} at ${(r * 100).toFixed(1)}% of ${JSON.stringify(best)}`);
    }
    w.raw += sum(other.map((c) => c.p));
    const sorted = [...cands].sort((a, b) => b.p - a.p);
    const nucleus: typeof cands = [];
    let mass = 0;
    for (const c of sorted) { nucleus.push(c); mass += c.p; if (mass >= 0.95) break; }
    w.nucleus95 += sum(nucleus.filter((c) => OTHER.test(c.token)).map((c) => c.p)) / sum(nucleus.map((c) => c.p));
    for (const [key, floor] of [['floor05', 0.05], ['floor10', 0.1]] as const) {
      const kept = cands.filter((c) => c.p >= floor * top);
      w[key] += sum(kept.filter((c) => OTHER.test(c.token)).map((c) => c.p)) / sum(kept.map((c) => c.p));
    }
  }
  return w;
}

let shown = 20;
/** One telling with the chances shown, asked of Venice directly; fewer candidates if it will not show 20. */
async function withChances(body: Record<string, unknown>): Promise<{ text: string; positions: Position[] }> {
  if (DRY) {
    const ln = Math.log;
    return {
      text: 'You depend more on luck.',
      positions: [
        { token: 'You', logprob: ln(0.9), top_logprobs: [{ token: 'You', logprob: ln(0.9) }, { token: 'Вы', logprob: ln(0.02) }] },
        { token: ' depend', logprob: ln(0.4), top_logprobs: [{ token: ' depend', logprob: ln(0.4) }, { token: ' rely', logprob: ln(0.3) }, { token: ' зависит', logprob: ln(0.05) }] },
      ],
    };
  }
  for (;;) {
    const res = await fetch(`${VENICE_BASE}/chat/completions`, { method: 'POST', headers: veniceAdapter.headers(KEY), body: JSON.stringify({ ...body, top_logprobs: shown }) });
    if (res.status === 400 && shown > 5) { shown = 5; continue; }
    if (!res.ok) throw new Error(`Venice answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = (await res.json()) as {
      choices?: { message?: { content?: string }; logprobs?: { content?: Position[] } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      cost?: { usd?: number } | number;
    };
    const u = j.usage ?? {};
    const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
    const usage: TokenUsage = { input: Math.max(0, (u.prompt_tokens ?? 0) - cached), cacheRead: cached, cacheWrite5m: 0, cacheWrite1h: 0, output: u.completion_tokens ?? 0 };
    const charged = typeof j.cost === 'number' ? j.cost : Number(j.cost?.usd);
    spend(Number.isFinite(charged) ? charged : costOf(FLOOR_MODEL, usage));
    return { text: j.choices?.[0]?.message?.content ?? '', positions: j.choices?.[0]?.logprobs?.content ?? [] };
  }
}

// ---------- Narrators and world builders ----------

const choiceFor = (writer: string): ModelChoice => ({ narrator: writer, referee: JUDGE, scribe: JUDGE, architect: writer, vision: JUDGE, effort: 'low' });
const quoted = /["“”«»]/;

async function narrate(writer: string) {
  let t = 1_800_000_000_000;
  const calls: Call[] = [];
  const mends: Mended[] = [];
  const session = new Session(newStory(glassRoadSeed(), t), {
    transport: counted(connect(mends), calls), models: () => choiceFor(writer), budget, now: () => t, paging: () => false, scenes: memoryScenes(), save: () => {},
  });
  const errors: string[] = [];
  for (const [i, action] of ACTIONS.entries()) {
    await session.submit(action);
    t += 60_000;
    const b = session.blocker;
    if (b) { errors.push(`${action} -> ${'message' in b ? b.message : b.kind}`); session.dismiss(); }
    console.log(`${writer}: turn ${i + 1} of ${ACTIONS.length} told; $${spent.toFixed(4)} spent in all`);
  }
  const told = calls.filter((c) => c.role === 'narrator' && c.text);
  let tagged = 0;
  let prose = 0;
  let facts = 0;
  for (const c of told) {
    const { parts } = parseReply(c.text);
    tagged += parts.filter((p) => p.type === 'say').length;
    prose += parts.filter((p) => p.type === 'narration' && quoted.test(p.text)).length;
    if (/={3,}/.test(c.text)) facts++;
  }
  // As the game shows them, after reading speech written as prose into bubbles.
  const beats = session.scene.turns.flatMap((turn) => turn.beats);
  const bubbles = beats.filter((b) => b.type === 'say').length;
  const leftInProse = beats.filter((b) => b.type === 'narration' && quoted.test(b.text)).length;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return {
    model: writer, turns: told.length, errors,
    taggedPct: pct(tagged, tagged + prose), bubblesPct: pct(bubbles, bubbles + leftInProse), factsPct: pct(facts, told.length),
    mended: mends.filter((x) => x.role === 'narrator').length, slips: mends.flatMap((x) => x.slips),
    costPerTurn: round(sum(calls.map((c) => c.cost)) / Math.max(1, told.length), 5),
    narratorCost: round(sum(told.map((c) => c.cost)) / Math.max(1, told.length), 5),
    narratorSeconds: round(sum(told.map((c) => c.ms)) / Math.max(1, told.length) / 1000, 1),
    narratorOutTokens: Math.round(sum(told.map((c) => c.usage.output)) / Math.max(1, told.length)),
    sample: told[1]?.text.slice(0, 700) ?? '',
  };
}

async function buildWorld(writer: string) {
  const calls: Call[] = [];
  const mends: Mended[] = [];
  const builder = new WorldBuilder(newDraft(`live-${writer}`, structuredClone(INPUT), 0), {
    transport: counted(connect(mends), calls), models: () => choiceFor(writer), budget, save: () => {}, now: () => Date.now(),
  });
  let step: string | null = null;
  builder.subscribe(() => {
    if (builder.current && builder.current !== step) console.log(`${writer}: building ${builder.current}; $${spent.toFixed(4)} spent in all`);
    step = builder.current;
  });
  const t0 = Date.now();
  await builder.build();
  const template = builder.accept();
  const asked = calls.filter((c) => c.role === 'architect');
  const people = (template?.world as { people?: unknown } | undefined)?.people;
  return {
    model: writer, built: !!template, state: builder.draft.state, failed: builder.draft.failed ?? null,
    steps: Object.keys(builder.draft.steps).length, asked: asked.length, cutOff: asked.filter((c) => c.stop === 'max_tokens').length,
    people: Array.isArray(people) ? people.length : people && typeof people === 'object' ? Object.keys(people).length : 0,
    mended: mends.length, cost: round(calls.reduce((s, c) => s + c.cost, 0)), minutes: round((Date.now() - t0) / 60_000, 1),
    outTokens: asked.reduce((s, c) => s + c.usage.output, 0),
  };
}

// ---------- The runs ----------

describe.skipIf(!KEY && !DRY)('live on Venice', () => {
  const have = new Set<string>();

  beforeAll(async () => {
    const wanted = [FLOOR_MODEL, JUDGE, ...WRITERS];
    if (DRY) {
      for (const id of wanted) { registerModel(standIn(id, { structured: true })); have.add(id); }
    } else {
      for (const m of await listVeniceModels()) if (wanted.includes(m.id)) { registerModel(m); have.add(m.id); }
    }
    report.missing = wanted.filter((id) => !have.has(id));
    await save();
  });

  it('floor: how often Gemma 4 would write a word in another alphabet, with and without the floor', async () => {
    if (!doing('floor')) return;
    if (!have.has(FLOOR_MODEL)) { report.floor = 'model not on Venice'; await save(); return; }
    // The narrator's requests exactly as the game builds them for Gemma, along the sample story (the demo client answers them).
    const h = harness({ models: { narrator: FLOOR_MODEL, referee: JUDGE, scribe: JUDGE, effort: 'low' } });
    for (const action of ACTIONS) await h.session.submit(action);
    const requests = h.requests.filter((r) => r.role === 'narrator' && !r.schema);
    const gemma = modelInfo(FLOOR_MODEL);
    const positions: Position[] = [];
    const seen: string[] = [];
    let tellings = 0;
    for (let n = 0; n < ROUNDS; n++) {
      for (const req of requests) {
        // No floor here: the chances are read as the model gives them.
        const body: Record<string, unknown> = { ...chatBody(req, gemma, veniceAdapter, { privateOnly: true }, false), stream: false, logprobs: true };
        delete body.stream_options;
        const got = await withChances(body);
        positions.push(...got.positions);
        seen.push(...slipsIn([got.text], '').map((s) => s.run));
        tellings++;
        console.log(`floor: telling ${tellings} of ${ROUNDS * requests.length}, ${got.positions.length} words; $${spent.toFixed(4)} spent in all`);
      }
    }
    const w = weigh(positions);
    const per1000 = (x: number) => round((x / Math.max(1, w.positions)) * 1000, 3);
    report.floor = {
      model: FLOOR_MODEL, tellings, shownCandidates: shown, ...w,
      expectedPer1000Words: { none: per1000(w.raw), topP95: per1000(w.nucleus95), floor05: per1000(w.floor05), floor10: per1000(w.floor10) },
      written: seen,
    };
    await save();
    console.log(JSON.stringify(report.floor, null, 1));
  }, 30 * 60_000);

  it('narrators: the same turns of the sample story on each model', async () => {
    if (!doing('narrators')) return;
    const results = await Promise.all(WRITERS.filter((w) => have.has(w)).map((w) => narrate(w)));
    report.narrators = results;
    await save();
    console.log(JSON.stringify(results.map(({ sample: _s, ...r }) => r), null, 1));
    for (const r of results) console.log(`\n--- ${r.model}, its second telling ---\n${r.sample}`);
  }, 40 * 60_000);

  it('builders: the same world built by each model', async () => {
    if (!doing('builders')) return;
    const results = await Promise.all(WRITERS.filter((w) => have.has(w)).map((w) => buildWorld(w)));
    report.builders = results;
    await save();
    console.log(JSON.stringify(results, null, 1));
  }, 60 * 60_000);
});
