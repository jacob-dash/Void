# Void: design

A space grand strategy game about a family, the people it depends on, and how fast it can move things.
It was called Voidline Dynasties until December 2026; saves from then still open.

## The one idea everything hangs on

**Distance costs haulers, and haulers run out. So you hand far places to people. People want things.**

Every system you hold directly needs freighters to bring its output home, and the further it is, the more
freighters it ties up. When you can't reach any further you have two honest choices: build more logistics, or
give the place to a lord, who needs no freighters but has opinions, ambition and ships of their own. Growth
turns into logistics, logistics turns into politics, politics turns into war, and war turns on supply lines.
There is no research anywhere in the game. Nobody is ever "ahead in tech".

## Core loop

| Scale | What you do | Takes |
|---|---|---|
| Moment | Answer a person: a captive, a suitor, a lord with a grievance | seconds |
| Season | Build a module or a wing, move a fleet, raise a wall, settle a quarrel | about a minute |
| War | Pick a goal, stock the front, fight one to four battles, sit at the peace table | 5 to 10 minutes |
| Generation | Raise, marry and place your children, then become one of them | about 20 minutes |

The clock is real time with pause: 120 days to a year. It stops by itself whenever a decision is yours.

## Characters and politics

- Everyone who matters is a person: age, four skills (Command, Stewardship, Charm, Guile), traits, and a face
  inherited from their parents.
- **Opinions are memories, not a number.** "You killed my brother at Kessar, -45" has a cause and a holder. When
  a ruler dies the heir inherits the family's memories at half strength.
- **Every ruler has one motive**, and it is shown to you: vengeance, wealth, glory, safety, legacy or a crown.
  It decides who they attack and what they will accept. Beat a glory-seeker fairly and they like you more.
- **Every request shows its reasoning.** Ask for a marriage, a pact or peace and you see the list of reasons for
  and against before you ask. No hidden dice.
- Events are only ever built from things that are true in the world right now: a real captive, a real lord with a
  real grievance, a real resident whose friend died in your last battle.

## Court is inside, Diplomacy is outside

- **Court** shows only your own realm: four council seats, the lords sworn to you grouped by how close they are to
  leaving, your family, your officers and your prisoners. **Diplomacy** has every other house, neighbours first, with
  your shared border and whether they are thinking of attacking you.
- The four seats do real work. The Marshal makes every fleet stronger, the Steward lets you run more systems, the Envoy
  warms the other houses, the Spymaster slows plots. A seat also calms a lord, so the best person for a job
  and the person you most need to please are often not the same.
- Your people like and hate each other, not only you. Lords who are friends leave together.
- Once a year you can hold court. Somebody brings a real quarrel: a feud, a claim to a seat, missing tax, a match
  between two of your houses, a lord who wants a fleet near their border. A promised fleet is checked later.

## Why keep more than one fleet

One stack that crushes everything is the usual best answer in this kind of game. Fleet size is not capped or taxed here.
Instead a second big fleet does things the first cannot:

1. **Neighbours judge the border they can see.** Strength within three jumps counts in full; strength far away hardly
   counts. The Borders list shows each one as held, thin or open. A fleet that never fights is still doing its job.
2. **Crossfire.** Friendly fleets one jump away join each other's battles and arrive on the flank. Each extra direction
   adds 10% to the whole side, up to 20%. Ships stacked in one system get nothing extra.
3. **Battles wear crews out, the winner's too.** A spent fleet fights up to 35% worse and recovers at base. The fresh
   second fleet is what finishes a war.
4. **A lost battle is not a lost war.** Another fleet within two jumps covers the retreat and saves 40% of what would
   have been lost.
5. **Emergency footing.** With less than half your best strength, at war or at peace, wings cost 40% less and build twice as fast.
6. **Raiders** only go where no fleet is within three jumps, and lords trust a ruler whose fleet they can see.

To keep this from being a chore, a fleet can be put **on guard**: it answers trouble within two jumps if it can win, and
goes back. The other houses split, guard and combine their fleets by the same rules.

Measured with bots, not people: over 60 years a realm that keeps one stack holds about a quarter less of the galaxy than
the same realm with several fleets. If the main fleet dies mid-war, four years later the one-stack realm is at 83% of its
strength and the other is back to 100% (`scripts/lostfleet.ts`, 40 galaxies). No realm was destroyed in either case.

