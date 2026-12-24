# Voidline Dynasties: design

A space grand strategy game about a family, the people it depends on, and how fast it can move things.
"Voidline Dynasties" is a working title.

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

## Meeting on a lane

A lane takes six days, so most fleets are between systems most of the time. Enemies on the same lane fight where they meet,
and a faster one catches a slower one from behind. There are no walls and no garrison out there. Friends at either end of the
lane help, and those at the far end count as crossfire. The beaten go back the way they came (or on, if the enemy is behind
them) and do not stop at the first world unless a gate of ours stands there.

Two fleets that each go where the other one was can still dance around each other, so a fleet can hunt another: it heads for
the first system on the prey's way that it can reach first, moves a quarter faster, and tires its crews doing it. Other houses
hunt fleets that move about in their own space.

## Getting a fleet back

After a loss the map says so, and one button orders everything you lost. Nothing in that dialog is greyed out for want of
alloy: wings go on order and are paid for one by one as alloy and credits come in. No shipyard means slower, by hand. Nobody
to spare means a hired crew for a little more money. While ships are on order, fortress plans leave the alloy alone.

Measured on four new games with the whole fleet gone on day three and nobody playing: 45 to 60% of the strength is back after
30 days, and all of it after 110 to 200 (a year is 120 days). The slowest run seen took 287, held up by ore and credits.

## Worlds and walls

Right click a world to open it. Everything built there is visible, and there is only so much room (home 12 places, other
worlds 7 to 9), so a world becomes *something*: a fortress, an industry world or a hub. Pick one and it builds itself when
there is alloy to spare, or build by hand. Lords build too, from their own purse and to their own taste.

- **Regions.** The map is made of regions of about eight systems with few lanes between them, and houses settle region by
  region. The crossings between them are chokepoints. The map marks the ones where a gate would put several of your worlds
  out of a neighbour's easy reach.
- **A fortress has six stages**, each with something new: garrison, gate (closes the lanes: enemies must stop there), gun
  line (covers retreats within two jumps), minefields (8% of every arriving fleet), citadel, Great Wall.
- **A siege is a price.** Nothing falls while its garrison stands. Garrison and besiegers grind each other down every day, the
  losses count in the war score, and you see the forecast before anyone commits. A full wall holds 4500 strength and takes
  about twice that to break. When it does fall it loses a stage.
- **A wall is not a fleet.** It holds one road, cannot attack, and is judged that way by your neighbours.

Measured with bots (`scripts/walls.ts`, 22 galaxies, year ten, 80% of the fleet gone, a neighbour attacks): the crossing fell
in 50% of the wars without a wall, 9% with a gate, never with stage four or six. The other houses mostly judge
a high wall right and stay away from it early on; long sieges come later, when fleets have grown.

## Auto build

Three switches, off until asked for: worlds, ships, station rooms. It does what the player could do by hand, at the same prices,
leaves 40 alloy and 30 credits, and waits while the player has ships on order. Plans the player gave a world are followed;
other worlds get walls where a gate would shut land off, a port where four or more lanes meet, works everywhere else. It saves for
one thing at a time: ships first when the fleet is thin or there is a war, otherwise rooms, worlds, then ships.

## Installing houses

- On any world you run: a new family raised from nothing, your own relatives, officers, lords you already have, prisoners
  who will turn, or relatives of other rulers. You see who builds what before you choose.
- You choose what they become. A **vassal** is a realm of its own under your crown. A **lord** runs the world, but it stays yours.
- Giving away a world gives away what it makes: they pay in credits. The dialog warns when it is your main source of something.

## Your crown and its vassals

Your realm has a name you choose (Kingdom, Empire, Nation, anything), and one border goes round all of it on the map. Vassals
keep their own name and colour inside that border.

- **They are really their own.** A vassal builds, orders ships, marries, keeps a court and leads their own fleet. You can ask for
  a plan or pay for a building there, no more.
- **The oath has three terms:** how much tribute, whether they fight when you are attacked, always or never, and whether they may
  start wars of their own. Every term moves their loyalty, and the card lists each reason.
- **An unhappy vassal** starts looking for a way out, comes to you with a demand, and leaves if refused, as a war if need be. Kept
  happy, they send ships and come to your wars.
