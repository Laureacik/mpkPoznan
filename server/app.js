//app.js
// dane czytamy przez "data.<nazwa>" przy każdym użyciu: po aktualizacji GTFS dostajemy świeże tablice
const data = require("./data");

function normTime(time) {
  let [h, m, s] = time.split(":").map(Number);
  h = h % 24;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
} //godziny modulo 24

function timeToMin(time) {
  let [h, m] = time.split(":").map(Number);
  return h * 60 + m;
} //czas na minuty, uzywane do obliczania roznicy czasu

function calcTime(time, delay) {
  let [h, m, s] = time.split(":").map(Number);
  let totalSeconds = h*3600 + m*60 + s + delay;

  h = Math.floor(totalSeconds / 3600);
  m = Math.floor((totalSeconds % 3600) / 60);
  s = totalSeconds % 60;

  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
} //obliczanie czasu odjazdu z uwzglednieniem opoznienia

function czas(depTime, curTime, delay = 0) {
  const [depH, depM, depS] = depTime.split(":").map(Number);
  const [curH, curM, curS] = curTime.split(":").map(Number);

  const depTotalSeconds = depH * 3600 + depM * 60 + depS + delay;
  const curTotalSeconds = curH * 3600 + curM * 60 + curS;

  const diffSeconds = depTotalSeconds - curTotalSeconds;

  return Math.floor(diffSeconds / 60);
}

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const toYmd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

// usługi (service_id) kursujące w danym dniu: dzień tygodnia + okres ważności z calendar.txt,
// a potem wyjątki z calendar_dates.txt (1 = usługa dodana tego dnia, 2 = usługa odwołana)
function getActiveServiceIds(now = new Date()) {
  const ymd = toYmd(now);
  const day = DAY_NAMES[now.getDay()];

  const active = new Set();
  for (const service of data.calendarData) {
    if (service[day] !== "1") continue;
    if (service.start_date && ymd < service.start_date) continue;
    if (service.end_date && ymd > service.end_date) continue;
    active.add(service.service_id);
  }

  const exceptions = exceptionsByDate.get(ymd);
  if (exceptions) {
    exceptions.added.forEach(id => active.add(id));
    exceptions.removed.forEach(id => active.delete(id));
  }
  return active;
}
//=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=

// indeksy liczone z danych GTFS; przebudowywane po każdej aktualizacji rozkładu
let finalStopMap = new Map();   // trip_id -> ostatni przystanek kursu
let tripById = new Map();       // trip_id -> kurs
let exceptionsByDate = new Map(); // data (RRRRMMDD) -> { added, removed }: zbiory service_id

function rebuildIndexes() {
  tripById = new Map(data.tripsData.map(t => [t.trip_id, t]));

  const map = new Map();
  data.stopTimesData.forEach(row => {
    const tripId = row.trip_id;
    const seq = Number(row.stop_sequence);

    const existing = map.get(tripId);

    if (!existing || seq > existing.stopSequence) {
      map.set(tripId, {
        stopId: row.stop_id,
        stopSequence: seq,
        arrivalTime: row.arrival_time
      });
    }
  });
  finalStopMap = map;

  const exceptions = new Map();
  data.calendarDatesData.forEach(row => {
    const type = String(row.exception_type).trim();
    if (type !== "1" && type !== "2") return;
    const date = String(row.date).trim();
    if (!exceptions.has(date)) exceptions.set(date, { added: new Set(), removed: new Set() });
    exceptions.get(date)[type === "1" ? "added" : "removed"].add(row.service_id);
  });
  exceptionsByDate = exceptions;

  console.log(`Zbudowano indeksy. Kursy: ${tripById.size}, ostatnie przystanki: ${finalStopMap.size}, dni z wyjątkami kalendarza: ${exceptionsByDate.size}`);
}

data.onReload(rebuildIndexes);
rebuildIndexes();

// opóźnienia z feedu RT: tworzymy raz na feed mapę trip_id -> opóźnienie (zamiast przeszukiwać feed dla każdego kursu)
const delayCache = new WeakMap();

function delaysByTrip(feed) {
  let map = delayCache.get(feed);
  if (map) return map;

  map = new Map();
  for (const entity of feed.entity || []) {
    const update = entity.tripUpdate;
    const tripId = update && update.trip && update.trip.tripId;
    const first = update && update.stopTimeUpdate && update.stopTimeUpdate[0];

    if (!tripId || !first || first.stopSequence == 0 || map.has(tripId)) continue;

    const delay = first.arrival ? first.arrival.delay : (first.departure ? first.departure.delay : 0);
    map.set(tripId, delay);
  }
  delayCache.set(feed, map);
  return map;
}

const getDelay = async (trip, feed) => {
  const delay = delaysByTrip(feed).get(trip);
  return delay === undefined ? 0 : delay;
};

const buildTrackedTrips = (stopName, lines) => {
  const stopIds = new Set(
    data.stopsData.filter(row => row.stop_name == stopName).map(row => row.stop_id)
  );

  // linia -> zbiór wybranych kierunków
  const wanted = new Map(lines.map(l => [String(l.line), new Set(l.headsigns)]));

  const matchingTrips = new Set(
    data.tripsData
      .filter(row => {
        const heads = wanted.get(String(row.route_id));
        return heads && heads.has(row.trip_headsign);
      })
      .map(row => row.trip_id)
  );

  const seen = new Set();

  return data.stopTimesData.filter(row => {
    if (!stopIds.has(row.stop_id) || !matchingTrips.has(row.trip_id)) return false;

    const key = `${row.trip_id}|${row.stop_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const showDepartures = async (qty = 5, rows, feed) => {
  const currentDate = new Date();
  const currentTime = currentDate.toTimeString().slice(0, 8);
  const activeServiceIds = new Set(getActiveServiceIds());
  const stopTimes = await Promise.all(
    rows
      .filter(row => {
        const trip = tripById.get(row.trip_id);
        //console.log("row" + trip && activeServiceIds.has(trip.service_id))
        return trip && activeServiceIds.has(trip.service_id);
      })
      .map(async d => {
        const trip = tripById.get(d.trip_id);
        const delay = await getDelay(d.trip_id, feed);
        const finalStop = finalStopMap.get(d.trip_id);
        //console.log("d: "+d)
        return {
          routeId: trip.route_id,
          headsign: trip.trip_headsign,
          timeToDep: czas(d.departure_time, currentTime, delay),
          depTime: normTime(calcTime(d.departure_time, delay)),
          compTime: calcTime(d.departure_time, delay),
          rawTime: d.departure_time,
          delay: delay,
          arrTime: finalStop
            ? normTime(calcTime(finalStop.arrivalTime, delay))
            : "--:--:--"   // brak danych o ostatnim przystanku
        };
      })
  );
  return stopTimes
    .sort((a, b) => a.compTime.localeCompare(b.compTime))
    .filter(dep => dep.compTime > currentTime)
    .slice(0, qty);
};



module.exports = {
  showDepartures,
  buildTrackedTrips,
  getDelay,
  getActiveServiceIds
};