## Fortresses hold ground
Walls used to close one system, and everything around it could still be walked into. Now a fortress works as it does in EU4:

- **Zone.** From stage two (Gate) every world of its side one jump around is under its guns, two jumps from stage five. An enemy
  fleet in there can go on to the fortress or back the way it came. In front of the fortress the only way is back. It cannot go
  past, and it cannot take those worlds, until the fortress is **taken**: a beaten garrison alone opens nothing. The map shades
  the reach of every fortress that stands, and an order that runs into one names it.
- **The lanes are open when the station is.** If the world below holds out after the station is lost, others may pass for as long
  as somebody stays to keep the blockade. The last fleet there cannot go on, only back.
- **Caught inside.** A fleet that a new war finds under the guns gets out towards its home, not deeper in.
- **Militia.** An open world has 100 strength of its own. A fleet weaker than that is stopped and shot to pieces, so slivers do not
  roam the back country.
- **No swarm of little stacks.** Governors' and vassals' ships called to a war ride as one host. A fleet beaten down below 150
  strength is finished: the survivors go home and half their alloy comes back.
- **Take it and everything behind it is open.** An occupied world whose occupier has gone is taken back by its own people.

Measured (`scripts/stacks.ts 2 40`, two galaxies, 40 years), enemy fleets inside a realm at war on an average day: 0.64 before, 0.23
now. Of those under 200 strength: 0.14 before, 0.03 now. The most at once: 6 before, 3 now.

## Holding out, and the war on the ground

Most worlds fall in days once the garrison in orbit is beaten. That stays, because a war where everything is
a siege is no fun. Four things make a world hold out below: being a **capital**, **Shelters** (a building with three levels),
a **Citadel**, or **regiments** stationed there. Anybody can dig in, the AI houses included. Careful,
patient and proud rulers build shelters under their capital and the walls on their borders.

Then the attacker has three ways:

- **Wait.** The food runs out, but only while a fleet holds the orbit. A plain capital lasts about two and a half
  years, one with full shelters about six. The fleet has to be supplied all that time and is missing elsewhere.
- **Land.** The surface is nineteen fields around the seat of government. Landings happen on the outside. Infantry holds
  ground, armour breaks open country, guns fire into the next field. Three regiments fit in a field, attacks from several sides
  count for more, whoever stands still digs in. Take the seat and the world is yours. A general does it for you, or you
  give the orders field by field.
- **Fire from orbit.** Faster, and the people remember it.

Regiments are tied up as long as it lasts, and without a fleet above them they melt away. So a relief fleet does not have to win
the ground war, only the orbit. If the blockade is broken for a month, the world is free and its stores fill again.

Measured with `scripts/ground.ts` (eight capitals each):

| Regiments landed | No shelters | Shelters 1 | Shelters 3 |
|---|---|---|---|
| none, starved out | 2.5 years | 3.6 years | 5.9 years |
| 6 | 1.3 years | 1.7 years | 4.1 years |
| 10 | 0.7 years | 0.9 years | 1.3 years |
| 14 | 0.8 years | 0.9 years | 1.0 years |

A world that holds out also counts at the peace table: its house signs for less, and an attacker with the last walls
surrounded often sees it through.

## Peoples

Every world has a people, and so does every house. Peoples live in patches across the galaxy, which have nothing to do with
borders. The strongest house of a people is its **head**.

- **Your own people** welcome you: about half the anger after a conquest, a third if you are their head. They settle completely.
- **Cousins** (the other people of the same family) are a little uneasy.
- **Strangers** never settle. Part of their unrest stays however long you wait, they rise sooner, and they do not fight for
  you when somebody lays siege, least of all against their own.

So a border drawn along a people is worth more than a rich world on the other side of it, and there are several answers to
a foreign world: change it slowly (about ten years, at a small price), press it (half the time, at three times the price and with
more unrest), leave it alone and live with it, give it a governor of its own people, or make it a vassal.

## Meeting on a lane

