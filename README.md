# Pixel Crash Arena

An original browser-based pixel vehicle-combat game for two players. Create a room, share its five-character code, and battle from separate computers.

## New head-hit rules

- Every vehicle has a visible driver with an exposed head.
- A round is lost when the driver's head is struck by the other vehicle.
- Hitting the arena side wall or ceiling with your head also knocks you out.
- Falling through the changing floor gaps or beyond the arena bounds causes an elimination.
- The overhead beam is a dangerous ceiling; jumping too high can knock out your driver.
- The losing driver's head pops free as a short pixel-art knockout effect.
- Vehicles are randomized independently for both players at the start of every round.

## Garage

Twelve original vehicle types are currently in the random pool: Buggy, Monster Truck, Speed Racer, Tractor, Mini Tank, Rally Car, Go-Kart, Double Decker, Pickup, Drill Rig, Rocket Car, and Hover Copter. Each has different size and movement stats.

## Arenas

Eight visual arenas rotate randomly between rounds: Sunset Dunes, Frost Yard, The Foundry, Jungle Ruins, Volcano Pit, Neon City, Sky Temple, and Candy Canyon.

## Controls

- Player 1: A / D to drive, W to jump.
- Player 2: Left / Right arrows to drive, Up arrow to jump.

First player to five round wins takes the match.

## Run locally

Requires Node.js 18 or newer.

```bash
git clone https://github.com/SMOOTHMK/Game.git
cd Game
npm install
npm start
```

Open http://localhost:3000. To test locally, use two separate browser windows.

## Internet multiplayer deployment

Deploy this repository as a Node.js web service on a host that supports persistent WebSocket connections.

- Install command: `npm install`
- Start command: `npm start`
- The service listens on the host-provided `PORT` environment variable.
- Share the public HTTPS URL with your opponent.

The GitHub repository stores the source code; it does not itself run the multiplayer server. This remains an evolving prototype with simple arcade physics and no account system, matchmaking, mobile touch controls, reconnect recovery, or production anti-cheat.

All vehicles, drivers, names, and arena artwork in this project are original placeholders. The project takes inspiration from the general vehicle-arena genre, not copied Drive Ahead! assets.
