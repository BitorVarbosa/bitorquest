// The app's state outside any one story: settings, the API key, the list of stories, what was spent.
// One object, `app`, that screens read through the useApp() hook.
import { useSyncExternalStore } from 'react';
import { clockLabel, type PowerLevel } from '../engine';
import { storyBook } from '../game/book';
import { BudgetReached, WorldBuilder, newDraft, type BuildInput, type WorldDraft } from '../game/builder';
import { proposeCharacter, startSeed, type CharacterProposal, type Described } from '../game/creation';
import { firstHeroName, legendsFrom, plainStranger, prepareStranger, rewriteEstimate, strangerPlan } from '../game/stranger';
import { APPEARANCE_MAX, LOOK_MAX } from '../game/cards';
import type { Details } from '../game/details';
import type { DocState } from '../game/ingest';
import { anthropicTransport, checkKey } from '../game/llm/anthropic';
import { mockTransport } from '../game/llm/mock';
import {
  PRESETS, SERVICES, SERVICE_NAME, gameModelId, registerModel, roleModels, serviceOf, servicesOf,
  type ModelInfo, type Preset, type RoleModels, type Service,
} from '../game/llm/models';
import { costOf } from '../game/llm/models';
import { checkNanoKey, nanoTransport } from '../game/llm/nanogpt';
import { pictureRequest, pictureWords, type ModelChoice } from '../game/llm/requests';
import { byService } from '../game/llm/route';
import { LlmError, type Transport } from '../game/llm/transport';
import { checkVeniceKey, veniceTransport } from '../game/llm/venice';
import { suggestPlan } from '../game/llm/plans';
import { modelsOf } from './services';
import { SAVE_VERSION, SaveError, fromFile, toFile, upgrade } from '../game/save';
import { Session, type Budget, type GoneBack, type SceneStore } from '../game/session';
import { cleanLaws, lawsOf } from '../game/laws';
import { CORE_MIN, cleanCore } from '../game/world';
import { canFindLaws, findLaws, findLawsEstimate } from '../game/findLaws';
import { cleanLibrary, cleanSample, type LibrarySample } from '../game/telling';
import { cleanScales, type Scale } from '../game/scales';
import { prepareOwnStart, type OwnOpening } from '../game/ownStart';
import { estimateExpand, estimateOwnStart, type OwnHero } from '../game/llm/architect';
import { currentScene, newStory } from '../game/story';
import type { SceneArchive, Story, StorySettings, UsageEntry, World, WorldTemplate } from '../game/types';
import { worldFromFile, worldToFile } from '../game/worldFile';
import { glassRoadSeed, lanternCoast, lanternCoastTemplate } from '../packs/lanternCoast';
import { hasWords, lang, setLang, t, type Lang } from '../i18n';
import { applyUpdate, install, promptInstall, startInstall } from './install';
import { BACK_PREFIX, BACKUP_PREFIX, db, dayKey, getKv, setKv, type SceneRow, type StoryRow, type UsageRow } from './db';
import {
  DEFAULT_LOOK, THEMES, activeTheme, chooseCustom, chooseTheme, cleanLook, deriveTheme, motionOn,
  type Backdrop, type CustomTheme, type Motion, type ThemeDef,
} from './themes';

export interface AppSettings {
  /** Where the API key is kept: in this browser's storage, or only until the tab closes. */
  keep: 'device' | 'session';
  language: 'en' | 'pt';
  /** Dollars per day. Play pauses when the day's real spending reaches it. */
  dailyCap: number;
  preset: Preset | 'custom';
  models: RoleModels;
  /** How hard the narrator thinks before writing. Higher costs more. */
  effort: 'low' | 'medium' | 'high';
  /** Show long replies passage by passage, with Continue. */
  paging: boolean;
  diceAnimation: boolean;
  /** The player throws the dice: a roll waits for them to press the die. Off: the app throws as soon as a roll is called for. */
  throwDice: boolean;
  /** The look: 'system' (follow the device), the id of a theme in themes.ts, or 'custom' (the player's own colours). */
  theme: string;
  /** The last dark theme chosen and the last light one. 'system' and the sun and moon button switch between them. */
  themeDark: string;
  themeLight: string;
  /** The player's own theme, as picked. themes.ts brings the colours into a readable range. */
  custom: CustomTheme;
  /** What moves behind the page: nothing, soft glows, or glows with rising sparks. */
  backdrop: Backdrop;
  /** Animations: on, off, or 'auto' (on unless the device asks for less motion). */
  motion: Motion;
  /** Use the demo narrator: canned text, nothing sent, nothing charged. */
  demo: boolean;
  /** The welcome screen has been completed. */
  onboarded: boolean;
  /**
   * Models of Venice and NanoGPT chosen at some time, newest first, with their prices and what they can
   * do, as those services listed them: the requests and the usage records are priced and named from these.
   */
  providerModels: ModelInfo[];
  /** Send NanoGPT requests only to providers that keep nothing of them. */
  nanoPrivate: boolean;
  /** Offer only Venice's own models, which keep nothing; Venice's "anonymized" models pass the text on to another company. */
  venicePrivate: boolean;
  /** Laws the player gave the sample world (decision 109). Its template is made by code, so they are kept here; each new story in it gets them. */
  sampleLaws?: string[];
  /** What the narrator is always told of the sample world, when the player changed it (decision 117). Kept here for the same reason. */
  sampleCore?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  keep: 'device', language: 'en', dailyCap: 1, preset: 'balanced', models: PRESETS.balanced, effort: 'low',
  paging: true, diceAnimation: true, throwDice: true, ...DEFAULT_LOOK, demo: true, onboarded: false,
  providerModels: [], nanoPrivate: false, venicePrivate: true,
};

/**
 * A key pasted for the wrong service is never sent there: a key is a secret, and the other company
 * would see it. Keys say whose they are: Claude's start "sk-ant-", NanoGPT's "sk-nano-", Venice's
 * "VENICE".
 */
export function refuseOtherServicesKey(service: Service, key: string): void {
  const k = key.trim();
  const owner: Service | null = /^sk-ant-/i.test(k) ? 'anthropic' : /^sk-nano-/i.test(k) ? 'nanogpt' : /^venice/i.test(k) ? 'venice' : null;
  if (owner && owner !== service) {
    throw new LlmError('auth', t('This looks like a {owner} key. Choose {owner} to use it; it was not sent to {service}.', { owner: SERVICE_NAME[owner], service: SERVICE_NAME[service] }), null, null, service);
  }
}

/** A NanoGPT narrator chosen in the version that allowed only that, as it was kept. */
interface LegacyNano { id: string; name?: string; description?: string; category?: string; input: number; output: number; cacheRead: number; context?: number | null; maxOutput?: number | null; thinks?: boolean; canStopThinking?: boolean }

/** Settings kept by an earlier version, brought to this one: a NanoGPT narrator becomes the narrator's model. */
export function upgradeSettings(kept: Partial<AppSettings> & { nanoNarrator?: string | null; nanoModels?: LegacyNano[] }): Partial<AppSettings> {
  const { nanoNarrator, nanoModels, ...rest } = kept;
  if (!nanoModels?.length && !nanoNarrator) return rest;
  const old: ModelInfo[] = (nanoModels ?? []).map((m) => ({
    id: gameModelId('nanogpt', m.id), label: m.name || m.id, input: m.input, output: m.output, cacheRead: m.cacheRead,
    thinkingOff: !m.thinks || m.canStopThinking ? { type: 'disabled' } : null,
    structured: false, vision: false, thinks: !!m.thinks, efforts: m.canStopThinking ? ['none'] : [],
    privacy: m.category === 'Private/TEE' ? 'private' : 'passed-on', context: m.context ?? null, maxOutput: m.maxOutput ?? null,
    description: m.description ?? '', category: m.category ?? '',
  }));
  const providerModels = [...(rest.providerModels ?? []), ...old.filter((m) => !(rest.providerModels ?? []).some((x) => x.id === m.id))];
  // Only story turns and questions to the narrator went to NanoGPT: world building stays on the model it used.
  const models = nanoNarrator && rest.models
    ? { ...rest.models, architect: rest.models.architect ?? rest.models.narrator, narrator: gameModelId('nanogpt', nanoNarrator) }
    : rest.models;
  return { ...rest, providerModels, ...(models ? { models } : {}), ...(nanoNarrator ? { preset: 'custom' as const } : {}) };
}