A lane takes six days, so most fleets are between systems most of the time. Enemies on the same lane fight where they meet,
and a faster one catches a slower one from behind. There are no walls and no garrison out there. Friends at either end of the
lane help, and those at the far end count as crossfire. The beaten go back the way they came (or on, if the enemy is behind
them) and do not stop at the first world unless a gate of ours stands there.

Two fleets that each go where the other one was can still dance around each other, so a fleet can hunt another: it heads for
the first system on the prey's way that it can reach first, moves a quarter faster, and tires its crews doing it. Other houses
hunt fleets that move about in their own space.

## Worlds, slots and walls

Right click a world to open it. The bar along the bottom is its surface, the way Stellaris does it: districts, building slots, and a queue.
Every world has its own, home included, and a second row for its **station in orbit**. Until December 2026 there was one big station at home with
rooms to place by hand. Everything it did is now a building on a world.

- **Districts** take no slot. Works (fields, mines, gas wells or markets, by what the world yields) go up to four. A **city**, up to three, opens
  one more building slot and pays a little tax.
- **In orbit:** every world has a small station with two slots, and room for two more segments. Port, naval base, shipyard and fortress go there,
  everything else on the ground. Most stations need nothing but a port. A few crossings are worth a fortress station.
- **Building slots:** five at home, elsewhere one and one more for each point of richness (up to four), plus the cities. Click an empty one and choose
  from the list. Each entry says what it would give on this very world. One building takes one slot, stays there and is improved where it stands.
  It can be replaced or demolished, which gives nothing back. So a world is a choice.
- **The queue** holds up to eight things per world. Each is paid for when it starts, so a plan can be laid down without the money. What
  waits for money is served in the order it was asked for, across all worlds, and auto build spends nothing meanwhile. Calling off returns
  what was paid in full, and drops what no longer has a slot.
- **On a governor's world** you can build too, and they remember it. On a vassal's you pay for one thing at a time, without a queue.
- **The buildings:** fortress, naval base (supply and rest), port (haulers and trade), foundry, dome farms and exchange (alloy, food and
  credits on the spot, no haulers), storehouse, shipyard (all wings build faster), barracks (a larger garrison that recovers faster),
  academy (your people learn faster) magistrate (rule one more world yourself, three at most),
  commons (company for your people, a calmer world), clinic (your family lives longer) and watch house (slows plots, calms the world).
- **Natural strongholds.** About one world per region, on the lanes that lead out of it, has ground made for a wall: a black reef, a ring of debris and
  so on. The map marks them with a small mountain. Only there can a fortress reach the last two stages, and it holds a fifth more.
  Everywhere else it ends at stage four.
- **Six stages:** watch post, gate (zone), gun line (covers retreats within two jumps), minefields (8% of every arriving fleet), citadel
  (reaches two jumps), Great Wall (besiegers lose half as much again, every day). Garrison by stage: 200, 600, 1100, 1900, 3000, 4500.
- **A siege is a price.** Nothing falls while its garrison stands. Garrison and besiegers grind each other down every day, the
  losses count in the war score, and you see the forecast before anyone commits. When a wall falls it loses a stage.
- **A wall is not a fleet.** It holds ground, cannot attack, and is judged that way by your neighbours.
- **Plans** (fortress, industry, hub) still build a world by themselves when there is alloy to spare. Governors build too, from their own purse.

Measured with bots (`scripts/walls.ts 24`: year ten, 80% of the fleet gone, a neighbour attacks; 24 galaxies gave only nine such wars, so read it as a
direction): the crossing fell in 33% of the wars without a wall, 11% with a gate, never with stage four or six.

## Auto build

Two switches, off until asked for: worlds and ships. It does what the player could do by hand, at the same prices,
leaves 40 alloy and 30 credits, and waits while the player has ships on order. Plans the player gave a world are followed;
other worlds get walls where a gate would shut land off, a port where four or more lanes meet, works everywhere else. It saves for
one thing at a time: ships first when the fleet is thin or there is a war, otherwise worlds, then ships.

**Every world has a switch of its own,** on its screen and in the list on Worlds. The switch for all worlds is only the default, and pressing it clears the others.

The box "Done for you" on Court has the rest. **Fill the council** and **send governors out** are one press each; the switches keep doing it. **Appoint governors by itself**: when you hold more worlds than you can run, the farthest goes to a content
governor next door or to the best person free. **Find teachers by itself**: once a year, for everyone of the family who is learning nothing.

