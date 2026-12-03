// GTFS ZTM używa czasu lokalnego, a serwery (np. EC2) domyślnie działają w UTC:
// ustawiamy strefę, zanim cokolwiek skorzysta z Date
process.env.TZ = process.env.TZ || "Europe/Warsaw";
process.env.NODE_ENV = process.env.NODE_ENV || "production";

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const data = require("./data");
const {
  showDepartures,
  buildTrackedTrips
} = require("./app");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";    // za nginx ustaw HOST=127.0.0.1
const MAX_DEPARTURES = 15;                     // tyle odjazdów na profil zwraca serwer

// za nginx ustaw TRUST_PROXY=1, żeby limity zapytań liczyły się per adres klienta, a nie per proxy
app.set("trust proxy", Number(process.env.TRUST_PROXY) || 0);

// ===============================
// NAGŁÓWKI BEZPIECZEŃSTWA
// ===============================

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    reportOnly: process.env.CSP_REPORT_ONLY === "1",   // CSP_REPORT_ONLY=1: tylko raportuje, nie blokuje
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"],
      fontSrc: ["https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
      // po wdrożeniu HTTPS dodaj: upgradeInsecureRequests: []
    }
  },
  strictTransportSecurity: false   // włącz razem z HTTPS
}));

app.use(express.static(path.join(__dirname, "../client")));

// ===============================
// LIMITY ZAPYTAŃ
// ===============================

const limiter = (windowMs, limit) => rateLimit({
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Za dużo zapytań, spróbuj za chwilę" }
});

app.use("/api", limiter(60 * 1000, 120));
const routesLimiter = limiter(60 * 1000, 30);
const departuresLimiter = limiter(60 * 1000, 60);

app.use(express.json({ limit: "20kb" }));

// ===============================
// INDEKSY I CACHE (przebudowywane po aktualizacji GTFS)
// ===============================

let stopNames = [];
let stopNameSet = new Set();

const routesCache = new Map();      // nazwa przystanku -> gotowy wynik
const tripsCache = new Map();       // klucz profilu -> wiersze stop_times (dane statyczne)
const departuresCache = new Map();  // klucz profilu -> { time, data }

function rebuildServerIndexes() {
  stopNames = [...new Set(data.stopsData.map(s => s.stop_name))]
    .sort((a, b) => a.localeCompare(b, "pl"));
  stopNameSet = new Set(stopNames);

  routesCache.clear();
  tripsCache.clear();
  departuresCache.clear();
}

data.onReload(rebuildServerIndexes);
rebuildServerIndexes();

function getRoutesForStopNew(name) {
  const stopIds = new Set(
    data.stopsData.filter(s => s.stop_name == name).map(s => s.stop_id)
  );

  // wszystkie kursy, które zatrzymują się na którymkolwiek słupku o tej nazwie
  const tripIds = new Set();
  data.stopTimesData.forEach(d => {
    if (stopIds.has(d.stop_id)) tripIds.add(d.trip_id);
  });

  const lines = {};

  data.tripsData.forEach(d => {
    if (!tripIds.has(d.trip_id)) return;

    const line = Number(d.route_id);
    if (line >= 200 && line <= 299) return;    // nocne na razie pomijamy

    if (!lines[d.route_id]) {
      lines[d.route_id] = { line: d.route_id, headsigns: [] };
    }

    if (!lines[d.route_id].headsigns.includes(d.trip_headsign)
        && d.trip_id.search("\\^[A-Z]*[,+]*[FGS]") < 0) {
      lines[d.route_id].headsigns.push(d.trip_headsign);
    }
  });

  return Object.values(lines)
    .filter(l => l.headsigns.length)
    .sort((a, b) => a.line.localeCompare(b.line, "pl", { numeric: true }));
}

function getRoutesCached(name) {
  if (!routesCache.has(name)) routesCache.set(name, getRoutesForStopNew(name));
  return routesCache.get(name);
}

app.get("/api/stops", (req, res) => {
  res.json(stopNames);
});

app.get("/api/stops/routes", routesLimiter, (req, res) => {
  const name = req.query.name;

  if (!name || !stopNameSet.has(name)) {
    return res.status(400).json({ error: "Nieznany przystanek" });
  }

  res.json(getRoutesCached(name));
});

