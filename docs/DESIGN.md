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
| Season | Build a module or a wing, move a fleet, place a depot, settle a quarrel | about a minute |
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

## Economy and logistics without tech

- Three raw goods, **food, ore and fuel**, plus credits from trade worlds. Your station smelts ore into **alloy**,
  which is what everything is built from.
- Freight is physical. A hauler flies out, loads, and flies home along the lanes. You can see it, and an enemy
  fleet sitting on the lane can take it.
- **Fleets eat supply** (food and fuel), and more of it away from home. Supply travels by the same haulers.
  An unsupplied fleet fights at about half strength and then starts losing ships.
- **Depots** are the answer to distance: fill one before a war and fleets next door draw straight from it.
- Growth is always something you build now: more haulers, docks, works, a depot, better quarters. Bigger never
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

- **What stops you is present and solvable**: empty depots, tired crews, an angry lord, a League. Each has
  something you can do about it right now.
- **Peace is priced by the war you won.** The table lets you take several systems at once if you earned them.
- **Peace is held by people, not a timer.** You can take a ward (hostage) or seal it with a marriage. While you
  hold their child they will not attack you.

## What replaces mopping up

- **Small houses kneel.** A house reduced to a scrap next to a giant asks for protection. Accept and it joins as a
  lord with its family, its grudges and its old name, so it becomes a future character instead of a chore.
- A beaten house can be made to kneel at the peace table for the same reason.
- No war ever requires occupying everything.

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
8. **Rebels want independence**, never your throne.
9. **No AI-written text.** Everything here runs offline. See the README for what adding it would involve.
