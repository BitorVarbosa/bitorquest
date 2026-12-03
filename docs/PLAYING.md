# Playing Bitor Quest

Bitor Quest is a role-playing game for one player. You play the protagonist; an AI model narrates the
world and speaks for everyone in it (Claude, or a model at Venice or NanoGPT: you choose); a small set
of tabletop rules, called Penta, decides what succeeds. Em português: [JOGAR.md](JOGAR.md).

## What you need

- A browser on a PC or a phone.
- An API key of your own from one of the three services that can play the game: Claude, Venice or
  NanoGPT (see below). You add credit at the service and pay it for what you play. Set a spending
  limit on the key there as well as the daily limit in the app.
- Or nothing at all, to look around: **Try it without a key** uses a demo narrator that answers with
  canned text, sends nothing and costs nothing.

Your keys and your stories stay on your device. The app sends what you play only to the services you
chose, each with its own key, and nowhere else.

## Who plays the game

Three services can play it, each with a key of your own. Give the app one, two or all three, in
Settings, "Services and keys".

- **Claude**, by Anthropic: the richest storytelling, and long stories stay cheap because what was
  already read is cached. Key: the Claude Console at platform.claude.com (separate from a claude.ai
  subscription). Add credit, create a key just for this app and set a monthly limit on it.
- **Venice**: private. Its own models keep nothing of what you send, and many of them are uncensored.
  Key: venice.ai/settings/api. Add credit and create a key just for this app; if Venice offers a
  privacy setting for the key, choose **Private models only**, so that the key itself refuses any
  model that is not private. In the app, **Venice's own models only** (on from the start) keeps the
  other Venice models out of the game.
- **NanoGPT**: hundreds of models from many companies, uncensored ones among them. Most pass what you
  send on to the company that runs them. Key: the API page of your account at nano-gpt.com, after
  adding balance. In the app, **Private providers only** sends the story only to providers that
  promise to keep nothing of it (some models then do not answer). NanoGPT can also blank out names
  and other personal details before a model sees them; the game asks it not to, so that the story
  arrives whole.

In Settings, "Models", **Who plays the game** puts every role on one service: Claude with one of its
presets, or Venice or NanoGPT with a model for each role chosen from that service's current list. Or
mix them: the narrator, the referee, the scribe, the world builder and the model that reads pictures
each take a model of their own, from any service you have a key for, and each request goes only to
the service of its model. To keep a story wholly private, put every role on Venice's own models.

Mixing has one catch. When another service writes the story but Claude still judges your actions or
keeps the records, Claude reads every scene, so Anthropic's usage policy applies to all of it.

Some open models keep the game's format less well than Claude: they write dialogue the way a novel
does ("Too risky," she says), name speakers loosely, or slip the game's notes into the story. The
game reads such replies the way it reads Claude's, puts every line it can attribute in its speaker's
bubble, and reminds the model of the format at each turn. Now and then an open model also writes a
word in another language or alphabet (Chinese or Russian in an English story): the game asks the
model for the right word and puts it in place before the turn is kept.

Services add and retire models. When one you chose is being retired, or is no longer offered,
Settings says so on the role that uses it, and a turn sent to a model that is gone says which one.

## What it costs

With Claude's recommended models a turn costs well under a cent: a few hundred turns to the dollar. At
Venice and NanoGPT it depends on the models you choose; the list shows each one's price. Every turn
shows what it cost, the Usage screen adds it up by day and by story, and play pauses when a day's
spending reaches the limit you set. Building a world of your own costs a few cents, once.

## Starting

1. **The sample story.** "The Glass Road" puts you in the boots of Aren, a courier on the Lantern
   Coast, on the twelfth day of a journey, with a sealed letter people are willing to kill for. It is
   the quickest way to see how the game plays.
2. **A character of your own on the Lantern Coast.** The same coast, on your first day there, as a
   stranger. Nobody knows you yet.