- **Ways to get one:** install a house, raise a lord, make a beaten ruler kneel at the peace table, or ask a friendly small house.
- **Attack a vassal and you face the liege.** That holds for everybody, so look at who stands behind a small house.
- A relative on a throne founds a branch: same name, own line, own interests.

## Many vassals, or one realm

Vassals are the quick way to grow and integrating them is the way to keep it. Neither is right all the time.

- **A crown can keep a few oaths.** Two, plus the ruler's charm, an envoy, and one more for every five worlds of your own. Every oath past
  that makes all vassals 12 less loyal and loses a tenth of all tribute. The way to hold more vassals is a bigger realm of your own.
- **Strong vassals are listened to.** Above 35% of your strength they start holding tribute back, so they arm on purpose. Weak ones get integrated.
- **Integration.** After two years, with some loyalty and land that touches yours, you can draw a vassal in. It takes about five years and
  credits; a good steward and family ties make it faster. They stay as a lord, their best fleet becomes yours, and the oath is free again. A big realm can draw in several at once.
  The other vassals watch, and trust you less for some years.
- **A realm in one piece is a market.** Every joined-up world of your own past the sixth adds 1.2% to all of them, up to 36%. Vassals do not count.
- **Compacts.** Unhappy vassals find each other, choose a leader, and wait until they are strong enough. Then they ask for a charter (light tribute, help
  only when you are attacked, wars of their own, nobody integrated for eight years, and no new compact in that time). Sign, buy the leader off so that the others never trust them again, or refuse and fight them all.

Measured with bots (`scripts/vassals.ts 6 40`: six galaxies, 40 years, a neighbour is handed over as a vassal every year for the first 28):

| How the crown treats its vassals | Own worlds | Own fleet | Vassals, most and at the end | Fleet with vassals |
|---|---|---|---|---|
| Takes every one it can get | 13.8 | 4952 | 10.5, then 5.5 | 20349 |
| Keeps as many as it can hold | 17.2 | 6170 | 7.7, then 6.7 | 24776 |
| The same, and integrates them | 26.2 | 11216 | 7.3, then 3.7 | 23229 |

## Trade roads, gates and coalitions

- Stations and ports trade along the lanes, and both ends earn. The best road is the shortest one that is open. T draws them.
- **Whoever holds a gate on the road decides**: open to all (they like you for it), a toll, or shut. A shut gate sends trade the long way round or stops it, and the houses
  at both ends know whose gate it was.
- **Three houses cut off by the same gates make a coalition**, however small the owner is. It goes home when the gates open.
- **You can call one too**, against anybody who made enough enemies. Each house shows why it would or would not join. When a coalition marches, the
  target's unhappiest vassals may change sides.
- Free traders carry only so much: each lot of alloy bought in a hurry makes the next one 6% dearer.

## Big ships

Titans behind tenders used to beat every mixed fleet of the same price without losses, and from a corner nothing could reach them. Now:

- One ship can only be repaired so fast, however many tenders stand behind it, and titans do not inspire each other.
- The rim of the field is debris: no shields come back there and hits bite a third deeper. A corner is cover from two sides and a trap.
- Attackers wait for the rest of their fleet instead of arriving one squadron at a time.
- A titan costs 1.7 times what its strength alone would, each one in service makes the next a quarter dearer, and it eats in proportion to its size.

Win rate of a one-class fleet against the five mixed house styles at the same battle price (`scripts/blobs.ts 2000 3`, 15 battles each, 10 for the first row):

| Fleet | Left to its commander | Held in a corner |
|---|---|---|
| Titans and tenders, before | 100% | 100% |
| Titans and tenders, now | 7% | 13% |
| Titans only | 7% | 33% |
| Dreadnoughts only | 40% | 33% |
| Battleships only | 73% | 67% |
| Cruisers only | 93% | 0% |

Still open: a fleet of only cruisers, left to its commander, beats most mixed fleets.

## People at war

Whether a ruler stays behind a wall or walks out is a matter of who they are and how things stand. Traits, skills, what they
want, their purse, recent losses and tired crews give every ruler a nature, shown on their page in Diplomacy.

