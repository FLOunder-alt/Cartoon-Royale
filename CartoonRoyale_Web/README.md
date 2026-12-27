# Cartoon Royale — Cloudflare Edition

A browser-based 3D third-person battle-royale prototype. The static game files are served by **Cloudflare Workers Static Assets** and room/multiplayer coordination runs in a **Durable Object per room**. The client now uses native WebSockets; Express and Socket.IO are no longer required.

## What's included

- Three.js procedural island, third-person camera, movement, sprint and jump.
- Basic shooting, health, eliminations and respawning.
- Loot/chest placeholders and shrinking-zone prototype from the original build.
- Private room creation and room-code joining.
- Up to 16 players per room, lobby roster, ready state and host-started match.
- Durable Object room state and WebSocket message relay.

## Deploy to Cloudflare Workers

### 1. Requirements

- Node.js 18. (Node.js 20 or newer is recommended.)
- A Cloudflare account.
- Wrangler CLI access (installed locally through this project's dev dependency).

### 2. Install and test locally

From this project directory:

```bash
npm install
npx wrangler login
npm run dev
```

Open the local URL Wrangler prints, usually `http://localhost:8787`. Open another browser/incognito window to test joining a room. `npm run dev` runs the Worker, static assets and local Durable Object simulator together.

### 3. Deploy

```bash
npm run deploy
```

Wrangler will upload the Worker and the `public/` static assets. The first deploy also applies the `v1` Durable Object migration. Use the `*.workers.dev` URL printed by Wrangler, or attach a custom domain in Cloudflare.

## Cloudflare dashboard build settings

This is a **Workers** project, not a Pages-only project. If using the Workers Builds settings:

- Build command: `npm run typecheck` (or leave blank; there is no bundling step)
- Deploy command: `npm run deploy`
- Preview command: `npm run preview`
- Root directory: `/`
- Root directory: `/` (the project root)

If the dashboard asks for a framework preset, choose **None**. The `wrangler.jsonc` file is the source of truth for the Worker entry point, static assets and Durable Object binding. The Wrangler dependency is set to `^4.135.0` because Cloudflare Worker Previews require Wrangler 4.135.0 or newer.

## How the multiplayer backend works

- `worker/index.js` routes room creation/joining and WebSocket upgrades.
- Each room code maps to one Durable Object instance, which owns that room's player roster and game-session messages.
- Room data is stored in Durable Object storage, so it is not tied to one visitor's browser or one short-lived Worker request.
- Browser game files live in `public/` and are served by the Workers Assets binding.

## Controls

- WASD: move
- Mouse: look around (click game to lock pointer)
- Space: jump
- Shift: sprint
- Left click: shoot
- R: reload
- E: pick up nearby item
- Escape: release mouse

## Prototype limitations

This is still a prototype, not a production competitive shooter. Player movement is client-reported and bounded, and shot validation is basic; a determined cheater could manipulate movement or aim. It does not include full server-authoritative physics, robust anti-cheat, accounts, matchmaking, persistent progression, voice chat, or production load testing. The Durable Object architecture is suitable for room coordination and small rooms, but this is not a dedicated high-tick-rate game simulation. Three.js is loaded from a CDN, so players need internet access.

## Important

Do not deploy the old `server/server.js` Express server for this edition. Cloudflare runs `worker/index.js`; the old Node/Socket.IO backend has been replaced.