3. **A world of your own.** Describe it in your own words (a few lines are enough, and it can be as long as you like), name a setting the world builder already knows, or give
   the app a document of yours (a text, Markdown or PDF file: your campaign notes, a setting book).
   Say who you want to play and how the table should run (how deadly, with which powers, with
   romance or without), and, if you like, the world's **power**: what a new hero starts as (Novice,
   Seasoned, Champion or Legend: 5, 7, 10 or 12 points), how strong most people here are (they do not
   fight, hold their own, or are trained fighters), and its power scales. Each one left to "From my
   description" is the builder's to choose; each one you set, it keeps to. Fighters the story brings in
   by chance (a thug, an arena fighter, a beast) are no stronger than most people there at first, and
   grow as your hero earns experience; anyone who could match you is someone of the world, known by
   name. In points: someone who does not fight is about 2, a weak fighter about 4, an able one about 7,
   a dangerous one about 11. Far above everyone, like One Punch Man? Points stop at a Legend (12): give
   the world power scales and make your hero Superhuman. An empty page? Begin from one of the worlds offered, or roll one. The world builder asks a few questions, builds the world in seven steps with
   the price shown before anything is spent, and you read it through before accepting it. You can
   also write the world's **laws**, what is always true there ("There is no magic", "The dead stay
   dead"): the narrator is given them word for word with every turn of every story there. Laws in your
   description are found as the world is built and shown when you read it through, and for a world built
   before, its card in Worlds can find them for under a cent. **What the narrator is always told of
   this world**, the builder's short description sent with every turn, is shown beside the laws (it
   may hold spoilers) and is yours to change: when you read the world through, on its card in Worlds
   for the stories begun afterwards, and in a story's Settings for that story alone. Then you
   make a character for it: the builder proposes a sheet (with your age, height and build, and a few
   lines on who you are, which the narrator reads in every scene), the rules check it, and you can
   change any part. Choose **how strong you start** first, on the same screen: the world's level is
   only the usual one, and the proposal is made for the points you chose. Under your numbers, the sheet
   says how you would fare one against one with a weak, an able and a dangerous fighter of this world.
   Among the advantages, **Make a special attack** gives you an attack of your own, up to three: its
   name and what it looks like are yours and change nothing in the rules, which see only what it adds
   (+2 Strength or Firepower for one blow, for energy) and what you add to it, each with its price:
   wide, slow, paralysing, piercing, dangerous, near death, powerful or precise. A slash of fire and a
   thunder touch with the same choices are the same attack.
   A story cannot begin without your character's age: if you
   start from an empty sheet, type it in. If someone starts the story at your side,
   **Who travels with you** lets you say how they look, their age, height, build and temperament, and
   who they are, in your own words or from a picture (a screenshot will do: it is put into words once
   and not kept). You can do the same later on their profile, with the pencil. The story then opens
   with a few lines on who you are, where you are and why, before anything happens. In a world you have
   played before, you choose how a new story begins: as the world was built, with its first hero's
   opening, companions and ties; as a stranger arriving where the world began, with nobody knowing you
   and nothing begun; or **your own start**, where and how your words about your character say. For your
   own start the world builder writes the opening for you: where you begin, whom in the world you already
   know, up to three people tied to you (a sister, an old teacher) and a few situations near you, with
   the price shown before anything is spent. A world is written to be shared: someone's tie to its first
   hero ("your younger sister") is kept apart, and dropped for a stranger or a start of your own; anything
   else in the world that still speaks of the first hero is rewritten first, usually for under a cent.

## Playing a turn

Type what your character does or says, in your own words. Then:

- The **referee** reads it and decides whether a rule applies. Most things simply happen. When the
  outcome is uncertain and failing would be interesting, a die is rolled. **You throw it**: the die
  waits for you to press it (or the Roll button, or Space), and nothing more is told until it has
  landed. In a fight each blow is a throw of its own, and "All" throws what is left of the round at
  once. If you would rather not, Settings, "Narration", "Throw the dice yourself" lets the app throw.
- The **narrator** tells what happens.
- When a scene ends, the **scribe** writes it up, so that the story remembers.