- **The careful** count the fleets next door, sit behind their best fortress while outnumbered, and come out once the enemy is broken.
- **The daring** accept worse odds. **The reckless**, above all the proud and rich, do not look at what else is nearby. That makes bait work: a weak
  target with a strong fleet one jump behind it.
- Circumstances move people. A long war or a lost fleet makes most people careful (the wrathful get worse), and a full purse makes the proud bolder.

In the test for this, eight of nine rash rulers took the bait, and no wise ruler left the wall.

## Economy and logistics without tech

- Three raw goods, **food, ore and fuel**, plus credits from trade worlds. Your station smelts ore into **alloy**,
  which is what everything is built from.
- Freight is physical. A hauler flies out, loads, and flies home along the lanes. You can see it, and an enemy
  fleet sitting on the lane can take it.
- **Fleets eat supply** (food and fuel), and more of it away from home. Supply travels by the same haulers.
  On your own ground it eats straight from your stores, with no hauler and no order. An unsupplied fleet fights at about half strength and then starts losing ships.
- **Naval bases** are the answer to distance: fleets within two jumps draw straight from one, and new wings can gather there.
- **Ports** make haulers fly twice as fast within two jumps, add berths and earn credits for every lane that meets there.
- Haulers are bought automatically when they are needed (Station, Ships turns that off). What stays yours to decide is where
  things are, not who carries them.
- Growth is always something you build now: more haulers, docks, works, a base, better quarters. Bigger never
  means "unlocked"; it means "you can feed it".

## What replaces snowballing

1. **Grip.** A ruler can run only a handful of systems personally. Past that, each extra one makes all of them
   worse, so you appoint lords.
2. **Lords are the late game.** A lord's guard ships grow with their holdings. Strong, unhappy lords find each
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

Four sizes: 80, 150 (default), 240 or 400 systems with 12 to 46 houses. A big map stays manageable because lords run most
of a realm, distant houses only matter through your neighbours, and taking an empty system costs an outpost. Zoomed out,
the map shows houses and not systems.

## How the three layers connect

```
 STATION  residents -> work -> alloy, haulers, supply, ships
    |          ^  each wing is crewed under a named resident; if it dies, their friends grieve
    v          |
 GALAXY   haulers, depots, fleets, lords, wars
    |          ^  survivors, captives, dead commanders, war score, grudges
    v          |
 BATTLE   real-time fleet command, using the ships, supply and commander you actually sent
```

- **Station to galaxy:** beds and mood set how fast people arrive. People become workers or crews.
- **Galaxy to battle:** ship counts, supply level and the commander's skill carry straight in.
- **Battle to politics:** the losing commander can be captured or killed. That one person starts ransoms,
  marriages, successions and feuds. Battles end when a side's nerve breaks, not at the last ship.
- **Battle to station:** lost wings are named people with friends aboard.

## Keeping it from being a grind

- Residents assign themselves; you can pin someone, but never have to.
- The station trades small shortages away automatically, at a poor price.
- Lords run their own systems. You personally manage about four systems at any empire size.
- Any battle can be left to its commander, and it plays out in the same simulation.

## Calls I made that you may want to change

1. **You can't be eliminated.** Your home station can be besieged and you can be stripped to it, but the family
   goes on. Alternative: allow a real game over, or a flight into exile.
2. **You always play the head of the family.** When they die you become the heir you named.
3. **Real time with pause**, not turns.
4. **One station you build by hand.** Others would be run by lords. Alternative: several smaller ones.
5. **Battles are wings of ships, not single ships**, because that is what Voidline Armada does well. EVE-style
   fitting of individual hulls would be a different battle game.
6. **All acceptance rules are visible and certain.** Crusader Kings hides more. Certain is less dramatic but never
   feels cheap.
7. **No aliens, faith or culture yet.** Human houses only.
8. **Vassals count for three quarters** when the others weigh a League. Growing through vassals is safer than through conquest, not free.
9. **Rebels want independence**, never your throne.
10. **Crossfire stops at two extra directions (+20%)**, so splitting is worth it but five tiny fleets are not a trick.
11. **No AI-written text.** Everything here runs offline. See the README for what adding it would involve.