/**
 * Look commands for "&script=" (development and screenshots only): "theme:<id>", "light" (Paper),
 * "fx:<still|glow|embers>", "motion:<on|off>", and "custom:<bg>,<second or ->,<accent or ->[,light]" with
 * colours written without the "#", for example "custom:ff0000,00ff00,-,light".
 */
const LOOK_COMMANDS = new Set(['theme', 'light', 'fx', 'motion', 'custom']);
function devLook(st: AppSettings, cmd: string, arg: string): AppSettings {
  const hex = (v: string | undefined) => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);
  if (cmd === 'custom') {
    const parts = arg.split(',');
    const custom: CustomTheme = { bg: hex(parts[0]) ?? st.custom.bg, bg2: hex(parts[1]), accent: hex(parts[2]), light: parts.includes('light') };
    return { ...st, ...chooseCustom(st, custom, false) };
  }
  const change = cmd === 'fx' ? { backdrop: arg } : cmd === 'motion' ? { motion: arg } : chooseTheme(st, cmd === 'light' ? 'paper' : arg, false);
  return { ...st, ...cleanLook({ ...st, ...change }) };
}

const SESSION_KEY = 'bq-key';
/** Where each service's key is kept: in this browser's storage, or for this session only. */
const KEY_SLOT: Record<Service, { kv: string; session: string }> = {
  anthropic: { kv: 'apiKey', session: SESSION_KEY },
  venice: { kv: 'veniceKey', session: 'bq-venice-key' },
  nanogpt: { kv: 'nanoKey', session: 'bq-nano-key' },
};
const LOOK_CACHE = 'bq-look';

/**
 * Put back the colours that were showing when the app was last closed. Called before anything is
 * drawn; the full theme is applied again once the settings have loaded. Colours only, nothing personal.
 */
export function restoreLook(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(LOOK_CACHE) ?? 'null') as { vars?: Record<string, string>; light?: boolean; fx?: boolean } | null;
    if (!saved?.vars) return;
    const root = document.documentElement;
    for (const [name, value] of Object.entries(saved.vars)) if (name.startsWith('--') && typeof value === 'string') root.style.setProperty(name, value);
    root.classList.toggle('theme-light', !!saved.light);
    if (saved.fx) root.dataset.fx = '1';
  } catch { /* nothing saved, or storage is unavailable */ }
}

/** Scripted turns for "?demo=1&play=N" (development and screenshots only). */
const DEV_SCRIPT = [
  'say:I look around and take stock of who is watching the bridge.',
  'say:I ask Mira what she makes of the Watch.',
  'say:I try to bluff my way past Captain Roth with a straight face.',
  'say:I sit with Mira for a while, away from the others.',
  'say:I search the stalls for anything out of place.',
  'go:guild_house',
  'say:I ask around the common room for news.',
  'go:lantern_market',
  'say:I listen in on the talk by the fry stall.',
];

/** Where a story stands, in a line: "Chapter 2, “Borrowed Seals” · Scene 4 · Lantern Market, dusk". Worded when it is drawn, so that it follows the language of the interface. */
export function whereOf(story: Story): string {
  const scene = currentScene(story);
  return t('Chapter {n}, “{title}” · Scene {scene} · {place}, {time}', {
    n: story.chapter.n, title: story.chapter.title, scene: scene.n, place: story.world.places[scene.placeId]?.name ?? '',
    time: clockLabel(story.clock, lang()).split(' · ')[1]?.toLowerCase() ?? '',
  });
}

function rowOf(story: Story): StoryRow {
  return {
    id: story.id, title: story.title, world: story.world.name, accent: story.world.accent, lastPlayed: story.lastPlayed,
    turns: story.totals.turns, cost: story.totals.cost, where: whereOf(story), data: story,
  };
}

class App {
  ready = false;
  settings: AppSettings = DEFAULT_SETTINGS;
  /** The player's Claude key. */
  apiKey: string | null = null;
  /** The player's Venice and NanoGPT keys, when they gave them. */
  veniceKey: string | null = null;
  nanoKey: string | null = null;
  /** Each service's balance in dollars when its key was last checked, when the service says. */
  balance: Partial<Record<Service, number | null>> = {};
  /** Model ids the key can use, as reported by the API when the key was last checked. */
  available: string[] = [];
  stories: StoryRow[] = [];
  /** The worlds library, newest first, and the worlds still being built. */
  worlds: WorldTemplate[] = [];
  drafts: WorldDraft[] = [];
  /** Writing samples kept on this device (decision 110), newest first. Never in a world or a story file but the one a story uses. */
  samples: LibrarySample[] = [];
  usage: UsageRow[] = [];
  session: Session | null = null;
  /** What the open story had cost when it was opened, to show "this session". */
  costAtOpen = 0;

  /** A development run ("?demo=1"): everything stays in memory and nothing is written to this device. */
  private sandbox = false;
  private version = 0;
  private listeners = new Set<() => void>();
  private unsubSession: (() => void) | null = null;
  /** The connection to each service, made again when its key or its privacy setting changes. */
  private links: Partial<Record<Service, { sig: string; transport: Transport }>> = {};
  private demo: Transport | null = null;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = (): number => this.version;
  bump(): void {
    this.version += 1;
    for (const fn of this.listeners) fn();
  }

  /** The app as something installed: see install.ts. */
  readonly install = install;
  askInstall(): Promise<boolean> { return promptInstall(() => this.bump()); }
  applyUpdate(): void { applyUpdate(); }

  async init(): Promise<void> {
    startInstall(() => this.bump());
    try {
      if (navigator.storage?.persist) void navigator.storage.persist();
      const kept = await getKv<Partial<AppSettings>>('settings', {});
      // On a first run the interface takes the device's language, where that is Portuguese.
      const first: Partial<AppSettings> = kept.language ? {} : { language: /^pt\b/i.test(navigator.language ?? '') ? 'pt' : 'en' };
      this.settings = { ...DEFAULT_SETTINGS, ...first, ...upgradeSettings(kept) };
      await this.useLanguage(this.settings.language);
      this.samples = cleanLibrary(await getKv<unknown>('samples', []));
      // Settings saved by an earlier version: 'dark' becomes Slate, 'light' becomes Paper, an unknown theme falls back to Slate.
      this.settings = { ...this.settings, ...cleanLook(this.settings) };
      for (const service of SERVICES) {
        const slot = KEY_SLOT[service];
        const stored = this.settings.keep === 'device' ? await getKv<string | null>(slot.kv, null) : sessionStorage.getItem(slot.session);
        this.setKeyOf(service, stored || null);
      }
      for (const m of this.settings.providerModels ?? []) registerModel(m);
      void this.refreshModels();
      this.available = await getKv<string[]>('models', []);
      this.stories = (await db.stories.toArray()).sort((a, b) => b.lastPlayed - a.lastPlayed);
      this.worlds = (await db.worlds.toArray()).sort((a, b) => b.built - a.built);
      this.drafts = (await db.drafts.toArray()).sort((a, b) => b.updated - a.updated);
      this.usage = await db.usage.toArray();
    } catch {
      // Storage is unavailable (private window, blocked): the app still runs, without saving.
    }
    // For development and screenshots: "?demo=1" skips the welcome screen, uses the demo narrator and
    // opens a fresh copy of the sample story. It is a sandbox: nothing it does is saved, so the
    // stories, settings and key kept on this device are exactly as they were when the page is closed.
    const dev = new URLSearchParams(location.search);
    if (dev.has('demo')) {
      this.sandbox = true;
      this.settings = { ...this.settings, onboarded: true, demo: true };
      // "&lang=pt" shows the interface in Portuguese ("&lang=en" in English), whatever the device is set to.
      if (dev.get('lang') === 'pt' || dev.get('lang') === 'en') { this.settings.language = dev.get('lang') as Lang; await this.useLanguage(this.settings.language); }
      else if (this.settings.language !== 'en') { this.settings.language = 'en'; await this.useLanguage('en'); }
      if (dev.has('play') || dev.has('world')) this.demo = mockTransport({ streamDelay: 0 });
      this.stories = [];
      this.worlds = [];
      this.drafts = [];
      this.usage = [];
      this.samples = [];
      if (dev.has('world')) await this.devWorld(dev);
      if (!dev.has('world') || dev.has('play')) this.createStory();
      // "&play=6" plays that many scripted turns first, so screens have something to show.
      const turns = Math.min(40, Number(dev.get('play')) || 0);
      const s = this.session;
      // "&script=go:canal_bridge|say:I draw my blade|atk|def" runs those steps after the scripted turns.
      const steps = [...Array.from({ length: turns }, (_, i) => DEV_SCRIPT[i % DEV_SCRIPT.length]!), ...(dev.get('script') ?? '').split('|').filter(Boolean)];
      for (const step of steps) {
        if (!s) break;
        const [cmd = '', arg = ''] = step.includes(':') ? [step.slice(0, step.indexOf(':')), step.slice(step.indexOf(':') + 1)] : [step, ''];
        const foe = s.combat ? Object.values(s.combat.fighters).find((f) => f.side === 'foe' && f.fights && !f.fled && f.hp > 0) : undefined;
        if (cmd === 'ask') await s.ask(arg);
        else if (cmd === 'go') await s.travel(arg);
        else if (cmd === 'say') await s.submit(arg);
        else if (cmd === 'atk' && foe) await s.combatAct({ type: 'attack', target: foe.id });
        else if (cmd === 'def') await s.combatAct({ type: 'defend' });
        else if (cmd === 'flee') await s.combatAct({ type: 'flee' });
        else if (cmd === 'down') await s.chooseDown(arg === 'test' ? 'test' : 'destiny');
        else if (cmd === 'hp') { s.story.protagonist.sheet.hp = Number(arg) || 1; }
        // "days:3" lets three days pass; "luck:1" makes the world's own dice always come up 1 (so that what is in motion moves when it is due).
        else if (cmd === 'days') { s.story.clock = { ...s.story.clock, day: s.story.clock.day + (Number(arg) || 1) }; continue; }
        else if (cmd === 'luck') { s.story.worldDice = { state: 0, faces: [Number(arg) || 1] } as Story['worldDice']; continue; }
        else if (cmd === 'fail') (this.transport() as ReturnType<typeof mockTransport>).options.failNext = new LlmError(arg === 'rate' ? 'rate' : arg === 'offline' ? 'offline' : arg === 'key' ? 'auth' : 'overloaded', 'Simulated for a screenshot.', arg === 'rate' ? 429 : arg === 'key' ? 401 : arg === 'offline' ? null : 529, arg === 'rate' ? 20 : null);
        else if (cmd === 'cap') this.settings = { ...this.settings, dailyCap: Number(arg) || 0 };
        else if (LOOK_COMMANDS.has(cmd)) { this.settings = devLook(this.settings, cmd, arg); continue; }
        if (cmd !== 'keep') s.showAll();
        if (cmd === 'keep' && s.lastTurn) s.shown = 1;
      }
      if (import.meta.env.DEV) (window as unknown as { bq: App }).bq = this;
    }
    this.applyTheme();
    this.ready = true;
    this.bump();
  }

