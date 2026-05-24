const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const LOCAL_CONFIG_FILE = path.join(__dirname, "config.local.json");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || loadLocalConfig().adminPassword || "change-me";
const ADMIN_SESSION = crypto.createHash("sha256").update(`admin:${ADMIN_PASSWORD}`).digest("hex");
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "bookings.json");
const PUBLIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/ticket.html", { file: "ticket.html", type: "text/html; charset=utf-8" }],
  ["/admin.html", { file: "admin.html", type: "text/html; charset=utf-8" }],
  ["/styles.css", { file: "styles.css", type: "text/css; charset=utf-8" }],
  ["/script.js", { file: "script.js", type: "application/javascript; charset=utf-8" }],
  ["/ticket.js", { file: "ticket.js", type: "application/javascript; charset=utf-8" }],
  ["/admin.js", { file: "admin.js", type: "application/javascript; charset=utf-8" }],
]);
const SERVICES = [
  { name: "قص شعر + لحية", price: 5 },
  { name: "قص شعر", price: 3 },
  { name: "سشوار", price: 2 },
  { name: "حلاقة كاملة", price: 7 },
];
const SERVICE_PRICES = new Map(SERVICES.map((service) => [service.name, service.price]));

let store = loadStore();

function loadLocalConfig() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_CONFIG_FILE, "utf8"));
  } catch {
    return {};
  }
}

function getTodayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayLabel() {
  return new Intl.DateTimeFormat("ar-JO", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());
}

function loadStore() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (data && Array.isArray(data.bookings)) {
      return data;
    }
  } catch {
    // Missing or invalid data starts fresh.
  }
  return { date: getTodayKey(), bookings: [], completedBookings: [], nextNumber: 1 };
}

function ensureToday() {
  const today = getTodayKey();
  if (store.date !== today) {
    store = { date: today, bookings: [], completedBookings: [], nextNumber: 1 };
    saveStore();
  }

  if (!Array.isArray(store.completedBookings)) {
    store.completedBookings = [];
    saveStore();
  }

  const nextNumber = getNextQueueNumber();
  if (store.nextNumber !== nextNumber) {
    store.nextNumber = nextNumber;
    saveStore();
  }
}

function getNextQueueNumber() {
  const usedNumbers = new Set([
    ...store.bookings.map((booking) => Number(booking.number)),
    ...store.completedBookings.map((booking) => Number(booking.number)),
  ]);
  let nextNumber = 1;

  while (usedNumbers.has(nextNumber)) {
    nextNumber += 1;
  }

  return nextNumber;
}

function renumberOpenQueue() {
  const completedNumbers = store.completedBookings.map((booking) => Number(booking.number)).filter(Number.isFinite);
  const completedMax = completedNumbers.length ? Math.max(...completedNumbers) : 0;
  let nextNumber = completedMax + 1;

  store.bookings
    .sort((a, b) => {
      const aTime = new Date(a.createdAt || 0).getTime();
      const bTime = new Date(b.createdAt || 0).getTime();
      return aTime - bTime;
    })
    .forEach((booking) => {
      booking.number = nextNumber;
      nextNumber += 1;
    });

  store.nextNumber = nextNumber;
}

function saveStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function getCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";");
  const prefix = `${name}=`;
  const match = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : "";
}

function isAdmin(req) {
  return getCookie(req, "admin_session") === ADMIN_SESSION;
}

function requireAdmin(req, res) {
  if (isAdmin(req)) {
    return true;
  }

  sendError(res, 401, "تحتاج تسجيل دخول للأدمن.");
  return false;
}

function sendError(res, statusCode, error) {
  sendJson(res, statusCode, { error });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10000) {
        reject(new Error("الطلب كبير جداً."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("صيغة البيانات غير صحيحة."));
      }
    });
    req.on("error", reject);
  });
}

