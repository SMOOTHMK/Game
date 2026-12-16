# Pixel Crash Arena

A small browser-based, pixel-art vehicle combat game. Two players connect from separate computers using a five-character room code.

This is an original game prototype inspired by the broad idea of side-view vehicle arena battles. It does not use Drive Ahead! source code, maps, characters, vehicle art, or other proprietary assets.

## Features

- Create a private room and share its five-character code.
- Join from another browser or computer over the internet.
- Three original vehicle choices: Buggy, Truck, and Racer.
- Three arena palettes: Sunset Dunes, Frost Yard, and The Foundry.
- Server-driven movement and collision checks.
- First player to five round wins takes the match.
- Keyboard controls:
  - Player 1: A / D to drive, W to jump.
  - Player 2: Left / Right arrows to drive, Up arrow to jump.

## Run locally

Requires Node.js 18 or newer.

1. Clone or download this repository.
2. Open a terminal in the project folder.
3. Install dependencies:

   `npm install`

4. Start the server:

   `npm start`

5. Open [http://localhost:3000](http://localhost:3000).

To test two players on one computer, open the page in two separate browser windows.

## Put it online

Deploy this repository as a Node.js web service on a host that supports persistent WebSocket connections (for example, a Node-capable application host or your own VPS).

- Build/install command: `npm install`
- Start command: `npm start`
- Set the service to use its assigned `PORT` environment variable.
- Use the HTTPS address supplied by the host and share it with your friend.

Both players visit the same public URL. One creates a room; the other enters the room code.

## Current prototype limitations

This is a playable foundation, not a finished commercial game. It currently has simple arcade physics and basic contact-based scoring. It does not yet include accounts, matchmaking, reconnect recovery, mobile touch controls, sound effects, anti-cheat hardening, or production load testing. Internet multiplayer requires deployment to a public Node.js host; the GitHub repository itself does not host the live game server.
