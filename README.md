# Void

A small space strategy game about a family, its worlds and supply lines. No tech tree. Single player, runs in a
browser on this PC, no network and no AI calls. The design and the reasons behind it: [docs/DESIGN.md](docs/DESIGN.md).

## Start

Double click `Start Void.cmd`, or:

```
npm install
npm start
```

It opens on `http://127.0.0.1:5188` (the next free port if that one is taken). Needs Node 22 or newer. Battles need WebGL2; without
it you can still leave battles to your commander. The game saves itself in the browser; Menu, Export save makes a file.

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
- `src/battle/` the battle: `sim/` (fixed step, headless), `render/` (WebGL2), `ui/`. Adapted from Voidline Armada.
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

## Swapping the ships

Ships are simple shapes generated in code (`src/battle/render/`). Models that are not ours to share go in `local-models/`,
which git ignores. Nothing loads from there yet: the place to hook in is the per-class shape in `render/shaders.ts` and
`render/renderer.ts`.

## AI-written text

Not included, and nothing in the game calls a model. Every event is built from facts in the state (who, which system, which
memory), so a later option could hand those same facts to a model for wording only, with the written text as the fallback and
the choices and effects untouched. It would be off by default, and the cost per game hour measured before it is offered.