## Installing houses

- On any world you run: a new family raised from nothing, your own relatives, officers, governors you already have, prisoners
  who will turn, or relatives of other rulers. You see who builds what before you choose.
- You choose what they become. A **vassal** is a realm of its own under your crown. A **governor** runs the world, but it stays yours.
- Giving away a world gives away what it makes: they pay in credits. The dialog warns when it is your main source of something.

## Your crown and its vassals

Your realm has a name you choose (Kingdom, Empire, Nation, anything), and one border goes round all of it on the map. Vassals
keep their own name and colour inside that border.

- **They are really their own.** A vassal builds, orders ships, marries, keeps a court and leads their own fleet. You can ask for
  a plan or pay for a building there, no more.
- **The oath has three terms:** how much tribute (12, 26 or 42%), whether they fight when you are attacked, always or never, and whether they may
  start wars of their own. Every term moves their loyalty, and the card lists each reason.
- **An unhappy vassal** starts looking for a way out, comes to you with a demand, and leaves if refused, as a war if need be. Kept
  happy, they send ships and come to your wars.
- **Ways to get one:** install a house, raise a governor, make a beaten ruler kneel, put a claimant on a throne, or ask a friendly small house.
- **Attack a vassal and you face the liege.** That holds for everybody, so look at who stands behind a small house.

## The tree: vassals of vassals

- **What a vassal wins is theirs.** Your vassal beats a house and makes it kneel: it becomes *their* vassal, inside your crown. You can
  send one against a target (Urge to war), or hand one vassal down to another, which frees one of your oaths.
- **It ends at the second step.** Crown, kingdom, house. The lowest rank cannot hold vassals. If a crown with a tree of its own kneels to you,
  what would hang too deep moves up.
- **When a kingdom loses its grip,** its own vassals stop listening. They come up to you, or go free.
- A kingdom may hold one vassal at first, and up to four as your institutions grow.

## Institutions

A new crown is a heap of personal oaths. Institutions make it a realm people believe in, in four steps you found one after another:
Court of Oaths, Common Law, Great Council, Legitimate Realm.

- They grow a little every month while vassals are content, faster with a charming ruler and an envoy. Unhappy vassals, broken oaths and heavy
  hands set them back, and a step can be lost.
- Each step makes every vassal 7 more loyal, softens the shock of a new ruler by 18%, and lets kingdoms under you hold more. Two of them give you one more oath.

## Governors, vassals, or one realm

Handing worlds to governors used to be the best answer to everything. Now each of the three has its place.

- **Governors have a limit.** A ruler can keep an eye on 5 governed worlds plus half their steward skill, more with a good steward on the council. Past
  that, governed worlds bring in less and governors plot more. It is the step for worlds near home, and it runs by itself.
- **Vassals need nobody's attention.** They do not count against that limit, run and defend their own land, and can grow by themselves.
- **A crown can keep a few oaths.** Two, plus the ruler's charm, an envoy, institutions, and one more for every five worlds of your own. Every oath past
  that makes all vassals 12 less loyal and loses a tenth of all tribute. Vassals of vassals are not counted.
- **Strong vassals are listened to.** Above 35% of your strength they start holding tribute back, so they arm on purpose.
- **Integration.** After two years, with some loyalty and land that touches yours, you can draw a vassal in. It takes about five years and
  credits; a good steward and family ties make it faster. They stay as a governor, their best fleet becomes yours, and the oath is free again.
  The other vassals watch, and trust you less for some years.
- **A realm in one piece is a market.** Every joined-up world of your own past the sixth adds 1.2% to all of them, up to 36%. Vassals do not count.
- **Compacts.** Unhappy vassals find each other, choose a leader, and wait until they are strong enough. Then they ask for a charter (light tribute, help
  only when you are attacked, wars of their own, nobody integrated for eight years, and no new compact in that time). Sign, buy the leader off so that the others never trust them again, or refuse and fight them all.

Measured with bots (`scripts/vassals.ts 4 40`: four galaxies, 40 years, a neighbour is handed over as a vassal every year for the first 28):

