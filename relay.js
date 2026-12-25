const http = require("http");
const rooms = new Map(); // room -> Map(uuid -> state)

const PORT = process.env.PORT || 8787;

const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    // ヘルスチェック用
    if (req.method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("bamboclient cinema relay is running");
    }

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

    res.writeHead(404);
    res.end();
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Cinema relay listening on :${PORT}`);
});