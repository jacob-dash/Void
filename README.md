# Void

A space grand strategy game about a family, the people it depends on, and the wars they get each other into.
Single player, runs in your browser, works offline.

![The galaxy, split between rival houses](docs/img/galaxy.png)

## What this is

**This is an experiment, not a finished game.** I made it for a little competition where everybody vibecodes a game
under a token limit. The point was to see how far you get when an AI writes the code and you only have so many tokens to
spend on it. So the code here was written by AI (Claude Code). I said what I wanted, played it, complained about what was
wrong, and went around again.

The goal was a mix of **Stellaris** and **Crusader Kings III** with some of the feel of **Legend of the Galactic Heroes**:

- from Stellaris: the galaxy map, building up worlds slot by slot, fleets and starlanes
- from Crusader Kings: families, heirs, vassals, claims, grudges, and a court full of people who want something
- from Legend of the Galactic Heroes: everybody is human. No aliens, only houses and peoples with long memories, big
  fleets under named commanders, and fortresses that decide who gets through

I think it's sort of fun. It also still has a long way to go, see [What is missing](#what-is-missing).

## How it works

You are the head of a house with one home world. When you die, you go on as your heir.

**Distance is the real enemy.** Everything you own needs haulers to bring its output home, and the further away it is,
the more haulers it ties up. When you can't reach any further, you hand worlds to people: governors who run them for you,
or vassals with a realm of their own. Those people have opinions, ambitions and ships. There is no tech tree, so nobody
wins by being ahead in research.

**People remember.** Every person has skills, traits and reasons to like or hate you, and you can read those reasons.
Rulers want something (vengeance, wealth, glory, safety, a legacy or a crown), and it decides who they attack and what
they will accept.

![Your court: council, governors, family and heirs](docs/img/court.png)

**Worlds are built slot by slot.** Districts, buildings and a station in orbit. There are fewer slots than things you
want, so a world becomes a fortress, a shipyard or a farm, not everything at once. Auto build can do it for you.

![One world with its districts, buildings and station](docs/img/world.png)

**Fortresses hold ground.** An enemy fleet can't just go past one. It has to take the fortress or go back the way it came.

**Battles are real time.** You command wings of ships, from frigates to titans, or leave it to your commander. The ships,
supplies and commander are the ones you actually sent, and what you lose stays lost.

![A fleet battle](docs/img/battle.png)

**Some worlds dig in.** Capitals and worlds with shelters can hold out for years after the station above them is gone.
Starve them out, or land regiments and fight over the surface.

![Fighting for the surface of a world](docs/img/ground.png)

**Getting big has its own problems.** Governors plot together, unhappy vassals band together, conquered worlds rebel, and
the other houses form a league against whoever towers over them. That is there instead of truce timers and aggressive
expansion points.

All the rules, the reasons behind them and what was measured: [docs/DESIGN.md](docs/DESIGN.md).

## What is missing

- **Balance.** Most of it was measured with bots, not with people. Some fleets are still better than they should be.
- **Depth.** It has far fewer events and stories than the games it borrows from, so you will see the same ones again.
- **Looks.** Ships are simple shapes, faces and icons are drawn by code, and there is no sound or music at all.
- **Learning it.** There is a list of first steps, but no real tutorial, and some screens are a lot of text.
- **An ending.** There are ranks to climb, but no victory screen, and you can't be eliminated.
- **Other ways to play.** No multiplayer, no mod support, and it is made for a mouse and a desktop screen.

Expect bugs.

## Start

You need [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/jacob-dash/Void.git
cd Void
npm install
npm start
```

On Windows you can also double click `Start Void.cmd`. It opens on `http://127.0.0.1:5188` (the next free port if that
one is taken). Battles need WebGL2; without it you can still leave them to your commander. The game saves itself in the
browser, and Menu, Export save makes a file.

## Controls

| | |
|---|---|
| Space, + and - | Pause, speed (1x, 2x, 3x) |
| 1 2 3 4 5 | Galaxy, Worlds (everything you own, the market, your people), Court (your own people), Diplomacy (everyone else), Chronicle |
| M, H | The whole galaxy, home |
| B | Build ships, and rebuild what you lost |
| N | Auto build on or off: worlds and ships. Each has its own switch on the left of the galaxy map |
| T | Show or hide the trade roads |
| C | Colour the map by who lives there instead of who rules |
| G | Put the selected fleet on guard where it is, or stand it down |
| Left click | Select. Drag pans, the wheel zooms |
| Right click | With no fleet selected: open that world and build it up. With one selected: send it there, or hunt down the enemy fleet you clicked |
| Double click, Enter | Open the world, whatever is selected |
| Click on a message | Go there: a war, a siege, pirates, rebels |
| Escape | Close |

