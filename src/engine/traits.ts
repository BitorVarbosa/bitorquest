// Advantages, drawbacks and skills: what each one is, what it costs, and what it does in play.
//
// A trait is written on the sheet as a name ("Quick Reflexes"), or as a kind with its particulars
// after a colon ("Patron: Couriers' Guild"). A few are applied by the rules with a number, every
// time (see `has` in types.ts for where). Most are facts about the character with no number
// attached: the narrator is told them (they are on the YOU line of the scene packet) and lets them
// matter when the story touches them.
//
// The catalogue is Penta's own: the kinds are the common furniture of role-playing games, and every
// word here was written for this project. It is meant to grow.
import { traitKey, type PowersMode, type Sheet, type SkillName } from './types';

export type TraitKind = 'advantage' | 'disadvantage';

export interface TraitDef {
  /** The kind, as written before any colon: "Patron". */
  name: string;
  kind: TraitKind;
  /** Character points: what an advantage costs, or what a drawback gives back. */
  points: 1 | 2 | 3 | 4;
  /** Set when the trait needs particulars after a colon; says what to ask for: "which organisation". */
  detail?: string;
  /** One line: what it is. */
  summary: string;
  /** What it means in play, in two or three sentences. */
  text: string;
  /** rules: the engine applies it with a number. story: the narrator is told, and plays it. */
  how: 'rules' | 'story';
  /** For a rules trait, its effect in a few words: "+1 to initiative". */
  effect: string | null;
  /** The key of a trait that cannot be held together with this one. */
  against?: string;
  /**
   * Set when the trait exists only in some worlds: 'extreme', where powers are schools; 'magic', where there are paths or
   * schools of power (a power of one's own, in a world of gifts, is the one power a character has by nature).
   */
  only?: 'extreme' | 'magic';
  /** A rules trait that works in a fight (decision 126): listed with those, in the catalogue. */
  fight?: true;
  /** A rules trait the narrator is told about all the same: it changes how the character is seen, or what the story must do. */
  tell?: true;
}

type Points = TraitDef['points'];
const adv = (name: string, points: Points, summary: string, text: string, more: Partial<TraitDef> = {}): TraitDef =>
  ({ name, kind: 'advantage', points, summary, text, how: 'story', effect: null, ...more });
const draw = (name: string, points: Points, summary: string, text: string, more: Partial<TraitDef> = {}): TraitDef =>
  ({ name, kind: 'disadvantage', points, summary, text, how: 'story', effect: null, ...more });

