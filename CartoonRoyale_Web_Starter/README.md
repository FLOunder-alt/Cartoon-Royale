# Cartoon Royale — Browser Edition

A 3D third-person battle-royale prototype built with HTML, CSS, JavaScript, Three.js and Socket.IO. Supports up to 16 players per room.

## Features
- Browser-based 3D island (no Unity required).
- Third-person camera, WASD movement, mouse look, sprint and jump.
- Basic hitscan shooting, health, eliminations and respawning.
- Chests, collectible weapon/ammo pickups and a shrinking safe zone.
- Create room / join by room code, room roster, ready state and host-started match.
- Server-side room capacity limit of 16 and basic authoritative player state / hit validation.

## Requirements
- Node.js 18+.
- Internet connection on first run (Three.js and Socket.IO client are loaded from CDNs).
- For online play, deploy the Node server to a public host that supports persistent WebSocket connections (Render, Railway, Fly.io, VPS, etc.). Localhost only allows players on the same computer/network unless the server is exposed.

## Run locally
1. Extract the ZIP.
2. Open a terminal in the project folder.
3. Run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:3000`.
6. One player creates a room and shares the code. Other players enter the code and join.

## Controls
- WASD: move
- Mouse: look around (click game to lock pointer)
- Space: jump
- Shift: sprint
- Left click: shoot
- R: reload
- E: pick up nearby item
- Escape: release mouse

## Notes / current prototype limits
This is a complete runnable prototype foundation, not a production-scale Fortnite clone. The island uses procedural primitive geometry, the character is a stylized capsule placeholder, and weapons use simple raycast-style server hit validation. It does not yet include animation rigs, advanced building, vehicles, matchmaking, accounts, anti-cheat, persistent progression, voice chat, or dedicated game servers. The server currently simulates match state and validates shots against reported positions; production multiplayer needs stronger server-side movement simulation and anti-cheat.

## Deploy
Set `PORT` if required by your host. Deploy the whole folder, install dependencies, and run `npm start`. Share the public site URL with players. Keep the Node process running. Use HTTPS/WSS via your hosting provider.