| How the crown treats its vassals | Own worlds | Own fleet | Vassals, most and at the end | Fleet with vassals |
|---|---|---|---|---|
| Has next to none | 9.5 | 3786 | 1.0, then 0.5 | 4324 |
| Keeps as many as it can hold | 14.0 | 5633 | 5.5, then 3.3 | 22877 |
| Takes every one it can get | 14.8 | 5390 | 5.8, then 4.8 | 27380 |
| Keeps some and integrates some | 26.8 | 11738 | 6.5, then 4.8 | 34100 |

Integration gets slower for every governed world past what the ruler can oversee. Without that rule the last row ended with 40 worlds of its own and hardly a vassal left.

Among the other houses (`scripts/tree.ts 2 60`, two galaxies, 60 years) 20 realms at the start became 19 and 21, with 11 and 14 of them vassals and 3 and 6 crowns.
Three or four of those vassals stood under another vassal.

## Claimants

Every time a chair changes hands somebody else had a right to it: an older child passed over, a brother, a ruler thrown out, their heir.

- **Finding one.** A realm's page in Diplomacy lists "Who else wants this chair". Their own page shows the claim and what they think of you.
- **Getting one.** Offer shelter for 30 credits. They come if they like you better than the one who sits there, bring their family, and their ruler
  resents it. Some flee by themselves and knock at your door, and a prisoner with a claim counts too.
- **Using one.** Declare war to put them on the throne. Before you do, they tell you what they will swear: **client state** (light tribute, ships only
  when you are attacked, wars of their own) or **full vassal** (fair tribute, ships in every war). Being asked for more makes them less willing.
- **Winning.** The chair costs 12 war score for a strong claim and 18 for a weak one, instead of 36 for just anybody. The old ruler then has a
  claim of their own, and somebody will take them in.
- It works against you too. Court shows who wants your chair, and where they are.

## People: what skills do, and the next generation

- Every person's page says what their skills are worth **in the job they hold and in the ones they could**: percent in battle, worlds run, vassals kept, plots slowed.
- **The next generation** (Court) compares the ruler, the heir and the others as rulers: worlds they would run, worlds governed, vassals kept, how much people
  would like them. Name a different heir there.
- **Teaching.** Everyone of the family from 6 to 30 can learn one skill from one teacher. They learn up to about what the teacher knows, a
  better teacher is faster, and one teacher takes three pupils. An academy makes it half as fast again.

## Pacts

A pact means: attack one, fight both. It used to take a few gifts, so one realm could swear to everybody around it and take the rest one at a time. Now:

- **There has to be a reason:** a common enemy, somebody big who lives next to both, a marriage, a League. Liking alone is not enough.
- **Two at most,** for everybody. Each one you hold makes the next harder to get and the others weaker.
- **They look at what you are.** A little stronger is worth having. Twice as strong is what they are afraid of. Every war of conquest past the first in eight years counts
  against you.
- **It lasts as long as its reasons.** The list is on the ruler's page. Below -5 they look for a way out, and the map tells you.
- **A friend of both sides** comes for the one who was attacked, unless they like the attacker far better. The war dialog says who will do what before you declare.
- **The small stand together.** Houses next to the same giant swear pacts with each other. When it starts its second war in a few years, those who could be next may come
  to the victim's help without any pact.
- **A crown's word binds its vassals.** They never attack a house you have a pact with or guarantee, nor one you marked as off limits, and those leave them alone too.
  Swearing a pact ends a war your vassal has with that house. You can call a vassal off any war it began, which it holds against you for some years.

Measured with a bot that sends gifts, asks every neighbour for a pact each month and attacks the weakest every four years (`scripts/friends.ts 6 24`, six galaxies, 24 years):

| | Before | Now |
|---|---|---|
| Neighbours sworn to it, on average | 2.5 of 2.9 | 1.1 of 3.2 |
| Others who came to a victim's defence, per attack | 0 (8 attacks) | 1.0 (27 attacks) |
| Defenders together, against the victim alone | 1.5 times | 2.1 times |

## Deals between houses

Besides pacts, marriages, gifts and coalitions. Each shows its reasons before you ask.