export const TRAIT_LIST: TraitDef[] = [
  // ----- Advantages the rules apply -----
  adv('Quick Reflexes', 1, 'You react before most people do.',
    'When a fight starts, everyone rolls Skill plus a die to set the order of action. You add 1 to yours, so you act before your opponents more often.',
    { how: 'rules', effect: '+1 to initiative' }),
  adv('Tough', 1, 'You can take more punishment than your frame suggests.',
    'Your hit points are 3 higher than your Resistance alone would give.',
    { how: 'rules', effect: '+3 hit points', against: 'frail' }),
  adv('Deep Reserves', 1, 'You have more to draw on than most.',
    'Your energy is 3 higher than your Resistance alone would give, which is three more uses of a small ability before you must rest.',
    { how: 'rules', effect: '+3 energy' }),
  adv('Keen Senses', 1, 'Little escapes your eyes and ears.',
    'Tests of searching, noticing and listening (the Investigation skill) are rolled one point easier, whether or not you have the skill.',
    { how: 'rules', effect: '+1 to noticing' }),
  adv('Iron Will', 1, 'Fear, pain and pressure get less of a grip on you.',
    'Tests of Resistance (holding out, keeping your nerve, shrugging off poison or exhaustion) are rolled one point easier.',
    { how: 'rules', effect: '+1 to Resistance tests' }),
  adv('Fast Healer', 1, 'You are back on your feet sooner than you should be.',
    'An hour of rest gives you back 2 hit points and 2 energy where others get 1. A full night restores everything, as for anyone.',
    { how: 'rules', effect: 'Rest counts double' }),
  adv('Genius', 1, 'You understand things quickly.',
    'Tests made with a skill you have are rolled one point easier.',
    { how: 'rules', effect: '+1 to tests with your skills' }),
  adv('Acceleration', 1, 'You are faster than you look.',
    'Getting away from a fight is one point easier, and the narrator knows that few can keep up with you.',
    { how: 'rules', effect: '+1 to getting away', tell: true }),
  adv('Harmless Appearance', 1, 'Nobody expects much of you.',
    'People who have never seen you fight underestimate you: in a fight against them your first blow comes before anyone moves, a blow like any other. Once they have fought you, they know better.',
    { how: 'rules', effect: 'A free first blow against strangers', against: 'monstrous', tell: true }),
  adv('Immortal', 2, 'Death does not keep you.',
    'When you die you come back, once the danger has passed, with 1 hit point and 1 energy, however the story finds a way. You can still be captured, or put where you cannot get out.',
    { how: 'rules', effect: 'Death is only a defeat', tell: true }),

  // ----- Advantages that work in a fight (decision 126): moves of your own, for energy -----
  adv('Multiple Attack', 1, 'You strike several times in one turn.',
    'In a fight you can make up to your Skill in blows with Strength in one turn (two at least), each rolled on its own, for 1 energy a blow.',
    { how: 'rules', effect: 'Several blows a turn, 1 energy each', fight: true }),
  adv('Multiple Shot', 2, 'You shoot several times in one turn.',
    'In a fight you can make up to your Skill in shots with Firepower in one turn (two at least), each rolled on its own, for 1 energy a shot.',
    { how: 'rules', effect: 'Several shots a turn, 1 energy each', fight: true }),
  adv('Hidden Power', 1, 'There is more in you than shows.',
    'In a fight you can spend a turn and 1 energy gathering yourself: until your next turn only your Armor defends you, and if nothing hurts you by then, Strength, Skill, Armor or Firepower (your choice) rises by 2 for the rest of the fight. Up to +10 in a fight, all of it lost if you go down.',
    { how: 'rules', effect: '+2 to a characteristic, a turn at a time', fight: true }),
  adv('Paralysis', 1, 'You can hold someone still.',
    'In a fight, spend 2 energy or more and attack: if the blow would land, it does no harm, but the target tests Resistance or is held for as many turns as the energy you spent, defenceless. Any harm frees them. If they resist, or you miss, the energy is gone.',
    { how: 'rules', effect: 'Hold someone for 2 turns or more', fight: true }),
  adv('Charged Shot', 1, 'You can put everything into one shot.',
    'In a fight you can spend a turn and 2 energy charging: until your next turn only your Armor defends you, and if nothing hurts you by then, your next attack is a shot with your Firepower doubled.',
    { how: 'rules', effect: 'A turn charging, then Firepower doubled', fight: true }),
  adv('Last Reserves', 1, 'Near the end, you find your feet again.',
    'Near death (no more hit points than your Resistance, and never more than 5), you can spend a turn and 2 energy gathering yourself: until your next turn only your Armor defends you, and if nothing hurts you by then, all your hit points come back.',
    { how: 'rules', effect: 'Near death: every hit point back', fight: true }),
  adv('Regeneration', 3, 'Your wounds close as you watch.',
    'In a fight you get 1 hit point back at the start of each of your turns. Out of one, an hour of rest gives you back every hit point.',
    { how: 'rules', effect: '+1 hit point each turn', fight: true }),
  adv('Magic Resistance', 1, 'Powers find it hard to take hold of you.',
    'When someone’s power would take your next action, seal your powers or hold back your attacks, you test Resistance at +2, and if it passes the power does nothing to you.',
    { how: 'rules', effect: 'Resist powers in a fight, at +2', fight: true }),

  // ----- The schools: powers in the Extreme mode, and only there -----
  adv('White School', 2, 'Light, sight, illusion and cleansing are yours to command.',
    'You can use every ability of the Light path. Each use costs energy by its reach (1, 3, 6 or 10), and none may cost more than five times your Skill. You can also shape effects of your own within the school, on a Skill test.',
    { how: 'rules', effect: 'Every Light ability', only: 'extreme' }),
  adv('Black School', 2, 'Shadow, silence, fear and decay are yours to command.',
    'You can use every ability of the Dark path. Each use costs energy by its reach (1, 3, 6 or 10), and none may cost more than five times your Skill. You can also shape effects of your own within the school, on a Skill test.',
    { how: 'rules', effect: 'Every Dark ability', only: 'extreme' }),
  adv('Elemental School', 2, 'Fire, water, air and earth are yours to command.',
    'You can use every ability of the Fire, Water, Air and Earth paths. Each use costs energy by its reach (1, 3, 6 or 10), and none may cost more than five times your Skill. You can also shape effects of your own within the school, on a Skill test.',
    { how: 'rules', effect: 'Every Fire, Water, Air and Earth ability', only: 'extreme' }),
  adv('Arcane', 4, 'Every school of power is yours.',
    'You can use every ability of the White, Black and Elemental schools, as if you held all three, by the same rules of cost.',
    { how: 'rules', effect: 'Every ability of the three schools', only: 'extreme' }),

  // ----- Advantages the narrator plays -----
  adv('Patron', 1, 'An organisation stands behind you.',
    'It gives you work, a roof and now and then help, and it expects loyalty and results in return. Its name opens some doors and closes others.',
    { detail: 'Which organisation' }),
  adv('Ally', 1, 'Someone capable is on your side.',
    'Not a companion on the road, but a person of some weight who will help when you ask, within reason and at some cost to themselves. Ask too often and it wears thin.',
    { detail: 'Who' }),
  adv('Contacts', 1, 'You know people who hear things.',
    'In one walk of life (the docks, the court, the trade roads) there are people who will tell you what is being said, for a favour or a coin.',
    { detail: 'Among whom' }),
  adv('Wealth', 2, 'Money is not what stops you.',
    'You live comfortably. Ordinary costs (a room, a meal, a horse, a bribe of the usual size) are not obstacles; only the extraordinary needs thinking about.',
    { against: 'poor' }),
  adv('Good Name', 1, 'People have heard well of you.',
    'Where your name is known, strangers start out inclined to trust you. It is worth protecting, and it can be spent.',
    { detail: 'For what, and where', against: 'bad name' }),
  adv('Rank', 2, 'You hold a title or an office.',
    'Some people must listen to you, and some doors open because of what you are. It comes with duties and with people who want it for themselves.',
    { detail: 'What rank' }),
  adv('Mentor', 1, 'Someone wiser is teaching you.',
    'They give advice worth having and can teach you what they know, abilities included, when you can reach them. They have their own reasons.',
    { detail: 'Who' }),
  adv('Safe Haven', 1, 'There is one place where you are safe.',
    'A house, a ship, a cellar: somewhere you can rest, hide and leave things, and where the people will not give you up lightly.',
    { detail: 'Where' }),
  adv('Heirloom', 1, 'You carry something with a history.',
    'An object of note: well made, recognisable, perhaps more than it seems. It can be lost, stolen or claimed by someone else.',
    { detail: 'What it is' }),
  adv('Animal Companion', 1, 'An animal goes where you go.',
    'Trained, loyal and clever for its kind. It can scout, carry, warn and comfort. It does not fight your battles for you, and it can be hurt.',
    { detail: 'What animal' }),
  adv('Local Knowledge', 1, 'You know one place by heart.',
    'Its back ways, its customs, who matters and who owes whom. In that place you are rarely lost and seldom surprised.',
    { detail: 'Of where' }),
  adv('Striking Presence', 1, 'People notice you and remember you well.',
    'First impressions tend to go your way, and a room turns when you want it to. It makes going unnoticed harder.'),
  adv('Sharp Memory', 1, 'You forget very little.',
    'Faces, routes, the exact words someone used. When you reach back for something you saw or heard, the narrator gives it to you straight.'),
  adv('Gift for Tongues', 1, 'Languages come easily to you.',
    'You get by in a new tongue within days and pass for fluent within weeks, and you can usually make out the gist of a script you were never taught.'),
  adv('Special Senses', 1, 'Your senses reach beyond the ordinary.',
    'Hearing like a hound’s, sight in the dark, a nose for a trail, eyes that find what hides by magic: you say which, and the narrator lets them work.',
    { detail: 'Which senses' }),
  adv('Paladin', 1, 'You are a sworn champion of a faith.',
    'Its people trust you and its enemies know you on sight. You live by its code: never cruel, never false, never deaf to someone in need.',
    { detail: 'Of what faith' }),
  adv('Priest', 1, 'You serve a higher power.',
    'Its temples shelter you and its faithful listen to you. Its will is yours to carry out, and its enemies are yours too.',
    { detail: 'Of what faith' }),

  // ----- Powers the narrator plays: only where the world has paths or schools of power -----
  adv('Telepathy', 1, 'You can hear thoughts.',
    'With a moment’s effort you hear what someone you can see is thinking, or speak to them without words. A strong mind may feel you there.',
    { only: 'magic' }),
  adv('Flight', 2, 'You can fly.',
    'You take to the air at will: over walls, across chasms, out of reach. Flying fast or high for long wears you out.',
    { only: 'magic' }),
  adv('Teleport', 2, 'You can step from one place to another.',
    'You vanish and appear somewhere you can see, a short way off, with what you carry. Somewhere you cannot see is a gamble.',
    { only: 'magic' }),
  adv('Invisibility', 2, 'You can vanish from sight.',
    'You stay unseen for as long as you keep your mind on it. Sounds, smells and footprints still give you away.',
    { only: 'magic' }),
  adv('Spirit Medium', 1, 'Spirits are as real to you as people.',
    'You see ghosts and what walks unseen, you can speak with them, and you can touch them and be touched by them, for good and ill.',
    { only: 'magic' }),
  adv('Familiar', 1, 'A small creature is bound to you.',
    'It shares something of your mind, and lends you something of its nature: a cat’s eyes, a raven’s wings. It goes where you go, and losing it hurts.',
    { detail: 'What creature', only: 'magic' }),
  adv('Alternate Form', 1, 'You can take another shape.',
    'A beast, a monster, another face: changing takes a moment. Your numbers stay yours; what the shape can and cannot do is the story’s.',
    { detail: 'What shape', only: 'magic' }),
  adv('Stretchy Limbs', 1, 'Your limbs reach farther than they should.',
    'Your arms and legs stretch well beyond a body’s length: to grab, to climb, to strike from across a room as if you stood beside them.',
    { only: 'magic' }),

  // ----- Drawbacks the rules apply -----
  draw('Frail', 1, 'You break more easily than most.',
    'Your hit points are 3 lower than your Resistance alone would give (never less than 1).',
    { how: 'rules', effect: '−3 hit points', against: 'tough' }),
  draw('Blind', 2, 'You cannot see.',
    'You find your way by your other senses. In a fight your attacks are 1 lower up close and 3 lower at range, and noticing things is a point harder.',
    { how: 'rules', effect: 'Attacks −1, or −3 at range', tell: true }),
  draw('Deaf', 1, 'You cannot hear.',
    'You read lips and faces, and noticing things is a point harder.',
    { how: 'rules', effect: '−1 to noticing', tell: true }),

  // ----- Drawbacks that work in a fight (decision 126) -----
  draw('Fury', 1, 'Pain makes you lose your head.',
    'When you are hurt in a fight you test Resistance, and if it fails you fly into a fury: until the fight ends you can only attack, with no defending, no powers or moves, no getting away and no yielding.',
    { how: 'rules', effect: 'Hurt, you may fly into a fury', fight: true, tell: true }),
  draw('Weak Point', 1, 'There is a flaw in how you fight.',
    'Whoever watches you fight for a round finds it: from the second round on, opponents attack you at +1. If your name is known, for good or ill, they know it from the start.',
    { how: 'rules', effect: 'Opponents +1 from the second round', fight: true }),
  draw('Limited Ammo', 1, 'Your shots run out.',
    'You have three times your Firepower in shots for each fight; after that you fight with Strength. Only for someone with Firepower.',
    { how: 'rules', effect: '3 × Firepower shots a fight', fight: true }),
  draw('Vengeful Power', 1, 'Your power bites back.',
    'Every ability, power or move you pay energy for costs you 1 hit point as well.',
    { how: 'rules', effect: '−1 hit point a use', fight: true }),
  draw('Tormented', 2, 'Something comes for you when you fight.',
    'At the start of every fight a die is rolled: on 4 to 6 it comes, and for that fight your Strength, Skill, Armor and Firepower are 1 lower and everything you pay energy for costs double.',
    { how: 'rules', effect: 'Half your fights: −1 to all, double energy', detail: 'What torments you', fight: true, tell: true }),

  // ----- Drawbacks the narrator plays -----
  draw('Code', 1, 'A rule you live by.',
    'People who know you count on it. You can always break it, and when you do it costs you: in trust, in standing, or in how you see yourself.',
    { detail: 'What rule' }),
  draw('Dependent', 1, 'Someone relies on you.',
    'They need your care or your money, and people who want to get at you can reach them. Their safety is a reason to hurry home, and a lever in the wrong hands.',
    { detail: 'Who' }),
  draw('Hunted', 2, 'Someone is looking for you.',
    'They turn up when it is least convenient, and others may be paid to say where you are. Staying long in one place, or being noticed, has a price.',
    { detail: 'By whom' }),
  draw('Curious', 1, 'You find it hard to leave a question alone.',
    'The story will put closed doors and half-heard things in your way. What you do about them stays your choice; the temptation is the drawback.'),
  draw('Debt', 1, 'You owe more than you can easily pay.',
    'The one you owe has a claim on your time or your purse and will press it, politely at first.',
    { detail: 'To whom' }),
  draw('Bad Name', 1, 'People have heard ill of you.',
    'Where your name is known, strangers start out wary, and some will not deal with you at all. Whether you earned it is another matter.',
    { detail: 'For what', against: 'good name' }),
  draw('Rival', 1, 'Someone wants what you want.',
    'About as able as you are, and after the same prize. Not an enemy to the death, but they will not pass up a chance to get ahead of you.',
    { detail: 'Who' }),
  draw('Secret', 1, 'There is something you cannot let be known.',
    'If it came out it would cost you dearly. Someone, somewhere, knows or could find out.',
    { detail: 'What it is' }),
  draw('Vow', 1, 'You have sworn to do something.',
    'It shapes where you can go and what you can agree to, and others may hold you to it. Giving it up should be a moment in the story, not a shrug.',
    { detail: 'To do what' }),
  draw('Fear', 1, 'One thing unmans you.',
    'Faced with it you hesitate, and others can see it. You may master it in the moment, but it is never easy and never free.',
    { detail: 'Of what' }),
  draw('Soft-hearted', 1, 'You find it hard to walk past suffering.',
    'A plea, a child, a wounded enemy: the story will put them in your way when you can least afford the time.'),
  draw('Hot-headed', 1, 'Your temper is quicker than your judgement.',
    'An insult or a threat pulls at you. Keeping your voice level when provoked is a choice you have to make each time.'),
  draw('Honest to a Fault', 1, 'Lying sits badly with you.',
    'You can do it, but people who know you can tell, and a bold lie to someone who trusts you costs you something.',
    { against: 'compulsive liar' }),
  draw('Outsider', 1, 'You are plainly not from here.',
    'Your speech, your looks or your ways mark you. Some doors stay shut, prices are higher, and blame finds you first.',
    { detail: 'From where' }),
  draw('Poor', 1, 'Your means are thin.',
    'A room, a meal, a fare: ordinary costs are real obstacles, and you start with little. Money is a reason to take work you would rather refuse.',
    { against: 'wealth' }),
  draw('Wanted', 2, 'The law is after you.',
    'In some places your face or your name means arrest. Officials are a danger, and anyone who recognises you has something to sell.',
    { detail: 'By which law, and where' }),
  draw('Marked', 1, 'You are easy to describe.',
    'A scar, a height, a voice, a way of dressing you will not give up. People remember having seen you, and disguise is hard.',
    { detail: 'How' }),
  draw('Bound by Duty', 1, 'Your time is not all your own.',
    'Someone can call on you and expects to be obeyed: a lord, an order, a family. Refusing has consequences.',
    { detail: 'To whom' }),
  draw('Haunted', 1, 'Something in your past will not stay there.',
    'It returns in bad nights and at bad moments, and now and then in the flesh: a person, a place, a thing you did.',
    { detail: 'By what' }),
  draw('Monstrous', 1, 'Your looks frighten people.',
    'Strangers stare, back away or reach for a weapon, and nobody mistakes you for someone else. What clothes can hide does not count.',
    { against: 'harmless appearance' }),
  draw('Mute', 1, 'You cannot speak.',
    'You make yourself understood by signs, by writing, or through those who know you. Persuading strangers is hard.'),
  draw('Uneducated', 1, 'You never learned your letters.',
    'You cannot read or write, and fine talk loses you. Those close to you understand you well enough.'),
  draw('Devotion', 1, 'One purpose comes before everything.',
    'Whatever does not serve it feels like a waste of you, and you are never at your best doing it. It is bigger than one story.',
    { detail: 'To what' }),
  draw('Dependency', 2, 'You need something rare to go on.',
    'Each day without it you weaken, and long enough without it would kill you. Getting it is never easy, or never clean.',
    { detail: 'Of what' }),
  draw('Curse', 1, 'Something was done to you.',
    'It comes back at the worst times (under a full moon, at a touch of cold water, at the sound of your true name) and the narrator lets it bite.',
    { detail: 'What curse' }),
  draw('Compulsion', 1, 'There is something you must do.',
    'Every hour or so, whatever is going on; holding out gets harder the longer you try.',
    { detail: 'What' }),
  draw('Never Backs Down', 1, 'You do not refuse a challenge.',
    'A dare, a duel, a boast: you take them up. Running away or giving up sits worse with you than losing.'),
  draw('Paranoid', 1, 'You trust no one.',
    'Help offered is a trap until it is proven otherwise, and you never rest easy among strangers.'),
  draw('Compulsive Liar', 1, 'Lies come easier than the truth.',
    'You lie when there is no need to, and keeping to the truth takes an effort of will. People who know you weigh every word.',
    { against: 'honest to a fault' }),
  draw('Kleptomaniac', 1, 'Things stick to your fingers.',
    'Small, bright and unwatched: taking it is hard to resist, even when you know you will be caught.'),
  draw('Special Environment', 1, 'You need a certain place to stay well.',
    'Water, darkness, the high cold: days away from it and you weaken, until you get back to it.',
    { detail: 'Which' }),
  draw('Battery', 1, 'You run down.',
    'A few hours of hard effort and you are spent; only complete rest brings you back.'),
  draw('Special Model', 1, 'Your body is not shaped like a person’s.',
    'Ordinary clothes, tools, seats and doors were not made for you: what you use must be made to your measure.'),
  draw('Embarrassing Power', 1, 'Your powers come out wrong.',
    'Something ridiculous or awkward goes with every use (a smell, a song, a flash of pink) and people notice it and remember.',
    { detail: 'How', only: 'magic' }),
];