  // ---------- Settings and key ----------

  /**
   * Put the interface in a language. The Portuguese words are a file of their own, fetched the first
   * time they are needed: for a Portuguese interface, and for what the game writes into a Portuguese story.
   */
  async useLanguage(l: Lang): Promise<void> {
    if (!hasWords()) await import('../i18n/pt').catch(() => { /* the interface stays in English */ });
    setLang(l);
    if (typeof document !== 'undefined') document.documentElement.lang = l === 'pt' ? 'pt-BR' : 'en';
    this.bump();
  }

  setSettings(patch: Partial<AppSettings>): void {
    if (patch.language && patch.language !== this.settings.language) void this.useLanguage(patch.language);
    this.settings = { ...this.settings, ...patch };
    if (patch.preset && patch.preset !== 'custom') this.settings.models = PRESETS[patch.preset];
    for (const m of patch.providerModels ?? []) registerModel(m);
    if (!this.sandbox) void setKv('settings', this.settings).catch(() => {});
    this.applyTheme();
    this.bump();
  }

  /** The look that is showing, for the screens that draw from it (the backdrop, the Look settings, the sun and moon button). */
  look: { theme: ThemeDef; light: boolean; gradient: boolean; motion: boolean; deviceLight: boolean; deviceCalm: boolean } =
    { theme: THEMES[0]!, light: false, gradient: false, motion: true, deviceLight: false, deviceCalm: false };
  private lookKey = '';
  private watchingDevice = false;

  /**
   * Writes the look to <html>:
   * - the theme's colours as CSS variables (the colour roles of slate.css, --bg-app for the page, --fx-1 and --fx-2 for the backdrop);
   * - class "theme-light" on a light theme, which switches the colours that stay in slate.css;
   * - data-motion="on" or "off": the one switch every animation and transition is gated by;
   * - data-fx="1" when the page shows through the bars and panes (a gradient theme, or a backdrop that is not still).
   * A theme's own accent wins; otherwise the open story's colour is used. Call it again whenever a story opens or closes.
   */
  applyTheme(): void {
    const root = document.documentElement;
    const st = this.settings;
    const device = (query: string) => !!window.matchMedia?.(query).matches;
    if (!this.watchingDevice && window.matchMedia) {
      // The device going dark or light, or starting or ceasing to ask for less motion, changes the look at once.
      this.watchingDevice = true;
      for (const query of ['(prefers-color-scheme: light)', '(prefers-reduced-motion: reduce)']) {
        window.matchMedia(query).addEventListener?.('change', () => { this.applyTheme(); this.bump(); });
      }
    }
    const deviceLight = device('(prefers-color-scheme: light)');
    const deviceCalm = device('(prefers-reduced-motion: reduce)');
    const accent = this.session?.story.world.accent ?? null;
    const key = JSON.stringify([st.theme, st.themeDark, st.themeLight, st.custom, st.backdrop, st.motion, accent, deviceLight, deviceCalm]);
    if (key === this.lookKey) return;
    this.lookKey = key;
    const theme = activeTheme(st, deviceLight);
    const derived = deriveTheme(theme, accent);
    for (const [name, value] of Object.entries(derived.vars)) root.style.setProperty(name, value);
    root.classList.toggle('theme-light', derived.light);
    const motion = motionOn(st.motion, deviceCalm);
    root.dataset.motion = motion ? 'on' : 'off';
    if (derived.gradient || st.backdrop !== 'still') root.dataset.fx = '1';
    else delete root.dataset.fx;
    this.look = { theme, light: derived.light, gradient: derived.gradient, motion, deviceLight, deviceCalm };
    // Remember the look where it can be read at once on the next start (settings load a moment later),
    // so a light or coloured theme does not open with a flash of the default dark one.
    if (!this.sandbox) {
      try { localStorage.setItem(LOOK_CACHE, JSON.stringify({ vars: derived.vars, light: derived.light, fx: root.dataset.fx === '1' })); } catch { /* storage is unavailable: the look still applies, a little later */ }
    }
  }

  /** The key for a service, when there is one on this device. */
  keyOf(service: Service): string | null {
    return service === 'anthropic' ? this.apiKey : service === 'venice' ? this.veniceKey : this.nanoKey;
  }

  private setKeyOf(service: Service, key: string | null): void {
    if (service === 'anthropic') this.apiKey = key;
    else if (service === 'venice') this.veniceKey = key;
    else this.nanoKey = key;
  }

  /** The services there is a key for on this device. */
  get keyed(): Service[] {
    return SERVICES.filter((s) => !!this.keyOf(s));
  }

  /** Keep a service's key where the player chose, or forget it (null). Every key is kept the same way. */
  private async storeKey(service: Service, key: string | null): Promise<void> {
    if (this.sandbox) return;
    const slot = KEY_SLOT[service];
    sessionStorage.removeItem(slot.session);
    await db.kv.delete(slot.kv).catch(() => {});
    if (!key) return;
    if (this.settings.keep === 'device') await setKv(slot.kv, key).catch(() => {});
    else sessionStorage.setItem(slot.session, key);
  }

  /** Check a Claude key with Anthropic (free: it lists models) and keep it. Throws an LlmError when the key is rejected. */
  async useKey(key: string, keep: AppSettings['keep']): Promise<string[]> {
    refuseOtherServicesKey('anthropic', key);
    const first = this.keyed.length === 0;
    const ids = await checkKey(key.trim());
    this.apiKey = key.trim();
    this.available = ids;
    delete this.links.anthropic;
    // Where keys are kept is one choice for all of them: the others move with this one.
    this.settings = { ...this.settings, keep };
    for (const service of SERVICES) await this.storeKey(service, this.keyOf(service));
    if (!this.sandbox) void setKv('models', ids).catch(() => {});
    this.setSettings({ keep, ...(first ? { demo: false } : {}) });
    return ids;
  }

