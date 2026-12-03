// server/data.js: dane GTFS (rozkład) i GTFS-RT (opóźnienia)
const fs = require("fs");
const path = require("path");
const csv = require("csv-parse/sync");
const gtfsrt = require("gtfs-realtime-bindings");
const AdmZip = require("adm-zip");

const dir = path.join(__dirname, "dynamicGTFS");   // dane w użyciu
const newDir = dir + ".new";                       // nowe dane, zanim je podmienimy
const oldDir = dir + ".old";                       // tymczasowo, przy podmianie katalogów

const GTFS_URL = process.env.GTFS_URL || "https://www.ztm.poznan.pl/pl/dla-deweloperow/getGTFSFile";
const GTFS_RT_URL = process.env.GTFS_RT_URL || "https://www.ztm.poznan.pl/pl/dla-deweloperow/getGtfsRtFile?file=trip_updates.pb";

const MB = 1024 * 1024;
const MAX_ZIP_BYTES = Number(process.env.GTFS_MAX_ZIP_MB || 150) * MB;
const MAX_UNZIPPED_BYTES = Number(process.env.GTFS_MAX_UNZIPPED_MB || 600) * MB;
const MAX_RT_BYTES = 20 * MB;
const DOWNLOAD_TIMEOUT_MS = 120 * 1000;
const RT_TIMEOUT_MS = 10 * 1000;

// aktualizacja codziennie o 3:30 czasu lokalnego (serwer ma ustawioną strefę Europe/Warsaw)
const UPDATE_HOUR = 3;
const UPDATE_MINUTE = 30;
const RETRY_DELAY_MS = Number(process.env.GTFS_RETRY_MS || 30 * 60 * 1000);
const MAX_RETRIES = 4;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
// gdy rozkład wygasł, serwer próbuje pobrać nowy co najwyżej raz na godzinę (ZTM bywa spóźniony z publikacją nowego)
const EXPIRED_RETRY_MS = Number(process.env.GTFS_EXPIRED_RETRY_MS || 60 * 60 * 1000);

const stamp = () => new Date().toISOString();

// ===============================
// WCZYTYWANIE PLIKÓW GTFS
// ===============================

// z każdego pliku zostawiamy tylko kolumny, których używa aplikacja (mniej pamięci)
const FILES = {
  stops:     { file: "stops.txt",      keep: ["stop_id", "stop_name"] },
  stopTimes: { file: "stop_times.txt", keep: ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"] },
  routes:    { file: "routes.txt",     keep: null },
  trips:     { file: "trips.txt",      keep: ["trip_id", "route_id", "service_id", "trip_headsign"] },
  calendar:  { file: "calendar.txt",   keep: ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "start_date", "end_date"] },
  // wyjątki od kalendarza (święta); plik jest w GTFS opcjonalny
  calendarDates: { file: "calendar_dates.txt", keep: ["service_id", "date", "exception_type"], optional: true }
};

function parseCsv(text, keep) {
  const rows = csv.parse(text, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    ...(keep ? { on_record: r => { const o = {}; for (const k of keep) o[k] = r[k]; return o; } } : {})
  });
  if (keep && rows.length && keep.some(k => rows[0][k] === undefined)) {
    throw new Error("brak wymaganej kolumny");
  }
  return rows;
}

function readDir(directory) {
  const out = {};
  for (const [key, { file, keep, optional }] of Object.entries(FILES)) {
    const filePath = path.join(directory, file);
    if (optional && !fs.existsSync(filePath)) { out[key] = []; continue; }
    try {
      out[key] = parseCsv(fs.readFileSync(filePath, "utf8"), keep);
    } catch (err) {
      throw new Error(`${file}: ${err.message}`);
    }
  }
  for (const key of ["stops", "stopTimes", "trips", "calendar"]) {
    if (!out[key].length) throw new Error(`${FILES[key].file}: pusty plik`);
  }
  return out;
}

const hasFiles = directory =>
  Object.values(FILES).filter(f => !f.optional).every(({ file }) => fs.existsSync(path.join(directory, file)));

// ===============================
// STAN I POWIADAMIANIE O PRZEŁADOWANIU
// ===============================

let stopsData = [];
let stopTimesData = [];
let routesData = [];
let tripsData = [];
let calendarData = [];
let calendarDatesData = [];
let lastServiceDate = "";   // ostatni dzień, na który rozkład ma usługi (RRRRMMDD)

const ymdOf = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

function computeLastServiceDate(d) {
  let last = "";
  for (const r of d.calendar) if (r.end_date && r.end_date > last) last = r.end_date;
  for (const r of d.calendarDates) {
    const date = String(r.date).trim();
    if (String(r.exception_type).trim() === "1" && date > last) last = date;
  }
  return last;
}

function applyData(d) {
  stopsData = d.stops;
  stopTimesData = d.stopTimes;
  routesData = d.routes;
  tripsData = d.trips;
  calendarData = d.calendar;
  calendarDatesData = d.calendarDates;
  lastServiceDate = computeLastServiceDate(d);
}