/** Whether a trait exists in a world of these powers: everywhere, or only where it belongs. */
export function traitAllowed(def: Pick<TraitDef, 'only'>, powers: PowersMode): boolean {
  return !def.only || (def.only === 'magic' ? powers === 'focus' || powers === 'extreme' : def.only === powers);
}

const BY_KEY = new Map(TRAIT_LIST.map((t) => [t.name.toLowerCase(), t]));

/** The catalogue entry for a trait as written on a sheet, or undefined when there is none. */
export function traitDef(written: string): TraitDef | undefined {
  const head = traitKey(written);
  const exact = BY_KEY.get(head);
  if (exact) return exact;
  // "Curious to a fault" is the trait Curious with a flourish: the kind matches on whole words.
  for (const [key, def] of BY_KEY) if (head.startsWith(`${key} `)) return def;
  return undefined;
}

/** The catalogue for a world: every trait of a kind, less the ones that belong to another kind of powers. */
export function traitsFor(kind: TraitKind, powers: PowersMode): TraitDef[] {
  return TRAIT_LIST.filter((t) => t.kind === kind && traitAllowed(t, powers));
}

/** The particulars written after the colon, or '' when there are none. */
export function traitDetail(written: string): string {
  const at = written.indexOf(':');
  return at < 0 ? '' : written.slice(at + 1).trim();
}