In battle: drag to select, right click to move or attack, right drag to draw a line, J jump, H hold, Q halt, Ctrl+1-9 groups,
F1 for the list.

## How the code is laid out

- `src/dynasty/` the strategy game. The state is one plain JSON object, there is no DOM, and it runs headless in Node.
  `sim.ts` is one day; `politics.ts` is what the other houses want; `events.ts` is every decision put to the player;
  `fronts.ts` is borders, deterrence and fleets on guard; `worlds.ts` is building,
  fortress worlds and sieges; `houses.ts` is installing houses; `vassals.ts` is oaths, loyalty and tribute;
  `compact.ts` is what happens above one oath: how many a crown can keep, integration, vassals banding together;
  `law.ts` is institutions; `claims.ts` is claimants and wars for a throne; `school.ts` is what skills do and teaching;
  `pacts.ts` is what makes and breaks a pact and what a crown's word means for its vassals; `deals.ts` is treaties, guarantees, buying worlds, stirring trouble and sending a vassal to war;
  `trade.ts` is trade roads, tolls and shut gates;
  `order.ts` is unrest, rebels and pirates; `asks.ts` is requests and ranks; `station.ts` is the people who live on your worlds;
  `culture.ts` is peoples, the houses they look up to and how a world changes; `ground.ts` is regiments, worlds that hold out and the war on the surface;
  `auto.ts` is auto build for the player's realm;
  `minds.ts` is how a ruler's character shapes a war; `migrate.ts` brings old saves up to date.
- `src/battle/` the battle: `sim/` (fixed step, headless), `render/` (WebGL2), `ui/`. Adapted from an earlier battle prototype of mine.
  `setup.ts` turns a clash on the map into a battle; `finishBattle` in `dynasty/war.ts` takes the survivors back.
- `src/ui/` the screens. `realm.ts` is Worlds with the market, `court.ts` is your own realm, `world.ts` is Diplomacy, `people.ts` is the person card both use.
  `land.ts` paints who owns the space between the systems. `yard.ts` is ordering ships, `crown.ts` is your realm's name, its vassals and institutions. `affairs.ts` is claims, deals, skills and the next generation. `planet.ts` and `worldview.ts` are the screen of one world, `surface.ts` its districts, slots and queue, `icons.ts` the drawn building icons. `ground.ts` is the surface battlefield, the Army tab and the boxes about people.
  Panels are HTML strings with `data-act` buttons; the maps are canvases.

Ship sizes and prices exist in both layers (`dynasty/core.ts` and `battle/sim/defs.ts`). A test fails if they differ.

## Checks

```
npm test                              rules, plus a random player pressing buttons for 60 years on four seeds
npm run longrun -- 20 150 conqueror   does it snowball or stall? (bots: ai, conqueror, crown, turtle, stack, stackwar)
npm run longrun -- 6 80 ai 0 vast      the same on another galaxy size (small, large, vast, huge)
node --experimental-strip-types scripts/lostfleet.ts   losing the main fleet mid-war: one stack against several fleets
node --experimental-strip-types scripts/walls.ts 30    the same war with and without a fortress in the way
node --experimental-strip-types scripts/calibrate.ts   does the quick battle result match real battles?
node --experimental-strip-types scripts/vassals.ts 5 40   many vassals, a few, or a few and integrating them
node --experimental-strip-types scripts/blobs.ts 2000 2  one-class fleets (titans, dreadnoughts...) against mixed ones, corners included
node --experimental-strip-types scripts/blobs.ts 2000 4 alloy   the same, for the same alloy instead of the same strength
node --experimental-strip-types scripts/stacks.ts 2 40   how many enemy fleets, and how small, are inside a realm at war
node --experimental-strip-types scripts/friends.ts 6 24   a bot that befriends everybody and attacks the weakest: how far does it get?
node --experimental-strip-types scripts/tree.ts 2 60   do claims, vassals of vassals and institutions come up by themselves?
node --experimental-strip-types scripts/ground.ts   how long a capital holds out, starved or stormed, with and without shelters
npm run autobuild                     what auto build does for a player who only answers battles
npm run build                         typecheck and bundle
```

## AI in the game itself

None. AI wrote the code, but nothing in the game calls a model. The other houses run on ordinary rules, and every event
is built from things that are true in your galaxy.

## Credits

Void is a hobby project and has nothing to do with the makers of Stellaris, Crusader Kings or Legend of the Galactic
Heroes. It uses none of their art, text or code.