// true, gdy dzisiejsza data jest już po ostatnim dniu obowiązywania rozkładu (wtedy nie ma żadnych aktywnych usług)
const isExpired = (now = new Date()) => lastServiceDate !== "" && ymdOf(now) > lastServiceDate;

const releaseData = () => applyData({ stops: [], stopTimes: [], routes: [], trips: [], calendar: [], calendarDates: [] });

// moduły z własnymi indeksami (app.js, server.js) rejestrują tu funkcję przebudowy
const listeners = [];
const onReload = callback => { listeners.push(callback); };
function notify() {
  for (const callback of listeners) {
    try { callback(); } catch (err) { console.error("GTFS: błąd po przeładowaniu danych:", err); }
  }
}

if (hasFiles(dir)) {
  try {
    const t0 = Date.now();
    applyData(readDir(dir));
    console.log(`GTFS: wczytano dane z dysku (${stopTimesData.length} wierszy stop_times, ${Date.now() - t0} ms), rozkład ważny do ${lastServiceDate}`);
  } catch (err) {
    console.error("GTFS: nie udało się wczytać danych z dysku:", err.message);
    releaseData();
  }
}

// ===============================
// POBIERANIE
// ===============================

async function readBodyLimited(res, maxBytes) {
  const declared = Number(res.headers.get("content-length"));
  if (declared > maxBytes) throw new Error(`odpowiedź za duża (${declared} B)`);
  if (!res.body) return Buffer.alloc(0);

  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("odpowiedź przekracza limit rozmiaru");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function downloadZip() {
  const res = await fetch(GTFS_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`pobieranie GTFS: HTTP ${res.status}`);
  return readBodyLimited(res, MAX_ZIP_BYTES);
}

// zapisujemy tylko znane pliki, pod własnymi nazwami (nie ma ryzyka ścieżek z archiwum)
function writeFilesFromZip(zipBuffer, targetDir) {
  const zip = new AdmZip(zipBuffer);

  const entries = Object.values(FILES).map(({ file, keep, optional }) => {
    const entry = zip.getEntry(file);
    if (!entry && !optional) throw new Error(`w archiwum brakuje pliku ${file}`);
    return { file, keep, entry };
  });

  const total = entries.reduce((sum, { entry }) => sum + (entry ? entry.header.size : 0), 0);
  if (total > MAX_UNZIPPED_BYTES) throw new Error(`rozpakowane dane za duże (${Math.round(total / MB)} MB)`);

  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  for (const { file, keep, entry } of entries) {
    // opcjonalny plik, którego nie ma w archiwum: zapisujemy sam nagłówek, żeby zestaw na dysku był kompletny
    fs.writeFileSync(path.join(targetDir, file), entry ? entry.getData() : keep.join(",") + "\n");
  }
}

async function downloadRT() {
  const res = await fetch(GTFS_RT_URL, { signal: AbortSignal.timeout(RT_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GTFS-RT: HTTP ${res.status}`);

  const buf = await readBodyLimited(res, MAX_RT_BYTES);
  return gtfsrt.transit_realtime.FeedMessage.decode(new Uint8Array(buf));
}

// ===============================
// AKTUALIZACJA GTFS
// ===============================

function replaceDirOnDisk() {
  try {
    fs.rmSync(oldDir, { recursive: true, force: true });
    if (fs.existsSync(dir)) fs.renameSync(dir, oldDir);
    fs.renameSync(newDir, dir);
    fs.rmSync(oldDir, { recursive: true, force: true });
  } catch (err) {
    console.error("GTFS: nie udało się podmienić katalogu na dysku:", err.message);
    try { if (!fs.existsSync(dir) && fs.existsSync(oldDir)) fs.renameSync(oldDir, dir); } catch { /* nic więcej nie zrobimy */ }
  }
}

// Wywoływane synchronicznie: nikt nie zobaczy stanu pośredniego. Stare dane zwalniamy przed
// wczytaniem nowych, żeby szczyt pamięci nie był dwukrotnością rozmiaru rozkładu.
function swapIn() {
  releaseData();

  let fresh;
  try {
    fresh = readDir(newDir);
  } catch (err) {
    fs.rmSync(newDir, { recursive: true, force: true });
    if (hasFiles(dir)) {
      try { applyData(readDir(dir)); notify(); } catch (e) { console.error("GTFS: nie udało się wrócić do starych danych:", e.message); }
    }
    throw err;
  }

  replaceDirOnDisk();
  applyData(fresh);
  notify();
}

let updating = false;
let nextEnsureAt = 0;      // najwcześniejszy moment kolejnego pobrania wywołanego wygaśnięciem rozkładu
let lastSuccessMs = 0;     // kiedy ostatnio aktualizacja się udała
const lastUpdate = { time: null, ok: null, error: null };

async function updateGtfs() {
  if (updating) {
    console.log(`${stamp()} GTFS: aktualizacja już trwa`);
    return false;
  }
  updating = true;
  nextEnsureAt = Date.now() + EXPIRED_RETRY_MS;   // świeża próba odsuwa kolejne wywoływane wygaśnięciem

  try {
    console.log(`${stamp()} GTFS: pobieranie...`);
    const zip = await downloadZip();
    writeFilesFromZip(zip, newDir);

    const t0 = Date.now();
    swapIn();   // synchronicznie, kilka sekund bez obsługi zapytań
    console.log(`${stamp()} GTFS: zaktualizowano (${stopTimesData.length} wierszy stop_times, ${Date.now() - t0} ms), rozkład ważny do ${lastServiceDate}`);
    Object.assign(lastUpdate, { time: stamp(), ok: true, error: null });
    lastSuccessMs = Date.now();
    if (isExpired()) console.warn(`${stamp()} GTFS: pobrany rozkład jest ważny tylko do ${lastServiceDate}, ZTM jeszcze nie opublikował nowego`);
    return true;
  } catch (err) {
    console.error(`${stamp()} GTFS: aktualizacja nieudana, zostają dotychczasowe dane: ${err.message}`);
    Object.assign(lastUpdate, { time: stamp(), ok: false, error: err.message });
    return false;
  } finally {
    fs.rmSync(newDir, { recursive: true, force: true });
    updating = false;
  }
}

// przy pierwszym uruchomieniu (brak danych na dysku) pobiera rozkład, bez niego serwer nie ma czego serwować
async function initGtfs() {
  if (!stopsData.length) {
    console.log("GTFS: brak danych na dysku, pobieram...");
    if (!(await updateGtfs())) throw new Error("nie udało się pobrać danych GTFS");
    return;
  }

  if (isExpired()) {
    console.log(`GTFS: rozkład z dysku wygasł (ważny do ${lastServiceDate}), pobieram aktualny...`);
    await updateGtfs();   // błąd nie zatrzymuje startu: serwer rusza ze starymi danymi i ponawia próby w tle
  }
}

// ===============================
// HARMONOGRAM
// ===============================

function msUntilNextRun(now = new Date()) {
  const at = dayOffset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, UPDATE_HOUR, UPDATE_MINUTE, 0, 0);
  const next = at(0) > now ? at(0) : at(1);
  return next - now;
}

function dataAgeMs() {
  try {
    // zestaw bez któregokolwiek pliku (np. sprzed obsługi calendar_dates.txt) traktujemy jak nieaktualny
    if (!Object.values(FILES).every(({ file }) => fs.existsSync(path.join(dir, file)))) return Infinity;
    return Date.now() - fs.statSync(path.join(dir, FILES.stops.file)).mtimeMs;
  } catch {
    return Infinity;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let retryLoopRunning = false;

async function runUpdateWithRetry() {
  if (retryLoopRunning) return false;
  retryLoopRunning = true;
  const startedAt = Date.now();
  try {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (await updateGtfs()) return true;
      if (attempt < MAX_RETRIES) {
        console.log(`${stamp()} GTFS: ponowna próba za ${Math.round(RETRY_DELAY_MS / 60000)} min`);
        await sleep(RETRY_DELAY_MS);
        if (lastSuccessMs > startedAt) return true;   // w międzyczasie udało się pobrać dane (np. po zapytaniu klienta)
      }
    }
    return false;
  } finally {
    retryLoopRunning = false;
  }
}

// samoleczenie: jeśli rozkład wygasł (np. nocna aktualizacja się nie udała), kolejne zapytania uruchamiają pobranie nowego
function ensureFresh() {
  if (!isExpired() || updating || Date.now() < nextEnsureAt) return;

  console.log(`${stamp()} GTFS: rozkład wygasł (ważny do ${lastServiceDate}), próbuję pobrać nowy`);
  updateGtfs();   // pojedyncza próba; kolejną uruchomi dopiero zapytanie po upływie przerwy
}

function status() {
  const age = dataAgeMs();
  return {
    loaded: stopsData.length > 0,
    validUntil: lastServiceDate || null,
    expired: isExpired(),
    dataAgeHours: Number.isFinite(age) ? Math.round(age / 3600000) : null,
    lastUpdate: { ...lastUpdate }
  };
}

function scheduleNext() {
  const ms = msUntilNextRun();
  console.log(`GTFS: następna aktualizacja ${new Date(Date.now() + ms).toLocaleString("pl-PL")}`);

  const timer = setTimeout(async () => {
    await runUpdateWithRetry();
    scheduleNext();
  }, ms);
  timer.unref();
}

// po restarcie po dłuższej przerwie nadrabiamy zaległą aktualizację w tle
function scheduleGtfsUpdates() {
  if (dataAgeMs() > STALE_AFTER_MS || (isExpired() && Date.now() >= nextEnsureAt)) {
    console.log("GTFS: dane starsze niż doba lub wygasłe, aktualizuję w tle");
    runUpdateWithRetry();
  }
  scheduleNext();
}

module.exports = {
  get stopsData() { return stopsData; },
  get stopTimesData() { return stopTimesData; },
  get routesData() { return routesData; },
  get tripsData() { return tripsData; },
  get calendarData() { return calendarData; },
  get calendarDatesData() { return calendarDatesData; },
  onReload,
  initGtfs,
  updateGtfs,
  runUpdateWithRetry,
  scheduleGtfsUpdates,
  msUntilNextRun,
  dataAgeMs,
  isExpired,
  ensureFresh,
  status,
  downloadRT
};