export interface TraitInfo {
  /** As written on the sheet. */
  written: string;
  summary: string;
  text: string;
  how: 'rules' | 'story';
  effect: string | null;
  /** A rules trait the narrator is told about all the same. */
  tell?: boolean;
  /** Character points: its cost, or what it gives back. A trait with no entry counts as 1. */
  points: number;
  /** False when there is no entry for this trait and only the general case can be described. */
  known: boolean;
}

const UNKNOWN: Record<TraitKind, Pick<TraitInfo, 'summary' | 'text' | 'how' | 'effect'>> = {
  advantage: {
    summary: 'Something that works in your favour.',
    text: 'The game has no fixed rule for this one. The narrator is told about it and lets it help when the story touches it.',
    how: 'story', effect: null,
  },
  disadvantage: {
    summary: 'Something that works against you.',
    text: 'The game has no fixed rule for this one. The narrator is told about it and lets it complicate things when the story touches it.',
    how: 'story', effect: null,
  },
};

/** What a trait on the sheet is and does. Never fails: a trait without an entry gets the general description. */
export function traitInfo(written: string, kind: TraitKind): TraitInfo {
  const name = written.trim();
  const def = traitDef(name);
  if (def && def.kind === kind) return { written: name, summary: def.summary, text: def.text, how: def.how, effect: def.effect, ...(def.tell ? { tell: true } : {}), points: def.points, known: true };
  return { written: name, ...UNKNOWN[kind], points: 1, known: false };
}

