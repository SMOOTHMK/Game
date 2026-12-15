# FLOOR IS ALIVE

A lightweight 3D browser physics party game. Built with Three.js, cannon-es, Vite and Socket.IO.

## Run in GitHub Codespaces

1. Open the repository in a Codespace.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open the forwarded **5173** port. The Socket.IO server runs on **3001**; Codespaces forwards it automatically through the Vite proxy.

## Controls

- **WASD** move · **Space** jump
- **Hold left mouse** grab a nearby rival; move to drag and swing; release to throw
- **Right mouse** shove · **F** punch · **E** struggle while grabbed
- **Esc** release pointer

Create a room or enter a room code to play with up to 8 people. For multiplayer, share the same Codespaces preview URL and room code.

## Performance

The arena uses simple meshes, flat materials, restrained lighting, capped pixel ratio and lightweight physics. It is designed to be scalable down on integrated graphics; actual frame rate depends on the browser and GPU.

## Current build

One arena, platform hazards, last-player-standing round flow, local physics and networked player presence/state. This is an early playable foundation; server-authoritative physics, matchmaking and production deployment still need further hardening.