// ===============================
// ODJAZDY DLA PROFILI Z KLIENTA
// ===============================

// klient przysyła własne dane, więc sprawdzamy kształt i limity
function cleanProfile(p) {
  if (!p || !stopNameSet.has(p.name) || !Array.isArray(p.lines) || p.lines.length > 30) return null;

  const lines = [];
  for (const l of p.lines) {
    if (!l || typeof l.line !== "string") return null;
    if (!Array.isArray(l.headsigns) || l.headsigns.length > 30) return null;
    if (!l.headsigns.every(h => typeof h === "string")) return null;
    lines.push({ line: l.line, headsigns: l.headsigns });
  }
  return { name: p.name, lines };
}

function profileKey(p) {
  return p.name + "|" + p.lines
    .map(l => `${l.line}:${[...l.headsigns].sort().join(",")}`)
    .sort()
    .join(";");
}

// jedno pobranie danych RT współdzielone przez wszystkich klientów (30 s)
let feedCache = { time: 0, promise: null };
function getFeed() {
  if (!feedCache.promise || Date.now() - feedCache.time > 30000) {
    feedCache.time = Date.now();
    feedCache.promise = data.downloadRT().catch(err => {
      feedCache.promise = null;
      throw err;
    });
  }
  return feedCache.promise;
}

async function getProfileDepartures(p) {
  const key = profileKey(p);

  const cached = departuresCache.get(key);
  if (cached && Date.now() - cached.time < 20000) return cached.data;

  if (!tripsCache.has(key)) {
    if (tripsCache.size > 500) tripsCache.clear();
    tripsCache.set(key, buildTrackedTrips(p.name, p.lines));
  }

  const feed = await getFeed();
  const departures = await showDepartures(MAX_DEPARTURES, tripsCache.get(key), feed);

  if (departuresCache.size > 500) departuresCache.clear();
  departuresCache.set(key, { time: Date.now(), data: departures });
  return departures;
}

app.post("/api/departures", departuresLimiter, async (req, res) => {
  data.ensureFresh();   // jeśli rozkład wygasł, uruchamia pobranie nowego w tle

  const input = req.body && req.body.profiles;

  if (!Array.isArray(input) || input.length > 10) {
    return res.status(400).json({ error: "Nieprawidłowe dane" });
  }

  const cleaned = input.map(cleanProfile);
  if (cleaned.includes(null)) {
    return res.status(400).json({ error: "Nieprawidłowy profil" });
  }

  try {
    const result = await Promise.all(
      cleaned.map(async p => ({
        profileName: p.name,
        departures: await getProfileDepartures(p)
      }))
    );
    res.json(result);
  } catch (err) {
    console.error("Błąd /api/departures:", err.message);
    res.status(500).json({ error: "Błąd serwera" });
  }
});

// ===============================
// API
// ===============================

// stan rozkładu: do kiedy jest ważny, czy wygasł i jak poszła ostatnia aktualizacja
app.get("/api/status", (req, res) => {
  res.json(data.status());
});

app.get("/api/time", (req, res) => {
  const currentDate = new Date();
  const time = currentDate.toTimeString().slice(0, 8);

  res.json(time);
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "Nie znaleziono" });
});

// błędy bez śladu stosu i bez HTML-a
app.use((err, req, res, next) => {
  if (err && err.type === "entity.too.large") return res.status(413).json({ error: "Zbyt duże zapytanie" });
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "Nieprawidłowy JSON" });

  console.error("Błąd:", err && err.message);
  res.status(500).json({ error: "Błąd serwera" });
});

process.on("unhandledRejection", err => {
  console.error("Nieobsłużony błąd asynchroniczny:", err && err.message);
});

// ===============================
// START SERWERA
// ===============================

async function start() {
  await data.initGtfs();   // przy pierwszym uruchomieniu pobiera rozkład

  app.listen(PORT, HOST, () => {
    console.log(`Serwer działa na http://${HOST}:${PORT} (strefa czasowa: ${process.env.TZ})`);
    data.scheduleGtfsUpdates();
  });
}

start().catch(err => {
  console.error("Nie udało się uruchomić serwera:", err.message);
  process.exit(1);
});