/** The traits the narrator must be told about: the ones the rules do not already apply by themselves, and those it must know all the same. */
export function storyTraits(sheet: Pick<Sheet, 'advantages' | 'disadvantages'>): { advantages: string[]; drawbacks: string[] } {
  return {
    advantages: sheet.advantages.filter((t) => { const i = traitInfo(t, 'advantage'); return i.how === 'story' || !!i.tell; }),
    drawbacks: sheet.disadvantages.filter((t) => { const i = traitInfo(t, 'disadvantage'); return i.how === 'story' || !!i.tell; }),
  };
}

/** What each skill covers, in one line. */
export const SKILL_INFO: Record<SkillName, string> = {
  Animals: 'Handling, riding, calming and reading animals.',
  Arts: 'Performing, making and judging music, images, stories and craftwork.',
  Athletics: 'Running, climbing, jumping, swimming and keeping your balance.',
  Crime: 'Moving unseen, locks, sleight of hand and the ways of the underworld.',
  Investigation: 'Searching, noticing, questioning and piecing clues together.',
  Languages: 'Speaking, reading and deciphering tongues and scripts.',
  Machines: 'Building, repairing, driving and disabling devices and vehicles.',
  Manipulation: 'Persuading, bluffing, bargaining, charming and intimidating.',
  Medicine: 'Treating wounds and illness; knowing bodies, cures and poisons.',
  Science: 'Knowledge of the natural world, numbers and scholarly lore.',
  Survival: 'Finding the way, food and shelter in the wild; tracking and reading the weather.',
};
