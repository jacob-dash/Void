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
5. **Emergency footing.** At war with less than half your best strength, wings cost 40% less and build twice as fast.
6. **Raiders** only go where no fleet is within three jumps, and lords trust a ruler whose fleet they can see.

To keep this from being a chore, a fleet can be put **on guard**: it answers trouble within two jumps if it can win, and
goes back. The other houses split, guard and combine their fleets by the same rules.

Measured with bots, not people: over 60 years a realm that keeps one stack holds about a quarter less of the galaxy than
the same realm with several fleets. If the main fleet dies mid-war, four years later the one-stack realm is at 83% of its
strength and the other is back to 100% (`scripts/lostfleet.ts`, 40 galaxies). No realm was destroyed in either case.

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

## Installing houses

- On any world you run: a new family raised from nothing, your own relatives, officers, lords you already have, prisoners
  who will turn, or relatives of other rulers. You see who builds what before you choose.
- **Free house:** a loyal lord leaves with their worlds and rules as your client. Tribute, and ships in every war of yours.
- **At the peace table:** put your own candidate in the beaten ruler's chair.
- A client who comes to dislike you walks away. Taking someone from your own family founds a branch that inherits separately.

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
3. **The League.** When one realm towers over the rest, a named rival gathers the others against it. That is a big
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

- **Small houses kneel.** A house reduced to a scrap next to a giant asks for protection. Accept and it joins as a
  lord with its family, its grudges and its old name, so it becomes a future character instead of a chore.
- A beaten house can be made to kneel at the peace table for the same reason.
- No war ever requires occupying everything.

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
8. **Clients do not count towards your size** when the others weigh a League. It makes handing out thrones a real way to grow.
9. **Rebels want independence**, never your throne.
10. **Crossfire stops at two extra directions (+20%)**, so splitting is worth it but five tiny fleets are not a trick.
11. **No AI-written text.** Everything here runs offline. See the README for what adding it would involve.