  /**
   * Check a Venice or NanoGPT key (free: it asks for the balance) and keep it where the other keys are.
   * Returns the balance in dollars when the service says. Throws an LlmError when the key is rejected.
   */
  async useServiceKey(service: Exclude<Service, 'anthropic'>, key: string, keep: AppSettings['keep'] = this.settings.keep): Promise<number | null> {
    refuseOtherServicesKey(service, key);
    const first = this.keyed.length === 0;
    const balance = service === 'venice' ? await checkVeniceKey(key.trim()) : await checkNanoKey(key.trim());
    this.setKeyOf(service, key.trim());
    this.balance = { ...this.balance, [service]: balance };
    delete this.links[service];
    if (keep !== this.settings.keep) {
      this.settings = { ...this.settings, keep };
      for (const s of SERVICES) await this.storeKey(s, this.keyOf(s));
    } else {
      await this.storeKey(service, this.keyOf(service));
    }
    this.setSettings({ keep, ...(first ? { demo: false } : {}) });
    void this.refreshModels();
    return balance;
  }

  /** Keep every key on this device, or for this session only: each is moved where the player chose. */
  async keepKeys(keep: AppSettings['keep']): Promise<void> {
    if (keep === this.settings.keep) return;
    this.settings = { ...this.settings, keep };
    for (const service of SERVICES) await this.storeKey(service, this.keyOf(service));
    this.setSettings({ keep });
  }

  /**
   * Forget a service's key. When a part of the game was played on that service, the demo narrator
   * answers until the player adds the key again or chooses other models: the game never moves a part
   * of the game to another service on its own, since a player may have chosen this one for its privacy.
   */
  async removeServiceKey(service: Service): Promise<void> {
    this.setKeyOf(service, null);
    if (service === 'anthropic') this.available = [];
    delete this.balance[service];
    delete this.links[service];
    await this.storeKey(service, null);
    this.bump();
  }

  /** Forget the Claude key. */
  removeKey(): Promise<void> {
    return this.removeServiceKey('anthropic');
  }

  /** Remember models of another service with their prices, so that requests and usage records can be priced and named. */
  remember(models: ModelInfo[]): ModelInfo[] {
    const fresh = models.filter((m) => serviceOf(m.id) !== 'anthropic');
    const kept = [...fresh, ...(this.settings.providerModels ?? []).filter((m) => !fresh.some((x) => x.id === m.id))].slice(0, 80);
    for (const m of fresh) registerModel(m);
    return kept;
  }

  /** Put a model to one role. A model of another service is remembered with its price. */
  chooseModel(role: keyof RoleModels, model: ModelInfo): void {
    const providerModels = this.remember([model]);
    this.setSettings({ providerModels, preset: 'custom', models: { ...this.settings.models, [role]: model.id } });
  }

  /** Put a whole plan in place: a model for every role, at one service or several. Claude's presets go through setSettings({ preset }). */
  usePlan(models: RoleModels, infos: ModelInfo[]): void {
    const providerModels = this.remember(infos);
    this.setSettings({ providerModels, preset: 'custom', models });
  }

  /**
   * Play the whole game on one service. Claude: its preset (the one chosen last, or Balanced). Venice or
   * NanoGPT: a model for every role from that service's live list (plans.ts), private models only when
   * the player asked for that. Throws an LlmError when the list cannot be read, and an Error when it has
   * no model that can do the work.
   */
  async useService(service: Service, claudePreset?: Preset): Promise<void> {
    if (service === 'anthropic') {
      this.setSettings({ preset: claudePreset ?? (this.settings.preset === 'custom' ? 'balanced' : this.settings.preset) });
      return;
    }
    const list = await modelsOf(service);
    const privateOnly = service === 'venice' ? this.settings.venicePrivate : this.settings.nanoPrivate;
    const plan = suggestPlan(service, list, privateOnly);
    if (!plan) throw new Error(t('{service} lists no model that can play every part of the game right now.', { service: SERVICE_NAME[service] }));
    this.usePlan(plan.models, plan.infos);
  }

  /**
   * What the other services' lists now say of the models in use: price, what each can do and, above
   * all, whether it is still private. A model Venice now passes on to another company is then refused
   * before anything is sent (venice.ts). Quietly does nothing when a list cannot be read.
   */
  async refreshModels(): Promise<void> {
    const ids = new Set<string>(Object.values(roleModels(this.settings.models)));
    const fresh: ModelInfo[] = [];
    for (const service of this.servicesInUse) {
      if (service === 'anthropic') continue;
      try {
        for (const m of await modelsOf(service)) if (ids.has(m.id)) fresh.push(m);
      } catch { /* the list could not be read: what was known stays */ }
    }
    if (!fresh.length) return;
    this.setSettings({ providerModels: this.remember(fresh) });
  }

  /** Ask Venice or NanoGPT again for a key's balance (free). Quietly does nothing when it cannot. */
  async refreshBalance(service: Exclude<Service, 'anthropic'>): Promise<void> {
    const key = this.keyOf(service);
    if (!key || this.sandbox) return;
    try {
      const balance = service === 'venice' ? await checkVeniceKey(key) : await checkNanoKey(key);
      this.balance = { ...this.balance, [service]: balance };
      this.bump();
    } catch { /* the balance stays unknown */ }
  }

  /** The services the chosen models send anything to. */
  get servicesInUse(): Service[] {
    return servicesOf(this.settings.models);
  }

  /** The services in use that have no key on this device: their roles cannot be played. */
  get missingKeys(): Service[] {
    return this.servicesInUse.filter((s) => !this.keyOf(s));
  }

  /** True when turns are answered by the demo narrator: either chosen, or a key that the chosen models need is missing. */
  get usingDemo(): boolean { return this.settings.demo || this.missingKeys.length > 0; }

  transport(): Transport {
    if (this.usingDemo) {
      this.demo ??= mockTransport({ streamDelay: 16 });
      return this.demo;
    }
    const links: Partial<Record<Service, Transport>> = {};
    for (const service of this.servicesInUse) {
      const key = this.keyOf(service);
      if (!key) continue;
      const privateOnly = service === 'nanogpt' ? this.settings.nanoPrivate : service === 'venice' ? this.settings.venicePrivate : false;
      const sig = JSON.stringify([key, privateOnly]);
      if (this.links[service]?.sig !== sig) {
        const transport = service === 'anthropic' ? anthropicTransport(key) : service === 'venice' ? veniceTransport(key, { privateOnly }) : nanoTransport(key, { privateOnly });
        this.links[service] = { sig, transport };
      }
      links[service] = this.links[service]!.transport;
    }
    return byService(links);
  }

  models(): ModelChoice {
    return { ...this.settings.models, effort: this.settings.effort };
  }

  // ---------- Spending ----------

  /** Real dollars charged today. Demo turns are estimates and never count against the limit. */
  spentToday(): number {
    const today = dayKey(Date.now());
    let sum = 0;
    for (const u of this.usage) if (u.day === today && !u.simulated) sum += u.cost;
    return sum;
  }

  private budget: Budget = {
    spentToday: () => this.spentToday(),
    cap: () => this.settings.dailyCap,
    record: (entry: UsageEntry, storyId: string) => {
      const row: UsageRow = { ...entry, storyId, day: dayKey(entry.at) };
      this.usage.push(row);
      if (!this.sandbox) void db.usage.add(row).catch(() => {});
    },
  };

  // ---------- Stories ----------

  private attach(story: Story, claim = true): Session {
    this.unsubSession?.();
    const session = new Session(story, {
      // Looked up on every call, so a change of key, model or mode in Settings applies to the next turn.
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(),
      budget: this.budget,
      save: (s) => this.saveStory(s),
      now: () => Date.now(),
      paging: () => this.settings.paging,
      scenes: this.sceneStore,
      keepBack: (storyId, back) => this.keepBack(storyId, back),
    });
    this.session = session;
    this.costAtOpen = story.totals.cost;
    this.costBeforeBack = null;
    this.unsubSession = session.subscribe(() => this.bump());
    this.applyTheme(); // the story's colour is the accent, unless the theme has its own
    if (claim) void this.claim(session);
    // "Undo going back" outlives a reload: what going back let go of waits in storage until the next turn.
    if (!this.sandbox) {
      void getKv<GoneBack | null>(`${BACK_PREFIX}${story.id}`, null).then((back) => { if (back && this.session === session) session.holdBack(back); }, () => {});
    }
    return session;
  }

