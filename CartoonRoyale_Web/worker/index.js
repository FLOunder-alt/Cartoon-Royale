import { DurableObject } from "cloudflare:workers";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.room = await ctx.storage.get("room") || null;
    });
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    if (url.pathname === "/create" && request.method === "POST") return this.create(await request.json());
    if (url.pathname === "/join" && request.method === "POST") return this.join(await request.json());
    if (request.headers.get("Upgrade") === "websocket") return this.connect(url);
    return new Response("Not found", { status: 404 });
  }

  json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
  safeName(n) { return String(n || "Player").replace(/[^\w -]/g, "").trim().slice(0, 16) || "Player"; }
  publicRoom() {
    const r = this.room;
    return { code: r.code, hostId: r.hostId, started: r.started, players: Object.values(r.players) };
  }
  async save() { await this.ctx.storage.put("room", this.room); }
  send(ws, event, data) { try { ws.send(JSON.stringify({ event, data })); } catch {} }
  broadcast(event, data, exceptId = null) {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!exceptId || a?.playerId !== exceptId) this.send(ws, event, data);
    }
  }
  emitRoom() { this.broadcast("room:update", this.publicRoom()); }

  async create({ name, code }) {
    if (this.room) return this.json({ ok: false, error: "Room already exists." }, 409);
    const id = crypto.randomUUID();
    this.room = { code, hostId: id, started: false, players: {}, zone: { radius: 95, phase: 0, start: Date.now() } };
    this.room.players[id] = { id, name: this.safeName(name), ready: true, alive: true, x: 0, y: 0, z: 0, yaw: 0, health: 100, shield: 0, elims: 0 };
    await this.save();
    return this.json({ ok: true, playerId: id, room: this.publicRoom() });
  }

  async join({ name }) {
    if (!this.room) return this.json({ ok: false, error: "Room not found. Check the code." }, 404);
    if (this.room.started) return this.json({ ok: false, error: "That match has already started." }, 409);
    if (Object.keys(this.room.players).length >= 16) return this.json({ ok: false, error: "Room is full (16 players maximum)." }, 409);
    const id = crypto.randomUUID();
    this.room.players[id] = { id, name: this.safeName(name), ready: false, alive: true, x: Math.random() * 20 - 10, y: 0, z: Math.random() * 20 - 10, yaw: 0, health: 100, shield: 0, elims: 0 };
    await this.save();
    this.emitRoom();
    return this.json({ ok: true, playerId: id, room: this.publicRoom() });
  }

  connect(url) {
    const playerId = url.searchParams.get("playerId");
    if (!this.room?.players[playerId]) return new Response("Invalid player session", { status: 401 });
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId });
    this.send(server, "connect", { id: playerId });
    this.send(server, "room:update", this.publicRoom());
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    await this.ready;
    let packet;
    try { packet = JSON.parse(message); } catch { return; }
    const playerId = ws.deserializeAttachment()?.playerId;
    const r = this.room, p = r?.players[playerId];
    if (!r || !p || !packet?.event) return;
    const data = packet.data;
    switch (packet.event) {
      case "room:ready":
        if (!r.started) { p.ready = !!data; await this.save(); this.emitRoom(); }
        break;
      case "room:start": {
        if (r.hostId !== playerId || r.started || !Object.keys(r.players).length) break;
        r.started = true; r.startTime = Date.now();
        const list = Object.values(r.players);
        list.forEach((pl, i) => { const a = i * Math.PI * 2 / list.length; pl.x = Math.cos(a) * 18; pl.z = Math.sin(a) * 18; pl.y = 0; pl.health = 100; pl.alive = true; });
        await this.save(); this.broadcast("match:start", { room: this.publicRoom(), zone: r.zone });
        break;
      }
      case "player:state": {
        if (!r.started || !p.alive) break;
        const clamp = (v, min, max) => Math.max(min, Math.min(max, Number(v) || 0));
        p.x = clamp(data?.x, -115, 115); p.y = clamp(data?.y, -3, 30); p.z = clamp(data?.z, -115, 115); p.yaw = clamp(data?.yaw, -10000, 10000);
        this.broadcast("player:state", { id: playerId, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, playerId);
        break;
      }
      case "player:shoot": {
        if (!r.started || !p.alive) break;
        const now = Date.now(); if (p.lastShot && now - p.lastShot < 120) break; p.lastShot = now;
        const vals = [data?.ox, data?.oy, data?.oz, data?.dx, data?.dy, data?.dz].map(Number);
        if (!vals.every(Number.isFinite)) break;
        const [ox, oy, oz, dx, dy, dz] = vals;
        let target = null, best = 4.2;
        for (const other of Object.values(r.players)) {
          if (other.id === playerId || !other.alive) continue;
          const vx = other.x - ox, vy = (other.y + 1) - oy, vz = other.z - oz;
          const along = vx * dx + vy * dy + vz * dz; if (along < 0 || along > 100) continue;
          const dist = Math.sqrt((vx - dx * along) ** 2 + (vy - dy * along) ** 2 + (vz - dz * along) ** 2);
          if (dist < best) { best = dist; target = other; }
        }
        if (target) {
          target.health -= 25;
          if (target.health <= 0) { target.health = 0; target.alive = false; p.elims++; this.broadcast("player:eliminated", { id: target.id, by: playerId }); }
          const players = Object.values(r.players).map(pl => ({ id: pl.id, alive: pl.alive, health: pl.health, elims: pl.elims }));
          this.broadcast("match:stats", { players, alive: players.filter(pl => pl.alive).length });
          await this.save();
        }
        break;
      }
      case "player:respawn":
        if (r.started && !p.alive) { p.alive = true; p.health = 100; p.x = Math.random() * 30 - 15; p.z = Math.random() * 30 - 15; await this.save(); this.send(ws, "player:respawned", { x: p.x, z: p.z }); }
        break;
      case "match:zone":
        if (r.hostId === playerId) { r.zone = { radius: Math.max(5, Number(data?.radius) || 5), phase: data?.phase || 0, start: Date.now() }; await this.save(); this.broadcast("match:zone", r.zone, playerId); }
        break;
      case "room:leave":
        await this.removePlayer(playerId);
        break;
    }
  }

  async removePlayer(playerId) {
    if (!this.room?.players[playerId]) return;
    delete this.room.players[playerId];
    if (!Object.keys(this.room.players).length) { this.room = null; await this.ctx.storage.delete("room"); return; }
    if (this.room.hostId === playerId) this.room.hostId = Object.keys(this.room.players)[0];
    await this.save(); this.emitRoom();
  }
  async webSocketClose(ws) { await this.ready; const id = ws.deserializeAttachment()?.playerId; await this.removePlayer(id); }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/rooms/create" && request.method === "POST") {
      let code;
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      for (let tries = 0; tries < 8; tries++) {
        code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
        const id = env.ROOMS.idFromName(code), stub = env.ROOMS.get(id);
        const response = await stub.fetch("https://room/create", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ ...(await request.clone().json()), code }) });
        if (response.status !== 409) return response;
      }
      return new Response(JSON.stringify({ ok: false, error: "Could not allocate a room. Try again." }), { status: 503, headers: JSON_HEADERS });
    }
    const joinMatch = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})\/join$/);
    if (joinMatch && request.method === "POST") {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(joinMatch[1]));
      return stub.fetch("https://room/join", { method: "POST", headers: JSON_HEADERS, body: await request.text() });
    }
    const wsMatch = url.pathname.match(/^\/ws\/([A-Z0-9]{5})$/);
    if (wsMatch && request.headers.get("Upgrade") === "websocket") {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(wsMatch[1]));
      return stub.fetch(request);
    }
    if (url.pathname === "/health") return Response.json({ ok: true, game: "Cartoon Royale", platform: "Cloudflare Workers + Durable Objects" });
    return env.ASSETS.fetch(request);
  }
};
