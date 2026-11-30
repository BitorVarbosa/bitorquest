// "Find the laws in my description" (decision 109): for a world built before laws were kept apart, one request on
// the cheap model reads the description the player wrote and returns the laws it states, in its own words, and
// which of them the core (the summary the narrator is given) contradicts or leaves out. Nothing is changed: the
// player picks what to keep. Not for a document world, whose text is not kept after its build.
import { z } from 'zod';
import { t } from '../i18n';
import { BudgetReached } from './builder';
import { cleanLaws } from './laws';
import { costOf, modelInfo } from './llm/models';
import type { ModelChoice } from './llm/requests';
import { NO_TURN, type LlmRequest, type MessageParams, type Transport } from './llm/transport';
import type { Budget } from './session';
import type { UsageEntry, WorldTemplate } from './types';

/** The answer to "Find the laws in my description". */
export const FoundLawsOut = z.object({
  laws: z.array(z.string()).describe('Each law the description states, quoted or as close to its own words as a law can be, one sentence, at most 160 characters; at most eight. A law rules something out for everyone ("There is no magic"); it names nobody and makes nothing certain. None when the description states none.'),
  contradicted: z.array(z.string()).describe('Those of the laws above that the SUMMARY contradicts or leaves out, word for word as you wrote them above.'),
});

const FIND_SYSTEM = 'You read the description a player wrote of a world for a role-playing story and find its laws: what the description says is always true there, for everyone, such as "There is no magic", "The dead stay dead", "Nobody leaves the island". Keep the player\'s own words. A law rules something out; it never names a person and never makes anything certain. Leave out ordinary facts (a city\'s name, who rules), customs that can be broken, and anything about one hero. Then say which of those laws the SUMMARY of the world contradicts or leaves out.';

/** The most of a description that is read: what world creation takes. */
const DESCRIPTION_MAX = 12000;

/** One request on the cheap model (the scribe's): the laws a description states, and those its summary lost. */
export function findLawsRequest(description: string, core: string, language: 'en' | 'pt', models: ModelChoice): LlmRequest {
  const text = [
    "THE DESCRIPTION (the player's words):",
    description.slice(0, DESCRIPTION_MAX),
    '',
    'THE SUMMARY of the world (what the narrator is given):',
    core,
    ...(language === 'pt' ? ['', 'LANGUAGE The description is in Brazilian Portuguese: write the laws in it.'] : []),
  ].join('\n');
  const model = models.scribe;
  const info = modelInfo(model);
  const params: MessageParams = {
    model,
    max_tokens: 700,
    system: FIND_SYSTEM,
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    ...(info.thinkingOff ? { thinking: info.thinkingOff as MessageParams['thinking'] } : {}),
    output_config: { effort: 'low' },
  };
  return { role: 'scribe', params, schema: FoundLawsOut, hints: { ...NO_TURN, findLaws: { description, core } } };
}

/** What finding the laws costs, about, in dollars: the instructions, description and summary read, the laws written. */
export function findLawsEstimate(description: string, model: string): number {
  const m = modelInfo(model);
  return ((300 + Math.min(description.length, DESCRIPTION_MAX) / 4 + 400) * m.input + 350 * m.output) / 1_000_000;
}

/** Whether a world's laws can be looked for in its description: only a world built from one. */
export function canFindLaws(template: WorldTemplate): boolean {
  return template.source.kind === 'description' && template.source.text.trim().length > 0;
}

export interface FindLawsDeps { transport: Transport; models: () => ModelChoice; budget: Budget; now: () => number }

/**
 * The laws a world's description states, in its words, and those the core contradicts or leaves out. Throws
 * BudgetReached when today's limit is reached, and an error when nothing usable came back. Changes nothing.
 */
export async function findLaws(template: WorldTemplate, deps: FindLawsDeps, ledger = `world:${template.id}`): Promise<{ laws: string[]; contradicted: string[]; usage: UsageEntry }> {
  if (deps.budget.spentToday() >= deps.budget.cap()) throw new BudgetReached();
  const res = await deps.transport.send(findLawsRequest(template.source.text, template.world.core, template.table.language === 'pt' ? 'pt' : 'en', deps.models()));
  const usage: UsageEntry = { at: deps.now(), role: 'scribe', model: res.model, ...res.usage, cost: res.cost ?? costOf(res.model, res.usage), simulated: res.simulated };
  deps.budget.record(usage, ledger);
  const out = FoundLawsOut.safeParse(res.parsed);
  if (!out.success) throw new Error(t('No laws came back this time. Nothing was changed: try again.'));
  const laws = cleanLaws(out.data.laws);
  const said = new Set(laws.map((l) => l.toLowerCase()));
  return { laws, contradicted: cleanLaws(out.data.contradicted).filter((l) => said.has(l.toLowerCase())), usage };
}