  /** Keep what going back let go of (or let it go), in order with the story's own saves. In the sandbox it lives in the session only. */
  private keepBack(storyId: string, back: GoneBack | null): void {
    if (this.sandbox) return;
    const key = `${BACK_PREFIX}${storyId}`;
    this.writing = this.writing.then(async () => { if (back) await setKv(key, back); else await db.kv.delete(key); }).then(() => {}, () => {});
  }

  // One window per story. Two windows playing the same story would each save over the other's turns.
  // A window holds a lock (kept by the browser, released when the window closes) for the story it has
  // open; a second window that opens the same story is told so and cannot play it until the first lets go.

  private releaseStory: (() => void) | null = null;
  private letGo(): void {
    const release = this.releaseStory;
    this.releaseStory = null;
    release?.();
  }

  /** Take the story for this window, or hold the session if another window has it. */
  private async claim(session: Session): Promise<void> {
    this.letGo();
    if (this.sandbox || typeof navigator === 'undefined' || !navigator.locks) return;
    const id = session.story.id;
    const got = await new Promise<boolean>((answer) => {
      void navigator.locks.request(`bitor-quest:story:${id}`, { ifAvailable: true }, (lock) => {
        if (!lock) { answer(false); return undefined; }
        return new Promise<void>((release) => { this.releaseStory = release; answer(true); });
      }).catch(() => answer(true)); // locks are not usable here: carry on without the guard
    });
    if (this.session !== session) {
      // The story was closed, or another one opened, while the browser was answering.
      if (got && this.session?.story.id !== id) this.letGo();
      return;
    }
    if (!got) { session.holdElsewhere(); return; }
    // This window has the story. If another window played it since this one last read storage, what
    // is in memory here is old: read it again, so that nothing played there is saved over.
    try {
      const row = await db.stories.get(id);
      if (row && this.session === session && !session.busy && row.data.lastPlayed > session.story.lastPlayed && row.data.version === SAVE_VERSION) {
        this.stories = [row, ...this.stories.filter((s) => s.id !== id)];
        this.attach(structuredClone(row.data), false); // this window already holds the story: no need to ask again
        this.bump();
      }
    } catch { /* storage could not be read: what is in memory is the best there is */ }
  }

  /** "Try again" on a story that was open in another window: take it if it is free now. */
  async reclaimStory(): Promise<void> {
    const session = this.session;
    if (session?.blocker?.kind !== 'elsewhere') return;
    const id = session.story.id;
    this.closeStory();
    try {
      // Whatever the other window played is in storage: start from that.
      const row = await db.stories.get(id);
      if (row) this.stories = [row, ...this.stories.filter((s) => s.id !== id)];
    } catch { /* fall back to what the list has */ }
    this.openStory(id);
  }

  // Saving. A story is written as its present state (one row, after every turn) and the transcripts of
  // its finished scenes (one row each, once). Both go out together, in one transaction, so storage
  // never holds a story that points at a transcript that was not written.

  /** Set when the last attempt to save did not go through. Shown on every screen until a save succeeds. */
  saveProblem: string | null = null;
  /** Why the last story that was asked for could not be opened or read. */
  openProblem: string | null = null;
  /** A sandbox run keeps scene transcripts here: "<story id>/<scene id>". */
  private memoryScenes = new Map<string, SceneArchive>();
  /** Transcripts handed over by the session since the last save, and scenes to forget. */
  private pendingScenes: SceneRow[] = [];
  private pendingDrops: [string, string][] = [];

  private sceneStore: SceneStore = {
    put: (storyId, scene) => {
      const copy = structuredClone(scene);
      if (this.sandbox) this.memoryScenes.set(`${storyId}/${scene.sceneId}`, copy);
      else this.pendingScenes.push({ storyId, ...copy });
    },
    get: async (storyId, sceneId) => {
      if (this.sandbox) return structuredClone(this.memoryScenes.get(`${storyId}/${sceneId}`) ?? null);
      // Something handed over and not written yet is the newest there is.
      const waiting = [...this.pendingScenes].reverse().find((r) => r.storyId === storyId && r.sceneId === sceneId);
      const row = waiting ?? (await db.scenes.get([storyId, sceneId]));
      if (!row) return null;
      const { storyId: _story, ...scene } = row;
      return structuredClone(scene);
    },
    drop: (storyId, sceneIds) => {
      if (this.sandbox) { for (const id of sceneIds) this.memoryScenes.delete(`${storyId}/${id}`); return; }
      const gone = new Set(sceneIds);
      this.pendingScenes = this.pendingScenes.filter((r) => !(r.storyId === storyId && gone.has(r.sceneId)));
      this.pendingDrops.push(...sceneIds.map((id): [string, string] => [storyId, id]));
    },
  };

  /** Every scene transcript kept for a story. */
  private async scenesOf(storyId: string): Promise<SceneArchive[]> {
    if (this.sandbox) {
      return [...this.memoryScenes.entries()].filter(([k]) => k.startsWith(`${storyId}/`)).map(([, a]) => structuredClone(a));
    }
    await this.writing;
    const rows = await db.scenes.where('storyId').equals(storyId).toArray();
    return rows.map(({ storyId: _story, ...scene }) => scene);
  }

  /** Saves happen one after another, in the order they were asked for. */
  private writing: Promise<void> = Promise.resolve();

  private saveStory(story: Story): void {
    // A copy, taken now: what is written is the story as it stands at this moment, whatever happens next.
    const row = rowOf(structuredClone(story));
    this.stories = [row, ...this.stories.filter((s) => s.id !== row.id)];
    if (this.sandbox) return;
    const scenes = this.pendingScenes;
    const drops = this.pendingDrops;
    this.pendingScenes = [];
    this.pendingDrops = [];
    this.writing = this.writing.then(() => db.transaction('rw', db.stories, db.scenes, async () => {
      if (drops.length) await db.scenes.bulkDelete(drops);
      if (scenes.length) await db.scenes.bulkPut(scenes);
      await db.stories.put(row);
    })).then(
      () => { if (this.saveProblem) { this.saveProblem = null; this.bump(); } },
      (err: unknown) => {
        // Nothing is thrown away: what could not be written is tried again with the next save.
        this.pendingScenes = [...scenes, ...this.pendingScenes];
        this.pendingDrops = [...drops, ...this.pendingDrops];
        const full = err instanceof Error && /quota/i.test(`${err.name} ${err.message}`);
        this.saveProblem = full
          ? t('This device has no room left to save the story. Free some space, or export the story to a file so it is not lost.')
          : t('The story could not be saved on this device. Keep this page open and export the story to a file so it is not lost.');
        this.bump();
      },
    );
  }

  private freeId(base: string): string {
    const taken = new Set(this.stories.map((s) => s.id));
    const stem = base.replace(/-\d+$/, '');
    let id = base;
    for (let i = 2; taken.has(id); i++) id = `${stem}-${i}`;
    return id;
  }

  // ---------- Worlds ----------

  /** The hand-made world that comes with the app. It is shown in the library and holds one ready-made story. */
  readonly sample = { id: lanternCoast.id, world: lanternCoast, story: 'The Glass Road' };

  /** The builders at work, by the id of their draft. A build goes on when its screen is left, for as long as the app is open. */
  private builders = new Map<string, WorldBuilder>();
  /** Drafts that were deleted: a build still finishing its step must not bring one back. */
  private goneDrafts = new Set<string>();