function bookingsPayload(extra = {}) {
  return {
    date: store.date,
    label: getTodayLabel(),
    bookings: store.bookings,
    completedBookings: store.completedBookings,
    services: SERVICES,
    ...extra,
  };
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const match = PUBLIC_FILES.get(url.pathname);

  if (!match) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  fs.readFile(path.join(__dirname, match.file), (error, content) => {
    if (error) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Server error");
      return;
    }

    res.writeHead(200, {
      "Content-Type": match.type,
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
}

async function handleApi(req, res) {
  ensureToday();
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/api/admin/session") {
    sendJson(res, 200, { authenticated: isAdmin(req) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/admin/login") {
    const body = await readBody(req);
    const password = String(body.password || "");

    if (password !== ADMIN_PASSWORD) {
      sendError(res, 401, "كلمة السر غير صحيحة.");
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": `admin_session=${encodeURIComponent(ADMIN_SESSION)}; HttpOnly; SameSite=Lax; Path=/`,
    });
    res.end(JSON.stringify({ authenticated: true }));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/admin/logout") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": "admin_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
    });
    res.end(JSON.stringify({ authenticated: false }));
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/admin/bookings") {
    if (!requireAdmin(req, res)) {
      return;
    }

    sendJson(res, 200, bookingsPayload());
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/bookings") {
    sendJson(res, 200, bookingsPayload());
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/bookings/")) {
    const id = decodeURIComponent(url.pathname.replace("/api/bookings/", ""));
    const booking = store.bookings.find((item) => item.id === id);

    if (!booking) {
      sendError(res, 404, "لم يتم العثور على رقم الدور.");
      return;
    }

    sendJson(res, 200, { date: store.date, label: getTodayLabel(), booking });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/bookings") {
    const body = await readBody(req);
    const name = String(body.name || "").trim();
    const service = String(body.service || "").trim();

    if (!name) {
      sendError(res, 400, "اكتب الاسم قبل تأكيد الحجز.");
      return;
    }

    if (!SERVICE_PRICES.has(service)) {
      sendError(res, 400, "الخدمة المختارة غير صحيحة.");
      return;
    }

    const booking = {
      id: crypto.randomUUID(),
      number: getNextQueueNumber(),
      name,
      service,
      price: SERVICE_PRICES.get(service),
      date: store.date,
      createdAt: new Date().toISOString(),
    };

    store.bookings.push(booking);
    store.nextNumber = getNextQueueNumber();
    saveStore();
    sendJson(res, 201, bookingsPayload({ booking }));
    return;
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/admin/bookings/") && url.pathname.endsWith("/complete")) {
    if (!requireAdmin(req, res)) {
      return;
    }

    const id = decodeURIComponent(url.pathname.replace("/api/admin/bookings/", "").replace("/complete", ""));
    const booking = store.bookings.find((item) => item.id === id);

    if (!booking) {
      sendError(res, 404, "لم يتم العثور على هذا الدور.");
      return;
    }

    store.bookings = store.bookings.filter((item) => item.id !== id);
    store.completedBookings.push({ ...booking, completedAt: new Date().toISOString() });
    store.nextNumber = getNextQueueNumber();
    saveStore();
    sendJson(res, 200, bookingsPayload());
    return;
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/admin/bookings/")) {
    if (!requireAdmin(req, res)) {
      return;
    }

    const id = decodeURIComponent(url.pathname.replace("/api/admin/bookings/", ""));
    const before = store.bookings.length;
    store.bookings = store.bookings.filter((booking) => booking.id !== id);

    if (store.bookings.length === before) {
      sendError(res, 404, "لم يتم العثور على هذا الحجز.");
      return;
    }

    renumberOpenQueue();
    saveStore();
    sendJson(res, 200, bookingsPayload());
    return;
  }

  sendError(res, 404, "المسار غير موجود.");
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res).catch((error) => {
      sendError(res, 500, error.message || "صار خطأ في السيرفر.");
    });
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`Barber booking is running on http://localhost:${PORT}`);
  console.log("Open this from your phone using your computer IP on the same Wi-Fi.");
});