- **Trade treaty:** the roads between you earn more. Four at most.
- **Guarantee:** whoever attacks them has you to deal with. Stay out when it happens and everybody remembers.
- **Buy a world** from a ruler who has worlds to spare or needs money. Never their home or a fortress.
- **Stir up trouble** among another house's governors and vassals for 50 credits. Your spymaster decides how much and whether they are caught.
- **Urge a vassal to war** against somebody.

## Trade roads, gates and coalitions

- Home and ports trade along the lanes, and both ends earn. The best road is the shortest one that is open. T draws them.
- **Whoever holds a gate on the road decides**: open to all (they like you for it), a toll, or shut. A shut gate sends trade the long way round or stops it, and the houses
  at both ends know whose gate it was.
- **Three houses cut off by the same gates make a coalition**, however small the owner is. It goes home when the gates open.
- **You can call one too**, against anybody who made enough enemies. Each house shows why it would or would not join. When a coalition marches, the
  target's unhappiest vassals may change sides.
- Free traders carry only so much: see The market.

## Big ships and what ships cost

There is no cap on titans. They are priced so that bringing one is a decision.

| Wing | Ships | Strength | Alloy | Credits | Alloy per 100 strength |
|---|---|---|---|---|---|
| Frigate | 80 | 88 | 32 | 19 | 36 |
| Destroyer | 48 | 112 | 40 | 25 | 36 |
| Cruiser | 30 | 148 | 69 | 42 | 47 |
| Battleship | 14 | 196 | 92 | 56 | 47 |
| Dreadnought | 5 | 236 | 136 | 83 | 58 |
| Titan | 1 | 330 | 475 | 290 | 144 |
| Carrier | 6 | 128 | 58 | 35 | 45 |
| Interdictor | 4 | 42 | 15 | 9 | 36 |
| Repair tender | 6 | 160 | 58 | 35 | 36 |

- A titan was 202 alloy. It is 475 now, takes 75 days, needs a vault on the station to save up for, and each one in service makes the next a quarter dearer.
- **It costs to have.** It eats and is paid like nine cruiser wings. In dock at home it costs about a third of that.
- **It is easy prey alone.** When more than 40% of a fleet is dreadnoughts and titans it fights worse when left to its captains, down to 65%. The battle dialog warns you.
- **Losing one hurts:** up to 12 war score, a blow to the mood at home, and everybody hears of it.
- **What it is for:** a well screened fleet with a titan fights 15% better, all of it (a second one adds 5%). By the price list that pays for itself in fleets of about 5,000
  strength and more. In a small fleet the same alloy buys more as cruisers.
- One ship can only be repaired so fast, titans do not inspire each other, and the rim of the battlefield is debris: no shields come back there and hits bite deeper.

Win rate of one-class fleets against the five mixed house styles **for the same alloy** (`scripts/blobs.ts 2000 4 alloy`, 20 battles each, in the real battle, without the flagship bonus):

| Fleet | Left to its captains | Held in a corner | Held near a corner |
|---|---|---|---|
| Cruisers only | 60% | 0% | 0% |
| Battleships only | 50% | 35% | 65% |
| Dreadnoughts only | 20% | 25% | 30% |
| Titans only | 0% | 0% | 0% |
| Titans and tenders | 0% | 0% | 0% |
| Carriers only | 65% | 35% | 35% |

Still open: fleets of only cruisers or only carriers, left to their captains, still win somewhat more than half.

## People at war

Whether a ruler stays behind a wall or walks out is a matter of who they are and how things stand. Traits, skills, what they
want, their purse, recent losses and tired crews give every ruler a nature, shown on their page in Diplomacy.

- **The careful** count the fleets next door, sit behind their best fortress while outnumbered, and come out once the enemy is broken.
- **The daring** accept worse odds. **The reckless**, above all the proud and rich, do not look at what else is nearby. That makes bait work: a weak
  target with a strong fleet one jump behind it.
- Circumstances move people. A long war or a lost fleet makes most people careful (the wrathful get worse), and a full purse makes the proud bolder.

In the test for this, eight of nine rash rulers took the bait, and no wise ruler left the wall.

## Economy and logistics without tech

- Three raw goods, **food, ore and fuel**, plus credits from trade worlds. Your foundries smelt ore into **alloy**,
  which is what everything is built from.
