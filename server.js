const http = require("http");
const fs = require("fs");
const path = require("path");

const host = "0.0.0.0";
const port = Number(process.env.PORT) || 3000;
const root = __dirname;
const dataFile = path.join(root, "data_sync", "server-state.json");

fs.mkdirSync(path.dirname(dataFile), { recursive: true });
if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, JSON.stringify({ version: 1, tasks: [], tombstones: {}, taskOrder: [], orderUpdatedAt: 0 }));

let state = JSON.parse(fs.readFileSync(dataFile, "utf8"));
const clients = new Set();

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function broadcast() {
  const message = `data: ${JSON.stringify(state)}\n\n`;
  for (const response of clients) response.write(message);
}

function serveFile(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.resolve(root, "." + requestedPath);

  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }

    const types = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".json": "application/json"
    };
    response.writeHead(200, {
      "Content-Type": types[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/api/tasks") {
    sendJson(response, 200, state);
    return;
  }

  if (request.method === "PUT" && url.pathname === "/api/tasks") {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) request.destroy();
    });
    request.on("end", () => {
      try {
        const incoming = JSON.parse(body);
        if (!Array.isArray(incoming.tasks)) throw new Error("Invalid task state");

        state = {
          version: 1,
          updatedAt: Date.now(),
          tasks: incoming.tasks,
          taskOrder: Array.isArray(incoming.taskOrder) ? incoming.taskOrder : incoming.tasks.map((task) => task.id),
          orderUpdatedAt: Number(incoming.orderUpdatedAt) || 0,
          tombstones: incoming.tombstones && typeof incoming.tombstones === "object" ? incoming.tombstones : {},
          theme: incoming.theme === "dark" ? "dark" : "light"
        };
        fs.writeFileSync(dataFile, JSON.stringify(state, null, 2));
        broadcast();
        sendJson(response, 200, state);
      } catch {
        sendJson(response, 400, { error: "Invalid task state" });
      }
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/events") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive"
    });
    response.write(": connected\n\n");
    clients.add(response);
    request.on("close", () => clients.delete(response));
    return;
  }

  if (request.method === "GET") {
    serveFile(request, response);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed" });
});

server.listen(port, host, () => {
  console.log(`Mindful Tasks LAN sync is running at http://localhost:${port}`);
  console.log("Open http://<your-laptop-ip>:3000 from devices on the same Wi-Fi.");
});