"To" beside the text box directs your words at one person in the scene, or at a group. Whoever just
spoke to you comes first there, and in the people panel, where everyone here has **Talk**. Someone the
narrator brings into the scene by having them speak is there for as long as you stay: a person you
know goes back to where they were when you leave, and a passer-by the story made up (a porter, "the
woman at the stall") is gone when the scene ends. Choosing "The narrator" there asks a question
outside the story, as you would ask a game master: what a passage meant, what you could do, how a
rule works. Nothing happens in the story when you do.

Suggestions under the text box are only suggestions. You can always type something else.

**When a passage misses.** Under the newest turn, **Another take** tells it again: the same dice and
the same results, in new words, for the price of one more reply. Add a note if you like ("shorter",
"Mira would not laugh here"). Every telling is kept, and the arrows go back to an earlier one for
free.

**Keeping things straight.** Press a line of the story to **keep it as true**, or to say **that it is
wrong** and what is true instead. It is kept on the card of the person or place it is about (or the
story's), and the narrator keeps to it from then on. You find what you kept on profiles, in the codex
and in the journal, where you can let it go. When a line is wrong, you also choose how the story goes
on: **Tell it again with this** (the newest turn, told again with your correction: the same dice and
results), **Correct and start a new scene here** (an older turn: the scene is written up with your
correction and a new one begins at the same place, without the wrong passage), **Go back to before
this**, or **Keep going**. What you write can also be **a law of this world**: it rules something out
for everyone, never names anyone, you included, and never decides a roll. A story's laws are its own:
Settings lists them, and you can change them there.

**Letting time pass.** Just say it in the story: "we camp here until Tobin comes back", "I wait out
the storm". A rest of a few hours simply happens. For anything longer the game asks first whether to
let the days pass (that question costs nothing). The narrator then tells the stretch, and ends it
early if something the story has set up arrives sooner: a week of waiting with a dragon due in two
days ends after two days. You cannot wait out a fight, or something under way.

## How it is told

How the narrator writes is yours to shape: under **Advise the narrator** on the character screen, as
a story begins (closed until you open it: a story plays well without it); on the world creation
screen, as the defaults of every story begun in that world; and in a story's Settings ("Storytelling",
"Tone and content") at any time.

- **Writing style**: Plain, Clear or Literary. Or **writing samples** instead: up to three passages
  whose voice you like, a page of a book or a passage of one of your stories (press it, then **More**,
  **Use as writing sample**). The narrator takes their voice, their words, rhythm and humour, and
  nothing else: none of their people, places or events. Your story stays in the second person and the
  present tense, and still says plainly what happened. The samples of a story share one sample's room,
  2,400 characters, so three cost a turn what one does. You keep, change and let go of them in
  **Settings, Writing samples**, or as you choose them; they are kept on this device only (samples made
  on another device or at another address are not there), thirty at most, and never in a world you
  share; a story's file carries its own. Samples make every turn longer by about their length: read
  from the cache on Claude, so they cost little there, but paid in full on Venice and NanoGPT. The
  screen says how many tokens.
- **Your wishes**, a few lines each: **how it is told** ("say it plainly, the everyday word for
  things") and **what you want from the story** ("a mystery with a twist, and time to wander"). The
  chips under them only fill the boxes. Wishes shape the words and what the world brings forward. They
  never change what the dice decide or a rule of the game, and nothing in them brings anyone under 18
  into romance. What you want from the story is also read as a world is built, as a place is filled
  in, and for a start of your own.
- **Romance**, **violence** (mild, moderate or graphic) and **what to leave out**: anything the story
  should never include, in your own words.

A change in a story shapes what is written from then on, not what already exists. It sends the
narrator its instructions again once, at full price, on the next turn, and cannot be made while a turn
is under way. With Claude as the narrator, Anthropic's usage policies apply whatever these say.

## The rules in one page

- **Five attributes**: Strength, Skill, Resistance, Armor, Firepower. A test rolls one six-sided die
  against the attribute that fits, one easier with the right skill, harder for a hard task. A 6
  always fails. A test is asked for only when something real is at stake: walking up to someone,
  talking, asking or looking around never needs one, in any style. The Story style tests only at
  dramatic moments; the Brutal style tests every real risk.
- **Destiny points**, a few each chapter (none in the Brutal style). At 0 hit points one gets you back
  up. Before you throw a test's die, **Critical** spends one instead: the test succeeds at its best,
  and the turn is told again, which is one more request to the narrator. In a fight, the gem beside
  **Attack** makes your next attack a 6, for nothing more.
- **Hit points and energy.** Energy pays for abilities. Rest brings both back.
- **Fights** are played round by round: attack, defend, use an ability or an item, get away, or
  yield. Opponents are described by how hurt they look, never by a number. At 0 hit points you
  choose: spend a point of destiny to get back up, or take what the table style decides. Nobody
  hurts you by force outside a fight: someone who cannot fight never does, and anyone else who
  attacks you starts one, which the rules decide. The narrator knows how you measure up against
  weak, able and dangerous fighters.
  - **Any blow is a fight.** A kick, a shove, a grab, a shot, a power that hurts or hinders someone,
    a sparring match or an ambush: the fight starts, with the order of action rolled, and what you
    typed is your first move in it. If the story shows someone squaring up to you, the fight starts
    with your next action, whatever it is.
  - **What you fight for** is on the fight panel: *Down, not dead* (the default) or *To the death*.
    Those you bring down are knocked out or give up, alive, and stay where they fell, out of the
    fight; or they die. You can switch at any time, or say it ("I want her alive").
  - **Yield** ends the fight, lost, on the spot: never a death test, in any style. Whoever beat you
    takes what they came for.
  - **A bout** (an arena match, sparring, a duel to first blood) is fought until one side yields:
    nobody dies in it, and if you go down you lose the bout, nothing worse. Fighting to kill breaks it.
  - **From hiding**, your first blow lands before anyone moves, if you get close unseen; it is a
    blow like any other, and they defend as usual. Seen coming, the fight starts as any other.
  - **Told turn by turn.** Your action and everyone else's are one request to the narrator, told in
    short parts: each card's paragraph appears once its dice have landed, never ahead of them.
  - **What lasts.** A guard or a dazzle you spend a turn on lasts until the fight ends (two of a kind
    do not add up: the stronger holds). A stagger costs its target their next action, and until then
    only their Armor defends them. **Defend** still lasts until your next turn.
  - **Moves** of your own, under **Moves** beside Attack: your special attacks, and what your
    advantages give you: several blows or shots in one turn (Multiple Attack, Multiple Shot, 1 energy
    each), holding someone still (Paralysis, 2 energy or more: a turn for each), and a turn spent
    gathering yourself, open to any blow, that pays off at your next turn if nothing hurts you first:
    +2 to a characteristic for the fight (Hidden Power), a shot with Firepower doubled (Charged Shot),
    or every hit point back near death (Last Reserves). Others work by themselves: Regeneration,
    Magic Resistance, Harmless Appearance (a free first blow against people who never fought you),
    Immortal (death is only a defeat). Drawbacks bite too: Fury (hurt, you may lose your head and only
    attack), Weak Point, Limited Ammo, Vengeful Power, Tormented, Blind.
- **Hazards.** A test against something that can hurt you by itself, a fall, fire, a trap or poison,
  costs hit points when it goes wrong: a die, or three for something serious, less your Armor when you
  were dodging or forcing your way, half in the Story style. A hazard never takes your last hit point.
  When nothing you could roll would save it, the game asks before you try.
- **Table style**, chosen for each story: Story (nobody dies by the dice), Adventure (danger is real,
  softened once a chapter), Brutal (what the dice say stands; going back is still there, if you choose to use it).
- **Powers**, set by the world: none; Focus (six paths, abilities learned one at a time, from people
  who teach them or by daring to try); Extreme (whole schools of power, broad and costly); or Gift
  (one power of your own, described in your words). A world of paths or schools names them in its
  own terms, renames every ability to fit, and has a few abilities no other world has: they are marked
  "Of this world" on the character screens.
- **A power of your own**, in a Gift world. Say what it is when you describe your character ("I ate
  a fruit that made my body rubber") and the builder proposes it: a name, what it covers, its limit,
  a rank, and a few moves. What it does all the time is simply true in the story. A **move** is yours
  to use at will, for energy. Anything else your power could do, you try: type what you do, and it
  costs a little more energy and a Skill test, and reaches no further than the rank. When it works
  you can keep it as a new move on the Character screen, under a name of your choosing. Some of the
  people you meet have a power of their own, and use it in a fight.
- **More powers, in a Gift world.** You can hold up to four. Several ways to gain one:
  - A **discipline** of the world (a trained art many share) is taught by someone who practises it,
    once they trust you, and is then learned for 10 experience. One that cannot be taught may awaken
    after you have been brought down in a fight.
  - An **item of power** is found in the story, for nothing. One you eat gives you its power for good
    (one each). One you carry lends you its power while you hold it.
  - If your own power copies or steals, you can take on someone's power until the scene ends.

  Beware people whose power seals yours for a turn. And beware a thief: if one beats you, they take
  your power until you beat them in turn, or they die.
- **A ward.** A power of your own can be one ("my body turns to smoke", "no blade can cut me"). From
  rank 2, ordinary blows and weapons do nothing to you, except from people who practise its way
  through, one of the world's disciplines, chosen with the power; with none chosen, they do you half
  harm. Powers always get through, and while your power is sealed, so does everything else.
- **Power scales**, in a world of gods, kaiju, mecha or a superhuman among ordinary people: Small,
  Ordinary, Superhuman, Titan and Godlike, each ten times the one before. Against someone a scale
  below you, your blows do ten times the harm and theirs do you a tenth, and a higher scale always
  gets something through. A fight against someone of a higher scale is fought like any other, and
  it can go very badly: when you cannot win it, you are told so and you act first, free to fight, get
  away or yield before their first blow lands. A contest of strength or endurance that is not a
  blow (holding a door, arm-wrestling) against someone of another scale needs no die: the higher scale wins, and your
  table style softens a loss as it softens any test no roll could pass. You
  choose your hero's scale on the character screen, free, up to what the world allows, and the
  Character screen shows it. A world built for it has scales from the start; any world can be given
  them on its card in Worlds, for the stories begun after.
- **Money** belongs to the world: each world names its own (a world can have several, or none). Say
  in the story what you buy, sell, give or change; the price is set by the rules from what such a
  thing usually costs. Friends ask less, and haggling (a test) can bring it down. What you find or are
  given is added to your purse and your bag.
- **Efforts that add up.** A chase, a search, a heist or a debate takes several tests: enough
  successes win it, too many failures lose it. A track above the text box shows how far it has got.
- **Experience** comes at the end of each scene. Ten points raise an attribute, a path, a special attack or the rank
  of your power; one point, and a test, learns an ability you have been shown; one point keeps a new
  use of your power as a move.

## People

Everyone you meet has a **bond** with you, from 0 to 100, in five stages: Acquaintance, Friendly,
Trusted, Close, Devoted.

- A bond grows from acts that matter to that person, more when they touch something the person
  values. Courtesies add a little and are capped each day.
- Each new stage brings a **moment** with that person: give them quiet time in the story and it comes.
- Someone you are **Trusted** by will travel with you if you ask and your party has room. A companion
  stays behind when you tell them to, and comes back when asked.
- Someone you are **Close** to may ask for your help with something of their own. It becomes a thread
  in your journal.
- A betrayal or a broken promise leaves a **grievance**: the bond grows at half speed until you do
  something for them that matters. A companion who holds one, and is no longer Friendly, leaves.
- People remember what you did in front of them, and what they were told. A secret is safe with a
  friend; someone who is no friend of yours tells the people around them. Ask someone to remember
  something ("remember the password: blue lantern") and they keep it in mind; ask them about it later.
- **What you wear.** Change into a suit for the gala, armour or a disguise, and from the next scene
  the narrator knows you are dressed that way, and the same for your companions. The Character screen
  and a profile say what someone is wearing now; **Back in usual clothes** lets it go.

## What people are like

A profile says how old someone is, how tall, and their build, as far as they are known, in one line
("16 years old · 1.62 m · slight"), above how they look. Once you have met them, their personality
begins with their temperament: up to four words or short phrases anyone who knows them would use
("Proud, aloof, quick to laugh."). The world builder writes all of this for the people it makes.

Ages are kept as numbers, not words, and grow with the story: a year of story time makes
everyone a year older, each on a birthday of their own. The dead stay the age they died at. The
narrator is given age, height and build as facts: a line you keep as true, a correction or a note
does not change them. In a story, only the pencil does.

**The pencil.** On the profile of anyone you have met, the pencil puts them in your own words: how
they look at a glance; their age, height and build; how they look in full (from a picture too); who
they are; and their temperament. Write the height in centimetres (162) or in metres (1.62). Words
left empty (how they look, who they are) leave that part as it was. Emptying the height, the build or the temperament takes it
away, but a known age can be changed, not removed. Someone the story never gave an age can be given
one here. On the Character screen, the pencil beside your name does the same for you: how you look,
and your age, height and build. Not your personality, which is yours to play, and not from a
picture. The narrator keeps to the new words from your next action.

**Under 18.** When the game knows someone's age, these rules hold in every world, whatever its
customs, and on every service:

- Nobody under 18 is anyone's love: such a bond is a friendship, and is shown as one.
- If your character is under 18, the story has no romance, and every love in it is a friendship.
  You are told so before the story begins, and the story's settings say why. The same happens if you
  make your character younger than 18 later.
- An age under 18 cannot be raised: it grows older with the story (rewinding the story to before a
  change takes the change back, as it does any other). Any age can be lowered. Giving
  an age under 18 to someone who had none, or lowering one under 18, shows a note under the Age
  field, to check it first. While you make your character, their age is yours to choose.
- A picture is judged by how old its answer says the person looks: the age on its age line, read
  the younger way ("16 or so" is 16, "18, maybe 16" is 16, "not yet 18" is 17), and any number under
  18 on that line, unless it counts things ("16 with braids" is an age; "3 scars" is not). An age of
  18 counts as an adult's only when it is written plainly ("18", "Apparent age: 18", "18-20"): "about
  18", "18 ± 2", "18?" or "18, or so she says" may be someone under 18, and so may an 18 whose words
  call them a teenager. If no age is read, its words count
  too: whether they call the person a child or a teenager, or give an age under 18 in years ("a
  16-year-old"). A child someone holds, or a teenage son, is not the person. A picture that looks
  like someone under 18 is refused for someone who is 18 or over. Until another picture replaces its
  words, or you rewrite most of both how they look at a glance and how they look in full in your own
  words, without calling them a child or a teenager, those words cannot be kept with an age of 18 or
  over, and someone with no age must be given one first. When the age is empty, a picture fills it
  in with the age they look, when its answer gives one and the picture does not look like someone
  under 18 at an adult's age, and you can change it.
- The world builder writes no loves under 18: a love it writes is a friendship instead, unless it
  gives the person's age as 18 or over, plainly (an age it hedges right at 18 or 19, such as "about
  18" or "19, but could be younger", is not known). The narrator is told that nothing romantic or sexual ever
  involves anyone under 18, or anyone who looks or is described as a child or a teenager, whatever
  age is given for them.

Someone the game has no age for, such as everyone in a story kept before the game gave people ages,
is covered only by the narrator's instructions, the world builder's rule and the picture rule,
until you give them an age with the pencil; then these rules apply at once, but words kept before
are not checked again.

## The world goes on

The world you play in has things in motion: a plot, a levy, something waking under the hill. They move
on, stage by stage, whether you look or not, and you hear of them as talk in the towns. What you do
can hold them back or end them. Situations you walk away from end by themselves, the one left alone
longest first, and people where it happened talk of how it ended. People leave, move and die.

Threads and situations are offers, not orders. Turn away from one and the story follows you: nobody
keeps reminding you of it. Only what is pressing presses: danger in front of you, a fight, something
under way, a promise due tonight or tomorrow, something people where you are say is about to happen, or a
story that opens on an emergency.

## How a story ends

When you begin a story you choose: **with an ending** (short, medium or long: about three, six or ten
chapters) or one that **goes on** for as long as you play. A story with an ending builds to a final
chapter; when it is over, an epilogue (written when you ask, once) tells what became of everyone.
Then you can go on as a new season, or begin a new hero in the same world, where the old one is
remembered. Any story can be saved as a **book**: one page to read or print, from the journal or the
list of stories.

## Going back

In every style you can take the story back: to before any passage on the story page (press it, then
**More**, **Go back to before this**), or to the start of an earlier scene (Journal, "Rewind to here").
The story goes on from there as if the later turns had not happened: what was done, what was spent in
the story, what people know. What you did between turns just before that turn (a fact kept, experience
spent) stays. The same dice come back, so going back never buys a new roll, and the words you typed for
the first turn taken back wait in the box. Until your next turn, **Undo going
back** puts everything back as it was. The money already paid for the later turns is not given back.
In the Brutal style it is there too: a cheat you choose not to use is better than a story you did not
enjoy.

## Your data

- Stories and worlds are kept in the browser's storage on this device. **Export** the ones you care
  about (Settings, "Your data"): a browser may clear its storage when the device runs short of space.
- An exported story is one file. Import it on another device to continue there. Your keys are never
  in it.
- A world can be exported and shared too. Starting a story copies the world, so two stories in one
  world do not affect each other.

## Installing it

Bitor Quest is a web page that can be installed like an app: Settings, "About", **Install**; or your
browser's menu ("Install", "Add to Home screen"). On an iPhone or iPad: Safari, Share, "Add to Home
Screen". Installed, it opens in a window of its own and without a network connection. Playing still
needs one.

## Two languages

The interface is in English or Portuguese (Settings, "Look", Language; or the switch on the welcome screen). A story is told in the language
chosen when its world was built, whatever the interface is in.