- Freight is physical. A hauler flies out, loads, and flies home along the lanes. You can see it, and an enemy
  fleet sitting on the lane can take it.
- **Fleets eat supply** (food and fuel), and more of it away from home. Supply travels by the same haulers.
  On your own ground it eats straight from your stores, with no hauler and no order. An unsupplied fleet fights at about half strength and then starts losing ships.
- **Naval bases** are the answer to distance: fleets within two jumps draw straight from one, and new wings can gather there.
- **Ports** make haulers fly twice as fast within two jumps, add berths and earn credits for every lane that meets there.
- Haulers are bought automatically when they are needed (Worlds, Ships turns that off). What stays yours to decide is where
  things are, not who carries them.
- Growth is always something you build now: more haulers, docks, works, a base, better quarters. Bigger never
  means "unlocked"; it means "you can feed it".

## The market

One screen, Worlds, Market. The complaint was a big deficit and no way to buy out of it.

- **In bulk:** 1, 5 or as many as 25 lots of 20 at once. Every lot makes the next one 3% dearer, and that wears off in 4 days per lot. So a rescue is
  always possible and never cheap.
- **Standing orders:** keep at least this much, sell what is over that much. Up to 5 units a day at 10% over the base price, which does not climb.
- **Contracts** with another house: a fixed amount every day for five years, six at most, at 80% of the free traders' price when you buy and 180% when
  you sell. War ends them, so a supplier is a reason for peace.
- **What eats the credits:** crews, and every building needs a little upkeep. Money far beyond a treasury's size leaks away.

## Order: unrest, rebels and pirates

These are errands for a fleet that is not at war. `dynasty/order.ts` has all of it.

- **Unrest.** A world taken by force starts at 70, bought at 25, given at 12. It yields less while restless. Garrison, barracks, commons, a watch
  house, a kind governor or a fleet overhead calm it, and its screen lists what counts. **Past two restless worlds, all of them settle more slowly.** That is the
  price of taking everything at once: no timer forbids it, but the garrisons and fleets have to come from somewhere.
- **Rebels.** A world at 40 or more with too small a garrison may rise, at most about once in one to two years. People alone find a handful of swarm ships that any
  patrol beats. **A governor who hates you brings the whole guard**, and that is a small war. After 90 days the world is lost: to its old
  rulers if they still exist, otherwise to nobody.
- **Pirates** settle in empty systems near you, or over a world of yours without a gate, where no fleet of yours is within a jump. They skim trade and grow, up to a limit. One haven at a time in a small realm, three at
  most, and quiet for one to two years after each. Clearing one out pays 40 credits and 30 alloy.
- **One press sends the nearest fleet that can win**, and it flies back to its post afterwards. An idle fleet standing guard prevents both.

## Requests and ranks

- Governors, vassals and towns ask for things: a building, a fleet nearby for 40 days, goods, pirates cleared out. One can wait at once, one more for every seven worlds,
  four at most. Nothing stops the clock. Ignoring one leaves somebody a little disappointed.
- **Ten ranks**, from House to Throne without end, by worlds with vassals at three quarters. Each lets you rule one more world yourself and watch one more governor, so
  growing pays in the thing a large realm is short of.

## Pace

A galaxy could be taken in about an hour. Three things changed: time runs at 0.6, 1.5 or 4 days a second (it was 1, 3 and 8), a new game has 240 systems
instead of 150, and conquest leaves restless worlds. A new war, a siege, the fall of a world or an enemy fleet on its way to you sets the speed back to 1x and says so;
a click on the message goes there.

## What replaces snowballing

1. **Grip.** A ruler can run only a handful of systems personally. Past that, each extra one makes all of them
   worse, so you appoint governors.
2. **Governors are the late game.** A governor's guard ships grow with their holdings. Strong, unhappy governors find each
   other, make a demand, and if refused they leave together as one new realm with real fleets. A big empire's
   next equal opponent is made out of its own characters. AI empires break by exactly the same rules.
3. **The League** (one kind of coalition). When one realm towers over the rest, a named rival gathers the others against it. That is a big
   war you can fight today, or take apart by marrying, paying or befriending its members.
