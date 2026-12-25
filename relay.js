const http = require("http");
const rooms = new Map(); // room -> Map(uuid -> state)
const pingsByRoom = new Map(); // room -> Array(ping)

const PORT = process.env.PORT || 8787;
const MAX_PINGS_PER_ROOM = 50;

function cleanupPings(room) {
    const list = pingsByRoom.get(room);
    if (!list) return [];
    const now = Date.now();
    const filtered = list.filter((p) => {
        const created = Number(p.createdAtMs || 0);
        const dur = Number(p.durationMs || 10000);
        const cd = Number(p.countdownMs || 0);
        const life = Math.max(dur, cd) + 5000;
        return created > 0 ? (now - created) < life : true;
    });
    if (filtered.length === 0) {
        pingsByRoom.delete(room);
        return [];
    }
    const trimmed = filtered.slice(-MAX_PINGS_PER_ROOM);
    pingsByRoom.set(room, trimmed);
    return trimmed;
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    // ヘルスチェック用
    if (req.method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("bamboclient cinema relay is running");
    }

    // --- CinemaMode 用 ---
    if (req.method === "POST" && url.pathname === "/state") {
        let body = "";
        req.on("data", (chunk) => {
            body += chunk;
            if (body.length > 65536) req.destroy();
        });
        req.on("end", () => {
            try {
                const d = JSON.parse(body);
                if (!d.room || !d.uuid) {
                    res.writeHead(400);
                    return res.end();
                }
                if (!rooms.has(d.room)) rooms.set(d.room, new Map());
                const map = rooms.get(d.room);
                if (d.action === "STOP") {
                    map.delete(d.uuid);
                } else {
                    map.set(d.uuid, {
                        uuid: String(d.uuid),
                        x: Number(d.x) || 0,
                        y: Number(d.y) || 0,
                        z: Number(d.z) || 0,
                        action: "PLAY",
                        updatedAt: Date.now()
                    });
                }
                res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
                res.end("ok");
            } catch {
                res.writeHead(400);
                res.end();
            }
        });
        return;
    }

    if (req.method === "GET" && url.pathname === "/states") {
        const room = url.searchParams.get("room") || "";
        const map = rooms.get(room);
        const now = Date.now();
        const list = [];
        if (map) {
            for (const [k, v] of map.entries()) {
                if (now - v.updatedAt > 15000) {
                    map.delete(k);
                } else {
                    list.push({ uuid: v.uuid, x: v.x, y: v.y, z: v.z, action: v.action });
                }
            }
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(list));
        return;
    }

    // --- PING 用 ---
    if (req.method === "POST" && url.pathname === "/ping") {
        let body = "";
        req.on("data", (chunk) => {
            body += chunk;
            if (body.length > 65536) req.destroy();
        });
        req.on("end", () => {
            try {
                const d = JSON.parse(body);
                const room = typeof d.room === "string" ? d.room.trim() : "";
                const uuid = typeof d.uuid === "string" ? d.uuid.trim() : "";
                if (!room || !uuid) {
                    res.writeHead(400);
                    return res.end();
                }

                const list = cleanupPings(room);
                const entry = {
                    pingId: typeof d.pingId === "string" && d.pingId ? d.pingId : `${uuid}:${Date.now()}`,
                    uuid,
                    senderName: typeof d.senderName === "string" && d.senderName ? d.senderName : "Player",
                    type: typeof d.type === "string" && d.type ? d.type : "LOCATION",
                    entityId: Number.isFinite(Number(d.entityId)) ? Number(d.entityId) : -1,
                    x: Number.isFinite(Number(d.x)) ? Number(d.x) : 0,
                    y: Number.isFinite(Number(d.y)) ? Number(d.y) : 0,
                    z: Number.isFinite(Number(d.z)) ? Number(d.z) : 0,
                    durationMs: Number.isFinite(Number(d.durationMs)) ? Number(d.durationMs) : 10000,
                    countdownMs: Number.isFinite(Number(d.countdownMs)) ? Number(d.countdownMs) : 0,
                    createdAtMs: Number.isFinite(Number(d.createdAtMs)) ? Number(d.createdAtMs) : Date.now()
                };

                const deduped = list.filter((p) => p.pingId !== entry.pingId);
                deduped.push(entry);
                pingsByRoom.set(room, deduped.slice(-MAX_PINGS_PER_ROOM));

                res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
                res.end("ok");
            } catch {
                res.writeHead(400);
                res.end();
            }
        });
        return;
    }

    if (req.method === "GET" && url.pathname === "/pings") {
        const room = url.searchParams.get("room") || "";
        const list = cleanupPings(room);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(list));
        return;
    }

    res.writeHead(404);
    res.end();
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Cinema relay listening on :${PORT}`);
});