  private newId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
  }

  private saveDraft(draft: WorldDraft): void {
    if (this.goneDrafts.has(draft.id)) return;
    const copy = structuredClone(draft);
    this.drafts = [copy, ...this.drafts.filter((d) => d.id !== copy.id)];
    if (!this.sandbox) void db.drafts.put(copy).catch(() => {});
    this.bump();
  }

  private builderOf(draft: WorldDraft): WorldBuilder {
    const builder = new WorldBuilder(draft, {
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(),
      budget: this.budget,
      save: (d) => this.saveDraft(d),
      now: () => Date.now(),
    });
    builder.subscribe(() => this.bump());
    this.builders.set(draft.id, builder);
    return builder;
  }

  /** Begin a new world from what the player has said so far. Nothing is asked of Claude yet. */
  startDraft(input: BuildInput, id = this.newId('w'), document?: DocState): WorldBuilder {
    const draft = newDraft(id, input, Date.now(), document);
    this.saveDraft(draft);
    return this.builderOf(draft);
  }

  /** The builder for a world in progress, or null when there is no such draft. */
  builderFor(id: string): WorldBuilder | null {
    const running = this.builders.get(id);
    if (running) return running;
    const stored = this.drafts.find((d) => d.id === id);
    return stored ? this.builderOf(structuredClone(stored)) : null;
  }

  /** True while a step of that world is being asked for. */
  isBuilding(id: string): boolean { return !!this.builders.get(id)?.busy; }

  removeDraft(id: string): void {
    this.goneDrafts.add(id);
    this.builders.delete(id);
    this.drafts = this.drafts.filter((d) => d.id !== id);
    if (!this.sandbox) void db.drafts.delete(id).catch(() => {});
    this.bump();
  }

  private putWorld(template: WorldTemplate): void {
    const copy = structuredClone(template);
    this.worlds = [copy, ...this.worlds.filter((w) => w.id !== copy.id)];
    if (!this.sandbox) void db.worlds.put(copy).catch(() => {});
  }

  /** Accept a finished draft: it becomes a world in the library and stops being a draft. Null when it is not ready. */
  acceptWorld(draftId: string): WorldTemplate | null {
    const template = this.builderFor(draftId)?.accept() ?? null;
    if (!template) return null;
    this.putWorld(template);
    this.removeDraft(draftId);
    return template;
  }

  renameWorld(id: string, name: string): void {
    const world = this.worlds.find((w) => w.id === id);
    const clean = name.trim().slice(0, 48);
    if (!world || !clean || clean === world.world.name) return;
    const next = structuredClone(world);
    // The outermost place carries the world's name too.
    for (const p of Object.values(next.world.places)) if (p.parent === null && p.name === next.world.name) p.name = clean;
    next.world.name = clean;
    this.putWorld(next);
    this.bump();
  }

  removeWorld(id: string): void {
    this.worlds = this.worlds.filter((w) => w.id !== id);
    if (!this.sandbox) void db.worlds.delete(id).catch(() => {});
    this.bump();
  }

  /** A world as the text of a file. */
  exportWorld(id: string): string | null {
    const world = this.worlds.find((w) => w.id === id);
    return world ? worldToFile(world, Date.now()) : null;
  }

  /** Read a world file, to be looked at before it is kept (its laws are shown first). The world, or why it could not be read. */
  readWorld(text: string): { template: WorldTemplate } | { problem: string } {
    try {
      return { template: worldFromFile(text) };
    } catch (err) {
      return { problem: err instanceof SaveError ? err.message : t('That file could not be read.') };
    }
  }

  /** Keep a world read from a file in the library, under an id of its own. Returns that id. */
  keepWorld(template: WorldTemplate): string {
    const next = structuredClone(template);
    next.id = this.newId('w');
    next.world.id = next.id;
    this.putWorld(next);
    this.bump();
    return next.id;
  }

  /** Read a world file into the library. Returns the new world's id, or the reason it could not be read. */
  importWorld(text: string): { id: string } | { problem: string } {
    const read = this.readWorld(text);
    return 'template' in read ? { id: this.keepWorld(read.template) } : read;
  }

  // ---------- Power scales (decision 112) ----------

  /** Give a world power scales, or take them away: for the stories begun from now on, as laws are (the sample world has none). */
  setWorldScales(id: string, scales: { highest: Scale; hero: Scale } | null): void {
    const world = this.worlds.find((w) => w.id === id);
    if (!world) return;
    const next = structuredClone(world);
    const clean = cleanScales(scales);
    if (clean) next.world.rules.scales = clean; else delete next.world.rules.scales;
    this.putWorld(next);
    this.bump();
  }

  // ---------- Writing samples (decision 110) ----------

  /** Keep a passage on this device as a writing sample. Returns it, or null when it is too short to carry a voice. */
  addSample(name: string, text: string): LibrarySample | null {
    const sample = cleanSample({ name, text, own: false });
    if (!sample) return null;
    const entry: LibrarySample = { id: this.newId('sample'), name: sample.name, text: sample.text, added: Date.now() };
    this.samples = cleanLibrary([entry, ...this.samples.filter((x) => x.text !== sample.text)]);
    this.saveSamples();
    this.bump();
    return entry;
  }

  /** Change a writing sample kept on this device: its name and words (decision 120). A story that uses it keeps its own copy. Null when too few words are left. */
  updateSample(id: string, name: string, text: string): LibrarySample | null {
    const sample = cleanSample({ name, text, own: false });
    const was = this.samples.find((x) => x.id === id);
    if (!sample || !was) return null;
    const entry: LibrarySample = { ...was, name: sample.name, text: sample.text };
    this.samples = cleanLibrary(this.samples.map((x) => (x.id === id ? entry : x)).filter((x) => x.id === id || x.text !== sample.text));
    this.saveSamples();
    this.bump();
    return entry;
  }

  /** Let a writing sample go from this device. A story that uses it keeps its own copy. */
  removeSample(id: string): void {
    this.samples = this.samples.filter((x) => x.id !== id);
    this.saveSamples();
    this.bump();
  }

  private saveSamples(): void {
    if (!this.sandbox) void setKv('samples', this.samples).catch(() => {});
  }

  // ---------- Laws of a world (decision 109) ----------

  /** A world's laws. The sample world's are kept in the settings, since its template is made by code. */
  lawsOfWorld(id: string): string[] {
    if (id === this.sample.id) return cleanLaws(this.settings.sampleLaws);
    const world = this.worlds.find((w) => w.id === id);
    return world ? lawsOf(world.world) : [];
  }

  /** Change a world's laws, with no rebuilding. They reach the stories begun from now on, never one already begun. */
  setWorldLaws(id: string, laws: string[]): void {
    const clean = cleanLaws(laws);
    if (id === this.sample.id) {
      this.sampleTemplate = null;
      this.setSettings({ sampleLaws: clean });
      this.bump();
      return;
    }
    const world = this.worlds.find((w) => w.id === id);
    if (!world) return;
    const next = structuredClone(world);
    if (clean.length) next.world.laws = clean; else delete next.world.laws;
    this.putWorld(next);
    this.bump();
  }

  /**
   * Change what the narrator is always told of a world (decision 117), with no rebuilding. It reaches the stories begun
   * from now on, never one already begun, which keeps its own. The sample world's is kept in the settings, as its laws
   * are. Emptied, the sample world's is the one it came with. Returns why not, or null.
   */
  setWorldCore(id: string, text: string): string | null {
    const clean = cleanCore(text);
    if (id === this.sample.id) {
      const original = lanternCoastTemplate().world.core;
      if (clean && clean.length < CORE_MIN) return t('Say a little more: the narrator is given this with every turn, and needs a few sentences at least.');
      this.sampleTemplate = null;
      this.setSettings({ sampleCore: !clean || clean === original ? undefined : clean });
      this.bump();
      return null;
    }
    if (clean.length < CORE_MIN) return t('Say a little more: the narrator is given this with every turn, and needs a few sentences at least.');
    const world = this.worlds.find((w) => w.id === id);
    if (!world || world.world.core === clean) return null;
    const next = structuredClone(world);
    next.world.core = clean;
    this.putWorld(next);
    this.bump();
    return null;
  }

  /** What "Find the laws in my description" would cost for a world, about; null when it cannot be offered (only for a world built from a description). */
  lawsFindingPrice(id: string): number | null {
    const world = this.worlds.find((w) => w.id === id);
    return world && canFindLaws(world) ? findLawsEstimate(world.source.text, this.models().scribe) : null;
  }

  /** "Find the laws in my description": one request on the scribe's model. Changes nothing. Throws BudgetReached, or an error to show. */
  async findWorldLaws(id: string): Promise<{ laws: string[]; contradicted: string[] }> {
    const world = this.worlds.find((w) => w.id === id);
    if (!world || !canFindLaws(world)) throw new Error(t('That world is not in the library.'));
    const { laws, contradicted } = await findLaws(world, {
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(), budget: this.budget, now: () => Date.now(),
    });
    this.bump();
    return { laws, contradicted };
  }

  /** A world a story can be started in: one from the library, or the sample world as a newcomer finds it, with any laws given it. */
  template(worldId: string): WorldTemplate | undefined {
    if (worldId === this.sample.id) {
      if (!this.sampleTemplate) {
        const made = lanternCoastTemplate();
        const laws = cleanLaws(this.settings.sampleLaws);
        if (laws.length) made.world.laws = laws;
        const core = cleanCore(this.settings.sampleCore);
        if (core.length >= CORE_MIN) made.world.core = core;
        this.sampleTemplate = made;
      }
      return this.sampleTemplate;
    }
    return this.worlds.find((w) => w.id === worldId);
  }
  private sampleTemplate: WorldTemplate | null = null;

  /** The stories that were started in a world. */
  storiesIn(worldId: string): StoryRow[] {
    return this.stories.filter((s) => s.data.world.id === worldId);
  }

  /** The hero a world was built for, by name, when it is known: the one given when it was built, else the protagonist of the first story begun in it. */
  firstHero(worldId: string): string | null {
    const template = this.template(worldId);
    return template ? firstHeroName(template, this.storiesIn(worldId).map((s) => s.data)) : null;
  }

  /** What a stranger's start in a world costs before it begins, about: its texts that still speak of the first hero, rewritten on the scribe's model. 0 when there are none. */
  strangerCost(worldId: string): number {
    const template = this.template(worldId);
    if (!template) return 0;
    return rewriteEstimate(strangerPlan(template, this.storiesIn(worldId).map((s) => s.data)).texts, this.models().scribe);
  }

  /**
   * The world for a stranger's start (decision 108): a clean copy of the world, with what spoke of its first
   * hero rewritten in one request when there is any. Throws BudgetReached, or an error to show the player.
   */
  async prepareStranger(worldId: string): Promise<World> {
    const template = this.template(worldId);
    if (!template) throw new Error(t('That world is not in the library.'));
    const { world } = await prepareStranger(template, this.storiesIn(worldId).map((s) => s.data), {
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(), budget: this.budget, now: () => Date.now(),
    }, `world:${worldId}`);
    this.bump();
    return world;
  }

  /** A stranger's world without the rewrite, when it cannot be had: the narrator is told the texts may speak of an earlier hero (stranger.ts). */
  plainStranger(worldId: string): World | null {
    const template = this.template(worldId);
    return template ? plainStranger(template, this.storiesIn(worldId).map((s) => s.data)) : null;
  }

  /**
   * What a start of the player's own costs before it begins, about (decision 111): the rewrites a stranger needs, the
   * start itself on the builder's model, and, apart, filling in the place when it begins in one not yet written.
   */
  ownStartCost(worldId: string): { start: number; fill: number } {
    return { start: this.strangerCost(worldId) + estimateOwnStart(this.models()), fill: estimateExpand(this.models()) };
  }

  /** A start of the player's own (ownStart.ts): the world it begins in, and how it opens. Throws BudgetReached, or an error to show. */
  async prepareOwnStart(worldId: string, hero: OwnHero, settings: StorySettings): Promise<{ world: World; opening: OwnOpening }> {
    const template = this.template(worldId);
    if (!template) throw new Error(t('That world is not in the library.'));
    const { world, opening } = await prepareOwnStart(template, this.storiesIn(worldId).map((s) => s.data), hero, settings, {
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(), budget: this.budget, now: () => Date.now(),
    }, `world:${worldId}`);
    this.bump();
    return { world, opening };
  }

  /** The legends of heroes whose stories in a world have ended: a new hero there hears them (decision 94). Kept with those stories, so a reload loses none. */
  legendsIn(worldId: string): string[] {
    return legendsFrom(this.storiesIn(worldId).map((s) => s.data), worldId);
  }

  /** Ask for a character that fits the premise (one small request). Throws when it cannot be asked for. */
  async proposeCharacter(worldId: string, who: { premise: string; name: string; level?: PowerLevel }): Promise<CharacterProposal> {
    const template = this.template(worldId);
    if (!template) throw new Error(t('That world is not in the library.'));
    const { proposal } = await proposeCharacter(template.world, who, {
      transport: { get simulated() { return app.transport().simulated; }, send: (req, o) => app.transport().send(req, o) },
      models: () => this.models(), budget: this.budget, now: () => Date.now(),
    }, `world:${worldId}`);
    this.bump();
    return proposal;
  }

  /**
   * Start a story in a world with a character, and have the narrator open its first scene. Returns
   * the session, or the reason the story could not be started (a story never starts without the
   * protagonist's age: see startSeed).
   */
  startStory(worldId: string, character: Pick<CharacterProposal, 'draft' | 'carrying'> & Pick<Details, 'age' | 'height' | 'build'> & { look?: string; appearance?: string; about?: string; companions?: Record<string, Described>; scale?: Scale; level?: PowerLevel }, opts: { title?: string; settings?: Partial<StorySettings>; legends?: string[]; premise?: string; start?: 'first' | 'stranger' | 'own'; world?: World; own?: OwnOpening } = {}): Session | { problem: string } {
    const template = this.template(worldId);
    if (!template) return { problem: t('That world is not in the library.') };
    try {
      const title = (opts.title ?? (opts.own?.title || (opts.start === 'stranger' || opts.start === 'own' ? template.world.name : template.opening.title))).trim() || template.world.name;
      const stem = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'story';
      const seed = startSeed(template, character, { id: this.freeId(stem), seed: (Date.now() % 2_000_000_000) + 1, title, ...(opts.settings ? { settings: opts.settings } : {}), ...(opts.legends?.length ? { legends: opts.legends } : {}), ...(opts.premise?.trim() ? { premise: opts.premise } : {}), ...(opts.start ? { start: opts.start } : {}), ...(opts.world ? { world: opts.world } : {}), ...(opts.own ? { own: opts.own } : {}) });
      const story = newStory(seed, Date.now());
      this.saveStory(story);
      const session = this.attach(story);
      void session.begin();
      this.bump();
      return session;
    } catch (err) {
      return { problem: err instanceof Error ? err.message : t('The story could not be started.') };
    }
  }

  /**
   * For development and screenshots: "?demo=1&world=…" puts a demo world on the screen without clicking
   * through the builder. "world=ok" a finished world in the library; "world=review" built and waiting to
   * be accepted; "world=3" paused after three steps; "world=0" nothing built yet; "world=fail" a step
   * that failed. "&ask=1" asks the questions first. "&hero=1" (with world=ok) also starts a story in it.
   * The draft, and the world it becomes, have the id "w-demo".
   */
  private async devWorld(dev: URLSearchParams): Promise<void> {
    const want = dev.get('world') ?? 'ok';
    const builder = this.startDraft({
      source: { kind: 'description', text: 'A mining valley where the ore is running out and nobody will say so.\nA company that owns the pits, a lodge that digs them, and a baron who wants soldiers.\nKeep it close to the ground: work, debt, loyalty. Something old under the hill.' },
      premise: 'A clerk of the Miners’ Lodge who notices that the numbers do not add up.',
      name: 'Robin',
      table: { style: 'adventure', powers: dev.get('powers') === 'off' ? 'off' : dev.get('powers') === 'extreme' ? 'extreme' : dev.get('powers') === 'gift' ? 'gift' : 'focus', companions: 2, romance: true, violence: 'moderate', leaveOut: '', language: 'en', narration: 'medium' },
    }, 'w-demo');
    if (dev.has('ask')) await builder.ask();
    const steps = want === 'ok' || want === 'review' ? 7 : want === 'fail' ? 2 : Math.max(0, Math.min(7, Number(want) || 0));
    if (steps > 0) {
      const off = builder.subscribe(() => { if (steps < 7 && builder.busy && Object.keys(builder.draft.steps).length >= steps - 1) builder.pause(); });
      await builder.build();
      off();
    }
    if (want === 'fail') {
      (this.transport() as ReturnType<typeof mockTransport>).options.failNext = new LlmError('overloaded', 'Anthropic’s service is busy or failed.', 529);
      await builder.build();
    }
    if (want !== 'ok') return;
    const world = this.acceptWorld('w-demo');
    if (!world || !dev.has('hero')) return;
    const proposal = await this.proposeCharacter(world.id, { premise: world.premise, name: 'Robin' });
    const session = this.startStory(world.id, proposal);
    if (session instanceof Session) {
      await new Promise((r) => setTimeout(r, 0));
      while (session.busy) await new Promise((r) => setTimeout(r, 10));
      session.showAll();
    }
  }

  /** Start "The Glass Road" in the sample world, picked up on its twelfth day. */
  createStory(): Session {
    const seed = glassRoadSeed();
    const id = this.freeId(seed.id);
    const story = newStory({ ...seed, id, seed: (Date.now() % 2_000_000_000) + 1 }, Date.now());
    if (id !== seed.id) story.title = `${seed.title} (${id.split('-').pop()})`;
    // Laws the player gave the sample world (decision 109).
    const laws = cleanLaws(this.settings.sampleLaws);
    if (laws.length) story.world.laws = laws;
    // What the player wrote for the narrator in the sample world (decision 117).
    const core = cleanCore(this.settings.sampleCore);
    if (core.length >= CORE_MIN) story.world.core = core;
    this.saveStory(story);
    const session = this.attach(story);
    this.bump();
    return session;
  }

  openStory(id: string): Session | null {
    if (this.session?.story.id === id) return this.session;
    const row = this.stories.find((s) => s.id === id);
    if (!row) return null;
    this.openProblem = null;
    let story: Story;
    if (row.data.version === SAVE_VERSION) story = structuredClone(row.data);
    else {
      // A story the storage upgrade could not bring up to date is tried once more here, and refused with the reason.
      try {
        const loaded = upgrade(row.data);
        for (const a of loaded.scenes) this.sceneStore.put(id, a);
        story = loaded.story;
        this.saveStory(story);
      } catch (err) {
        this.openProblem = err instanceof Error ? err.message : t('This story cannot be opened.');
        this.bump();
        return null;
      }
    }
    const session = this.attach(story);
    this.bump();
    return session;
  }

  closeStory(): void {
    this.unsubSession?.();
    this.unsubSession = null;
    this.letGo();
    this.session = null;
    this.applyTheme();
    this.bump();
  }

  async removeStory(id: string): Promise<void> {
    if (this.session?.story.id === id) this.closeStory();
    this.stories = this.stories.filter((s) => s.id !== id);
    for (const key of [...this.memoryScenes.keys()]) if (key.startsWith(`${id}/`)) this.memoryScenes.delete(key);
    this.pendingScenes = this.pendingScenes.filter((r) => r.storyId !== id);
    if (!this.sandbox) {
      await this.writing;
      await db.transaction('rw', db.stories, db.scenes, db.kv, async () => {
        await db.scenes.where('storyId').equals(id).delete();
        await db.stories.delete(id);
        await db.kv.delete(`${BACKUP_PREFIX}${id}`);
        await db.kv.delete(`${BACK_PREFIX}${id}`);
      }).catch(() => {});
    }
    this.bump();
  }

  /** The story as it stands now: the open session's, or the one in the list. */
  private storyNow(id: string): Story | null {
    return this.session?.story.id === id ? this.session.story : this.stories.find((s) => s.id === id)?.data ?? null;
  }

  renameStory(id: string, title: string): void {
    const name = title.trim().slice(0, 80);
    const story = this.storyNow(id);
    if (!story || !name || name === story.title) return;
    story.title = name;
    this.saveStory(story);
    this.bump();
  }

  /** A second copy of a story, to play another way from the same point. Returns its id. */
  async duplicateStory(id: string, title?: string): Promise<string | null> {
    const source = this.storyNow(id);
    if (!source) return null;
    try {
      const scenes = await this.scenesOf(id);
      const copy = structuredClone(source);
      copy.id = this.freeId(id);
      copy.title = (title ?? t('{title} (copy)', { title: source.title })).slice(0, 80);
      copy.created = Date.now();
      for (const a of scenes) this.sceneStore.put(copy.id, a);
      this.saveStory(copy);
      // Keep the list in the order of play: the copy is not "the last one played".
      const row = this.stories.find((s) => s.id === id);
      if (row) this.stories = [row, ...this.stories.filter((s) => s.id !== id)];
      this.bump();
      return copy.id;
    } catch {
      return null;
    }
  }

  /**
   * Take the open story back to just after turn `keep` (see Session.rewindTo). No copy is made: until the next
   * turn, "Undo going back" puts back what was let go of (decision 109). `putBack`: the words of the first turn
   * taken back wait in the box. Returns false when the story could not be taken back (it is then as it was).
   */
  async goBack(keep: number, putBack = false): Promise<boolean> {
    const session = this.session;
    if (!session) return false;
    const costAtOpen = this.costAtOpen;
    if (!(await session.rewindTo(keep, putBack))) return false;
    // What this session spent is counted from where the story stood when it was opened, or from where it was taken back to.
    if (this.costBeforeBack === null) this.costBeforeBack = costAtOpen;
    this.costAtOpen = Math.min(this.costAtOpen, session.story.totals.cost);
    this.bump();
    return true;
  }
  /** The session's starting cost before the story was taken back, put back by "Undo going back". */
  private costBeforeBack: number | null = null;

  /** "Undo going back" (Session.undoGoingBack). */
  undoGoingBack(): boolean {
    const session = this.session;
    if (!session || !session.undoGoingBack()) return false;
    if (this.costBeforeBack !== null) this.costAtOpen = this.costBeforeBack;
    this.costBeforeBack = null;
    this.bump();
    return true;
  }

  /** A story as a book: one HTML file, told from its first scene to its last (see game/book.ts). Null when it could not be put together. */
  async bookOf(id: string): Promise<string | null> {
    const story = this.storyNow(id);
    if (!story) return null;
    try {
      return storyBook(story, await this.scenesOf(id));
    } catch {
      return null;
    }
  }

  /**
   * Put a picture the player attached into words: one small request on the cheapest model, once. The
   * picture is sent and then forgotten: it is never kept on the device or anywhere else, only the words
   * that come back are. Throws BudgetReached at the daily limit, and the transport's error otherwise.
   */
  /** A picture of a companion put into words, once, on the cheapest model: how old they look in it (null when the answer gave no age), whether they look under 18 (by that age, or else by the answer's words), how they look at a glance, and in full. The picture is not kept. */
  async describePicture(picture: { data: string; mediaType: 'image/jpeg' }, who: string, note: string, language: 'en' | 'pt', ledger = 'pictures'): Promise<{ age: number | null; young: boolean; look: string; appearance: string }> {
    if (this.budget.spentToday() >= this.budget.cap()) throw new BudgetReached();
    const models = this.models();
    const hints = { you: '', input: note, place: '', opening: false, outcome: null, checkLabel: null, cast: [], exits: [], abilities: [], attemptable: [], teachable: [], threads: [], fight: null, fightOver: null, moment: null, aside: false, clarified: false, movedTo: null, held: null, turn: 0, picture: { who, note } };
    const res = await this.transport().send(pictureRequest(picture, who, note, language, models, hints));
    this.budget.record({ at: Date.now(), role: 'scribe', model: res.model, ...res.usage, cost: res.cost ?? costOf(res.model, res.usage), simulated: res.simulated }, ledger);
    this.bump();
    const words = pictureWords(res.text, LOOK_MAX, APPEARANCE_MAX);
    if (res.refusal || !words.appearance) throw new Error(t('Nothing came back for that picture.'));
    return words;
  }

  /** A story as the text of a file, complete in itself. The API key is not part of a story and is never written to an export. */
  async exportStory(id: string): Promise<string | null> {
    const story = this.storyNow(id);
    if (!story) return null;
    try {
      return toFile(story, await this.scenesOf(id), Date.now());
    } catch {
      return null;
    }
  }

  /** How much room everything this app keeps on the device takes, and how much the browser allows, in bytes. Null where the browser will not say. */
  async storageUse(): Promise<{ used: number; allowed: number; kept: boolean } | null> {
    try {
      if (!navigator.storage?.estimate) return null;
      const e = await navigator.storage.estimate();
      const kept = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      return typeof e.usage === 'number' && typeof e.quota === 'number' ? { used: e.usage, allowed: e.quota, kept } : null;
    } catch {
      return null;
    }
  }

  /** How much a story takes up, in bytes: what an export of it would weigh. */
  async storyBytes(id: string): Promise<number | null> {
    const text = await this.exportStory(id);
    return text === null ? null : new Blob([text]).size;
  }

  /** Read a story file into the list. Returns the new story's id, or the reason it could not be read. */
  async importStory(text: string): Promise<{ id: string } | { problem: string }> {
    try {
      const { story, scenes } = fromFile(text);
      story.id = this.freeId(story.id);
      for (const a of scenes) this.sceneStore.put(story.id, a);
      this.saveStory(story);
      this.bump();
      return { id: story.id };
    } catch (err) {
      return { problem: err instanceof SaveError ? err.message : t('That file could not be read.') };
    }
  }

  async eraseEverything(): Promise<void> {
    this.closeStory();
    if (!this.sandbox) {
      await db.delete().catch(() => {});
      try { localStorage.removeItem(LOOK_CACHE); } catch { /* storage is unavailable */ }
    }
    // Every service's key kept for this session goes too (the ones kept on the device went with the database).
    for (const service of SERVICES) sessionStorage.removeItem(KEY_SLOT[service].session);
    location.reload();
  }
}

export const app = new App();

/** Re-renders the calling component whenever the app or the open session changes. */
export function useApp(): App {
  useSyncExternalStore(app.subscribe, app.snapshot);
  return app;
}