4. **The galaxy grows.** When one realm dominates the known map, a far gate opens on a new sector holding a
   realm of comparable strength. There is always a peer, so there is no "last ten boring provinces".

## What replaces aggressive expansion and truce timers

There is **no cooldown on conquest anywhere**. You may declare war the day after a peace.

- **What stops you is present and solvable**: empty bases, tired crews, an angry lord, a League. Each has
  something you can do about it right now.
- **Peace is priced by the war you won.** The table lets you take several systems at once if you earned them.
- **Peace is held by people, not a timer.** You can take a ward (hostage) or seal it with a marriage. While you
  hold their child they will not attack you.

## What replaces mopping up

- **Small houses kneel.** A house reduced to a scrap next to a giant asks for protection. Accept and it becomes a
  vassal with its family, its grudges and its old name, so it becomes a future character instead of a chore.
- A beaten house can be made to kneel at the peace table for the same reason.
- No war ever requires occupying everything.

## The map is all land

Every point of the galaxy belongs to its nearest system, so realms share borders and there are no holes between the stars.
Vassals are a shade of their crown inside its line, occupied worlds are striped in the occupier's colour, and unclaimed systems
show as grey patches: that is what there is to take. It is only a picture. Nothing in the rules counts area.

## Size

Four sizes: 80, 150, 240 (default) or 400 systems with 12 to 46 houses. A big map stays manageable because lords run most
of a realm, distant houses only matter through your neighbours, and taking an empty system costs an outpost. Zoomed out,
the map shows houses and not systems.

## How the three layers connect

```
 WORLDS   residents -> work -> alloy, haulers, supply, ships
    |          ^  each wing is crewed under a named resident; if it dies, their friends grieve
    v          |
 GALAXY   haulers, depots, fleets, lords, wars
    |          ^  survivors, captives, dead commanders, war score, grudges
    v          |
 BATTLE   real-time fleet command, using the ships, supply and commander you actually sent
```

- **Worlds to galaxy:** homes and mood set how fast people arrive. People become workers or crews.
- **Galaxy to battle:** ship counts, supply level and the commander's skill carry straight in.
- **Battle to politics:** the losing commander can be captured or killed. That one person starts ransoms,
  marriages, successions and feuds. Battles end when a side's nerve breaks, not at the last ship.
- **Battle to home:** lost wings are named people with friends aboard.

## Keeping it from being a grind

- Residents assign themselves; you can pin someone, but never have to.
- Small shortages are traded away automatically, at a poor price. A standing order does it for less.
- Governors run their own systems, and are appointed by themselves unless you turn that off. You personally manage about four systems at any empire size.
- Any battle can be left to its commander, and it plays out in the same simulation.

## Choices that could have gone another way

1. **You can't be eliminated.** Your home can be besieged and you can be stripped to it, but the family
   goes on. Alternative: allow a real game over, or a flight into exile.
2. **You always play the head of the family.** When they die you become the heir you named.
3. **Real time with pause**, not turns.
4. **Building happens on worlds.** Residents still have names, but nobody places their rooms.
5. **Battles are wings of ships, not single ships**, because that is what Voidline Armada does well. EVE-style
   fitting of individual hulls would be a different battle game.
6. **All acceptance rules are visible and certain.** Crusader Kings hides more. Certain is less dramatic but never
   feels cheap.
7. **Eight peoples, all human, and no faith.** Four families of two, so there is always a cousin between your own and a stranger.
8. **Vassals count for three quarters** when the others weigh a League. Growing through vassals is safer than through conquest, not free.
9. **Rebels want independence.** Only a claimant wants your throne.
10. **Crossfire stops at two extra directions (+20%)**, so splitting is worth it but five tiny fleets are not a trick.
11. **Only your realm has unrest, rebels and pirates.** The other houses break up through their governors, by the same rules as yours.
12. **There is no victory screen.** Ranks go up to 290 worlds and the game goes on.
13. **The tree of vassals is two steps deep.** Crown, kingdom, house. A third step would be one more line in the code and a lot more to keep in your head.
14. **Titans have no limit, only a price.** 475 alloy and the upkeep of nine cruiser wings.
15. **No AI-written text.** Everything here runs offline. See the README for what adding it would involve.
