//const { createElement } = require("react");

const STORAGE_KEY = "mpkState";
let chosenProfile = 0;
let state = loadState();
if (!state) state = defaultState();
// odrzuć stare wpisy w poprzednim formacie (bez listy linii)
state.profiles = (state.profiles || []).filter(p => Array.isArray(p.lines));

// "Luboń/Unijna" -> "Unijna"
function stopSuggestion(stopName) {
  return stopName.slice(stopName.indexOf("/") + 1);
}

function reduceTextSize(element, reducePercent = 5, minSizeEm = 1) {
  element.style.whiteSpace = 'nowrap';
  element.style.fontSize = '';
  let currentSize = parseFloat(window.getComputedStyle(element).fontSize);

  while (element.scrollWidth > element.clientWidth && currentSize > minSizeEm) {
    currentSize *= (1 - reducePercent / 100);
    element.style.fontSize = `${currentSize}em`;
  }
}

// profile zapisane wcześniej nie mają własnej nazwy: bierzemy nazwę przystanku
state.profiles.forEach(p => { if (!p.displayName) p.displayName = stopSuggestion(p.name); });

const svgBusStop =`
<path stroke="none" d="M0 0h24v24H0z" fill="none" />
	<path d="M3 4a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -4" />
	<path d="M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" />
	<path d="M10 5h7c2.761 0 5 3.134 5 7v5h-2" />
	<path d="M16 17h-8" />
	<path d="M16 5l1.5 7h4.5" />
	<path d="M9.5 10h7.5" />
	<path d="M12 5v5" />
	<path d="M5 9v11" />
`
const svgPencil = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-pencil">
	<path stroke="none" d="M0 0h24v24H0z" fill="none" />
	<path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" />
	<path d="M13.5 6.5l4 4" />
</svg>`
const svgTrash =`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-trash"><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M4 7l16 0" /><path d="M10 11l0 6" /><path d="M14 11l0 6" /><path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" /><path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" /></svg>`
const svgArrowNarrowRight =`
<path stroke="none" d="M0 0h24v24H0z" fill="none" />
	<path d="M5 12l14 0" />
	<path d="M15 16l4 -4" />
	<path d="M15 8l4 4" />`
const svgBus = `
  <g>
    <path d="M503.467,153.6H25.6c-4.71,0-8.533,3.823-8.533,8.533v90.334L2.5,267.034c-1.604,1.596-2.5,3.772-2.5,6.033V332.8
        c0,4.71,3.823,8.533,8.533,8.533h115.678c5.922,10.155,16.811,17.067,29.389,17.067c12.578,0,23.467-6.912,29.389-17.067H354.62
        c5.922,10.155,16.811,17.067,29.389,17.067c12.826,0,23.885-7.194,29.713-17.673l91.273-16.597
        c4.053-0.742,7.006-4.275,7.006-8.397v-153.6C512,157.423,508.177,153.6,503.467,153.6z M153.6,341.333
        c-9.412,0-17.067-7.654-17.067-17.067S144.188,307.2,153.6,307.2c9.412,0,17.067,7.654,17.067,17.067
        S163.012,341.333,153.6,341.333z M384,341.333c-9.412,0-17.067-7.654-17.067-17.067S374.588,307.2,384,307.2
        c9.412,0,17.067,7.654,17.067,17.067S393.412,341.333,384,341.333z M494.933,238.933H409.6V204.8h85.333V238.933z
        M494.933,187.733h-435.2c-4.71,0-8.533,3.823-8.533,8.533v93.867c0,4.71,3.823,8.533,8.533,8.533H102.4
        c4.71,0,8.533-3.823,8.533-8.533V256h384v17.067H486.4c-4.71,0-8.533,3.823-8.533,8.533c0,4.71,3.823,8.533,8.533,8.533h8.533
        v18.483l-76.971,13.995c-0.888-18.039-15.71-32.478-33.963-32.478c-18.825,0-34.133,15.309-34.133,34.133H187.733
        c0-18.825-15.309-34.133-34.133-34.133c-18.825,0-34.133,15.309-34.133,34.133h-102.4V307.2H25.6c4.71,0,8.533-3.823,8.533-8.533
        c0-4.71-3.823-8.533-8.533-8.533h-8.533v-13.534l14.566-14.566c1.604-1.596,2.5-3.772,2.5-6.033v-85.333h460.8V187.733z
        M392.533,204.8v34.133H307.2V204.8H392.533z M290.133,204.8v34.133H204.8V204.8H290.133z M187.733,204.8v34.133h-76.8V204.8
        H187.733z M93.867,204.8v76.8h-25.6v-76.8H93.867z"/>
  </g>`;
  
const svgTram = `
  <g>
    <path d="M502.927,282.862l-21.273-56.727h4.753c4.719,0,8.533-3.823,8.533-8.533s-3.814-8.533-8.533-8.533h-16.87
      c-0.136,0-0.264,0-0.401,0h-42.468h-8.533c0-4.71-3.814-8.533-8.533-8.533h-27.63l33.091-27.578
      c1.945-1.621,3.063-4.019,3.063-6.553c0-2.534-1.126-4.932-3.063-6.553l-51.197-42.665c-3.166-2.645-7.765-2.645-10.931,0
      l-51.197,42.665c-1.937,1.621-3.063,4.019-3.063,6.553c0,2.534,1.126,4.932,3.063,6.553l33.099,27.578h-27.63
      c-4.719,0-8.533,3.823-8.533,8.533h-85.329c0-4.71-3.814-8.533-8.533-8.533h-27.63l33.091-27.578
      c1.945-1.621,3.063-4.019,3.063-6.553c0-2.534-1.126-4.932-3.063-6.553l-51.197-42.665c-3.166-2.645-7.765-2.645-10.931,0
      l-51.197,42.665c-1.937,1.621-3.063,4.019-3.063,6.553c0,2.534,1.126,4.932,3.063,6.553l33.099,27.578h-27.63
      c-4.719,0-8.533,3.823-8.533,8.533h-8.533h-59.73c-4.719,0-8.533,3.823-8.533,8.533s3.814,8.533,8.533,8.533h4.753l-20.94,55.848
      c-0.128,0.247-0.239,0.503-0.341,0.768c-9.983,25.462-11.724,43.117-5.333,53.954c4.386,7.432,10.888,8.644,12.151,8.815
      c0.367,0.051,0.802,0.077,1.178,0.077h25.599c0,18.824,15.308,34.132,34.132,34.132s34.132-15.308,34.132-34.132h25.599
      c0,18.824,15.308,34.132,34.132,34.132c18.824,0,34.132-15.308,34.132-34.132h102.395c0,18.824,15.308,34.132,34.132,34.132
      s34.132-15.308,34.132-34.132h25.599c0,18.824,15.308,34.132,34.132,34.132s34.132-15.308,34.132-34.132h25.599
      c0.375,0,0.751-0.026,1.126-0.077c1.254-0.171,7.765-1.382,12.151-8.815C514.6,325.86,512.859,308.214,502.927,282.862z
      M48.61,226.136h28.218v59.73H26.202L48.61,226.136z M18.761,328.531c-1.442-1.587-3.379-8.635,1.485-25.599h56.573v25.599H18.761
      z M76.819,362.662c-9.412,0-17.066-7.654-17.066-17.066h34.132C93.885,355.008,86.231,362.662,76.819,362.662z M119.484,328.531
      H93.885V226.136h25.599V328.531z M320.545,166.405l37.86-31.555l37.869,31.555l-37.869,31.555L320.545,166.405z M221.879,226.136
      h68.263v59.73h-68.263V226.136z M204.813,226.136v59.73H136.55v-59.73H204.813z M115.755,166.405l37.86-31.555l37.869,31.555
      l-37.861,31.555L115.755,166.405z M170.681,362.662c-9.412,0-17.066-7.654-17.066-17.066h34.132
      C187.747,355.008,180.093,362.662,170.681,362.662z M341.339,362.662c-9.412,0-17.066-7.654-17.066-17.066h34.132
      C358.405,355.008,350.751,362.662,341.339,362.662z M375.471,328.531H136.55v-25.599h238.921V328.531z M375.471,285.866h-68.263
      v-59.73h68.263V285.866z M435.21,226.136h28.218l22.399,59.73H435.21V226.136z M392.537,328.531V226.136h25.599v102.395H392.537z
      M435.201,362.662c-9.412,0-17.066-7.654-17.066-17.066h34.132C452.267,355.008,444.613,362.662,435.201,362.662z
      M493.208,328.531h-58.007v-25.599h56.513C496.587,319.895,494.642,326.943,493.208,328.531z"/>
  </g>
  <g>
    <path d="M503.465,379.728h-68.263h-93.862H170.681H76.819H8.556c-4.719,0-8.533,3.823-8.533,8.533c0,4.71,3.814,8.533,8.533,8.533
      h494.909c4.719,0,8.533-3.823,8.533-8.533S508.183,379.728,503.465,379.728z"/>
  </g>`;

let insertSvg = (line) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 512 512");
  svg.innerHTML = (line / 100 >= 1) ? svgBus : svgTram;
  return svg;
};


function defaultState() {
  return { version: 1, activeId: null, profiles: [] };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error("Błąd odczytu stanu:", err);
    return null;
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error("Błąd zapisu stanu:", err);
  }
}



let profilesData = [];

const departuresList = document.querySelector("#departuresList");
const showMoreBtn = document.querySelector("#showMore");
let extraScreens = 0;          // ile razy użytkownik kliknął "Pokaż więcej"
let lastRenderedProfile = "";  // do zerowania "Pokaż więcej" przy zmianie profilu



async function loadProfiles() {
  if (state.profiles.length === 0) {
    profilesData = [];
    renderDepartures();
    return;
  }

  const sent = state.profiles.slice();   // profile, o które pytamy (kolejność = kolejność odpowiedzi)

  try {
    const response = await fetch("/api/departures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profiles: sent.map(p => ({ name: p.name, lines: p.lines }))
      })
    });
    if (!response.ok) throw new Error(`Błąd HTTP: ${response.status}`);

    const data = await response.json();
    console.log(data)
    profilesData = data.map((p, i) => ({ ...p, displayName: sent[i]?.displayName }));
    renderDepartures();
  } catch (err) {
    console.error("Błąd funkcji loadProfiles:", err);
  }
}

function renderDepartures() {
  const container = departuresList;
  const header = document.querySelector(".showNavBar h1");

  container.innerHTML = "";

  if (chosenProfile >= profilesData.length) chosenProfile = 0;

  const profile = profilesData[chosenProfile];
  if (!profile) {
    header.textContent = "Brak przystanków";
    showMoreBtn.hidden = true;
    return;
  }

  const profileKey = `${profile.profileName}|${profile.displayName}`;
  if (profileKey !== lastRenderedProfile) {
    extraScreens = 0;
    lastRenderedProfile = profileKey;
  }
  header.textContent = profile.displayName || stopSuggestion(profile.profileName);
  reduceTextSize(header)

  const departures = profile.departures;

  const timeToDep = (timeToDep, depTime) => {
    if (!settings.timeMinutes) return depTime.slice(0,-3);
    if (Number(timeToDep) > 59) return ">1godz";
    if (Number(timeToDep) === 0) return "Odjazd";
    return `${timeToDep}min`;
  };

  const delayInfo = (delay) => {
    const delayMins = Math.floor(Number(delay) / 60);
    return delayMins == 0
      ? { text: "Na czas", delayed: false }
      : { text: `Opóźnienie: ${delayMins} min`, delayed: true };
  };

  departures.forEach(dep => {
    const svg = (dep.routeId / 100 >= 1) ? svgBus : svgTram;
    const card = document.createElement("div");
    card.className = "departureCard";
    // szablon bez danych z serwera; teksty wstawiamy niżej przez textContent (bez ryzyka wstrzyknięcia HTML)
    card.innerHTML = `
      <div class="upperRow">
        <span class="line"></span>
        <span class="endStop"></span>
        <span class="timeToDep"></span>
      </div>
      <div class="lowerRow">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${svg}</svg>
        <span class="depArrTime">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-arrow-narrow-right">${svgArrowNarrowRight}</svg>
        </span>
        <span class="status"></span>
      </div>
    `;

    const info = delayInfo(dep.delay);
    card.querySelector(".line").textContent = dep.routeId;
    card.querySelector(".endStop").textContent = dep.headsign;
    card.querySelector(".timeToDep").textContent = timeToDep(dep.timeToDep, dep.depTime);

    const depArr = card.querySelector(".depArrTime");
    depArr.prepend(`${dep.depTime.slice(0,-3)} `);
    depArr.append(` ${dep.arrTime.slice(0,-3)}`);

    const status = card.querySelector(".status");
    status.textContent = info.text;
    status.classList.toggle("delayed", info.delayed);

    //<hr>
    //<span>TEST: tmToDep: ${dep.timeToDep} | depTm: ${dep.depTime} | cmpTm: ${dep.compTime} | rwTm: ${dep.rawTime} | dly: ${dep.delay} | arrTm: ${dep.arrTime} </span>
      
    container.appendChild(card);
  });

  fitDepartures();
}

// ile kart o stałej wysokości zmieści się w dostępnym miejscu
function countFit(firstTop, pitch, cardHeight, limit) {
  if (pitch <= 0) return 0;
  const gap = pitch - cardHeight;
  return Math.floor((limit - firstTop + gap) / pitch);
}

// pokazuje tyle kart, ile mieści się na ekranie (plus te dołożone przyciskiem "Pokaż więcej")
function fitDepartures() {
  const cards = [...departuresList.querySelectorAll(".departureCard")];
  const total = cards.length;

  cards.forEach(c => c.hidden = false);   // pomiar robimy na wszystkich kartach
  showMoreBtn.hidden = true;
  if (total === 0) return;

  const first = cards[0].getBoundingClientRect();
  if (first.height === 0) return;         // zakładka ukryta, nie da się zmierzyć

  const pitch = total > 1 ? cards[1].getBoundingClientRect().top - first.top : first.height;
  const firstTop = first.top + window.scrollY;
  const footerHeight = settings.hideNavBar ? 0 : footer.offsetHeight;
  const limit = window.innerHeight - footerHeight;

  let perScreen = countFit(firstTop, pitch, first.height, limit);

  if (perScreen < total) {
    // nie wszystko się mieści: zostaw miejsce na przycisk
    showMoreBtn.hidden = false;
    const btnStyle = getComputedStyle(showMoreBtn);
    const btnHeight = showMoreBtn.getBoundingClientRect().height
      + (parseFloat(btnStyle.marginTop) || 0)
      + (parseFloat(btnStyle.marginBottom) || 0);
    perScreen = countFit(firstTop, pitch, first.height, limit - btnHeight);
  }
  perScreen = Math.max(1, perScreen);

  const visible = Math.min(total, perScreen * (1 + extraScreens));
  cards.forEach((c, i) => c.hidden = i >= visible);
  showMoreBtn.hidden = visible >= total;
}

showMoreBtn.addEventListener("click", () => {
  extraScreens++;
  fitDepartures();
});

// ponowne dopasowanie po zmianie rozmiaru okna i po załadowaniu czcionek
let fitTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(fitDepartures, 150);
});
if (document.fonts) document.fonts.ready.then(fitDepartures);

function loadCurTime() {
  const currentDate = new Date();

  const h = String(currentDate.getHours()).padStart(2, "0");
  const m = String(currentDate.getMinutes()).padStart(2, "0");
  const s = currentDate.getSeconds();

  const timeHeader = document.querySelector(".time h1");

  if (timeHeader) {
    const colonClass = s % 2 === 0 ? "hidden-colon" : "";

    timeHeader.innerHTML = `${h}<span class="${colonClass}">:</span>${m}`;
  }
}


const body = document.querySelector("body");
const btnLeft = document.querySelector("button.left");
const btnRight = document.querySelector("button.right");
const btnCfg = document.querySelector("button.config")



btnLeft.addEventListener("click", () => {
  if (!profilesData.length) return;
  chosenProfile = (chosenProfile - 1 + profilesData.length) % profilesData.length;
  extraScreens = 0;
  renderDepartures();
});

btnRight.addEventListener("click", () => {
  if (!profilesData.length) return;
  chosenProfile = (chosenProfile + 1) % profilesData.length;
  extraScreens = 0;
  renderDepartures();
});






let stopNamesSet = new Set();

async function loadStopNames() {
  try {
    const response = await fetch("/api/stops");
    if (!response.ok) throw new Error(`Błąd HTTP: ${response.status}`);

    const names = await response.json();
    stopNamesSet = new Set(names);
    const datalist = document.querySelector("#stopNamesList");

    names.forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      datalist.appendChild(option);
    });
  } catch (err) {
    console.error("Błąd funkcji loadStopNames:", err);
  }
}

async function loadRoutes(stopName) {
  const routeListDiv = document.querySelector("#destinationGroups");
  routeListDiv.innerHTML = "";

  if (!stopName) return;

  try {
    const response = await fetch(`/api/stops/routes?name=${encodeURIComponent(stopName)}`);
    if (!response.ok) throw new Error(`Błąd HTTP: ${response.status}`);

    const lines = await response.json();

    lines.forEach(l => {
      const linesBlock = document.createElement("div");
      linesBlock.className = "linesBlock";
      linesBlock.dataset.line = l.line;

      const lineBlock = document.createElement("div");
      lineBlock.className = "line-block";
      lineBlock.dataset.line = l.line;

      const routesBlock = document.createElement("div");
      routesBlock.className = "routes-block";
      routesBlock.dataset.line = l.line;

      const lineLabel = document.createElement("label");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";

      const svg = insertSvg(l.line);
      
      l.headsigns.forEach(headsign => {
        const routeLabel = document.createElement("label");

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = headsign;

        routeLabel.appendChild(checkbox);
        routeLabel.append(` ${headsign}`);
        routesBlock.appendChild(routeLabel)
      })
      lineLabel.appendChild(checkbox);
      lineLabel.appendChild(svg)
      lineLabel.append(`${l.line}`);
      lineBlock.appendChild(lineLabel);
      linesBlock.appendChild(lineBlock);
      linesBlock.appendChild(routesBlock);
      routeListDiv.appendChild(linesBlock);
    });
  } catch (err) {
    console.error("Błąd funkcji loadRoutes:", err);
  }
}

const tabBtns = document.querySelectorAll('button.changeTab')
const tabs = document.querySelectorAll('div.tab')
tabBtns.forEach(btn => {
  btn.addEventListener("click",()=>{
    tabs.forEach(tab => {
      tab.style.display = "none";
      if (tab.id == btn.id) tab.style.display = "flex";
    })
    if (btn.id === "schedule") fitDepartures();   // ukryta zakładka nie dawała się zmierzyć

  })
});


const newStopBtn = document.querySelector("div.stopCard button.newStop")
const dialog = document.querySelector("dialog")

const inputStopName = dialog.querySelector("input#startStopInput")

const dialogSaveBtn = dialog.querySelector("button#saveStop")
const dialogCancelBtn = dialog.querySelector("button#cancel")

let editingId = null;   // id edytowanego profilu, null = tryb dodawania

const profileNameLabel = dialog.querySelector("#typeProfileNameLabel");
const inputProfileName = dialog.querySelector("input#typeProfileName");
const finalLinesSpan = dialog.querySelector("span.finalLines");
const DEFAULT_PROFILE_PLACEHOLDER = "Np. Dom, Praca";

// pole nazwy profilu pokazujemy dopiero po wybraniu przystanku
function setProfileNameVisible(visible) {
  profileNameLabel.hidden = !visible;
  inputProfileName.hidden = !visible;
}

// "Wybrane linie: ..." pokazujemy dopiero, gdy jest co pokazać
function updateFinalLines() {
  const lines = collectLines().map(l => l.line);
  finalLinesSpan.textContent = `Wybrane linie: ${lines.join(", ")}`;
  finalLinesSpan.hidden = lines.length === 0;
}
let oldStopName;
inputStopName.addEventListener("change", async () => {
  const stopName = inputStopName.value;
  const known = stopNamesSet.has(stopName);
  console.log("wywolano")
  setProfileNameVisible(known);
  inputProfileName.placeholder = known ? stopSuggestion(stopName) : DEFAULT_PROFILE_PLACEHOLDER;
  if(inputProfileName.value == "" || inputProfileName.value == oldStopName) inputProfileName.value=stopName
  if(inputProfileName.value.length>16) {inputProfileName.value = "";inputProfileName.placeholder="Wprowadź nazwę profilu (maks 16 znaków)"}
  oldStopName = stopName
  await loadRoutes(known ? stopName : "");   // pusta nazwa czyści listę linii
  updateFinalLines();
});

// zaznaczanie linii i kierunków na bieżąco odświeża "Wybrane linie"
document.querySelector("#destinationGroups").addEventListener("change", updateFinalLines);

newStopBtn.addEventListener("click",() => {
  dialog.showModal();
})

// odtwarza zapisane zaznaczenia kierunków po narysowaniu linii z serwera
function applySavedSelection(profile) {
  document.querySelectorAll("#destinationGroups .linesBlock").forEach(block => {
    const saved = (profile.lines || []).find(l => l.line === block.dataset.line);

    block.querySelector(".line-block input").checked = !!saved;

    block.querySelectorAll(".routes-block input").forEach(cb => {
      cb.checked = saved ? saved.headsigns.includes(cb.value) : false;
    });
  });
}

// zbiera zaznaczone linie i kierunki z dialogu
function collectLines() {
  const lines = [];

  document.querySelectorAll("#destinationGroups .linesBlock").forEach(block => {
    const lineChecked = block.querySelector(".line-block input").checked;
    if (!lineChecked) return;

    const headsigns = [...block.querySelectorAll(".routes-block input:checked")].map(cb => cb.value);
    if (headsigns.length) {
      lines.push({ line: block.dataset.line, headsigns });
    }
  });

  return lines;
}

async function openEditDialog(profile) {
  editingId = profile.id;
  inputStopName.value = profile.name;
  inputProfileName.value = profile.displayName || stopSuggestion(profile.name);
  inputProfileName.placeholder = stopSuggestion(profile.name);
  setProfileNameVisible(true);

  await loadRoutes(profile.name);   // narysuj wszystkie linie i kierunki z serwera
  applySavedSelection(profile);     // odznacz to, czego użytkownik wcześniej nie wybrał
  updateFinalLines();

  dialog.showModal();
}

dialogSaveBtn.addEventListener("click", () => {
  const stopName = inputStopName.value;
  const lines = collectLines();
  const displayName = inputProfileName.value.trim() || stopSuggestion(stopName);
  

  if (!stopName || lines.length === 0) return;   // nic do zapisania

  if (editingId) {
    const profile = state.profiles.find(p => p.id === editingId);
    if (profile) {
      profile.name = stopName;
      profile.displayName = displayName;
      profile.lines = lines;
    }
  } else {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    state.profiles.push({ id, name: stopName, displayName, lines });
    if (!state.activeId) state.activeId = id;
  }

  saveState(state);
  renderStopCards();
  loadProfiles();
  dialog.close();
});

dialogCancelBtn.addEventListener("click",()=>{
  dialog.close();
})

// czyści dialog przy każdym zamknięciu (Zapisz, Anuluj, Esc)
dialog.addEventListener("close", () => {
  editingId = null;
  inputStopName.value = "";
  inputProfileName.value = "";
  inputProfileName.placeholder = DEFAULT_PROFILE_PLACEHOLDER;
  setProfileNameVisible(false);
  document.querySelector("#destinationGroups").innerHTML = "";
  updateFinalLines();
});

function renderStopCards() {
  const newCard = newStopBtn.closest(".stopCard");
  const container = newCard.parentElement;

  // usuń stare karty profili (karta "Nowy" nie ma data-id, więc zostaje)
  container.querySelectorAll(".stopCard[data-id]").forEach(card => card.remove());

  state.profiles.forEach(profile => {
    const card = document.createElement("div");
    card.className = "stopCard";
    card.dataset.id = profile.id;
    card.innerHTML = `
      <div class="upper">
        <span class="stopName"></span>
      </div>
      <div class="center">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-bus-stop">${svgBusStop}</svg>
      </div>
      <div class="lower">
        <button class="editStopCard">
          ${svgPencil}
        </button>
        <button class="deleteStopCard">
          ${svgTrash}
        </button>
      </div>
    `;

    card.querySelector(".stopName").textContent = profile.displayName || stopSuggestion(profile.name);
    //card.querySelector(".lines").textContent = (profile.lines || []).map(l => l.line).join(", ");

    card.querySelector(".editStopCard").addEventListener("click", () => {
      openEditDialog(profile);
    });

    card.querySelector(".deleteStopCard").addEventListener("click", () => {
      if (!confirm(`Usunąć przystanek "${profile.displayName || profile.name}"?`)) return;

      state.profiles = state.profiles.filter(p => p.id !== profile.id);

      // jeśli usunięty był aktywny, przełącz na pierwszy z pozostałych (albo null)
      if (state.activeId === profile.id) {
        state.activeId = state.profiles.length ? state.profiles[0].id : null;
      }

      saveState(state);
      renderStopCards();
      loadProfiles();
    });

    container.insertBefore(card, newCard);
  });
}


// ===== USTAWIENIA =====
const SETTINGS_KEY = "mpkSettings";

const defaultSettings = {
  hideNavBar: false,
  timeMinutes: true,    // true = minuty do odjazdu, false = godzina odjazdu
  darkMode: false,
  hideShadows: false,
  hideDetails: false
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const saved = (raw && JSON.parse(raw)) || {};

    // bierzemy tylko znane klucze z wartością logiczną (stare lub zepsute wpisy są pomijane)
    const result = { ...defaultSettings };
    Object.keys(defaultSettings).forEach(key => {
      if (typeof saved[key] === "boolean") result[key] = saved[key];
    });
    return result;
  } catch (err) {
    console.error("Błąd odczytu ustawień:", err);
    return { ...defaultSettings };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("Błąd zapisu ustawień:", err);
  }
}

let settings = loadSettings();

// ustawienie -> checkbox w zakładce
const settingInputs = {
  hideNavBar:  document.querySelector("input#hideNavBar"),
  timeMinutes: document.querySelector("input#changeTimeStyle"),
  darkMode:    document.querySelector("input#changeDarkMode"),
  hideShadows: document.querySelector("input#hideShadows"),
  hideDetails: document.querySelector("input#hideDetails")
};

// motyw trzeba ustawić od razu; pozostałe ustawienia (pasek, cienie, szczegóły)
// działają przez CSS na podstawie stanu checkboxów
body.classList.toggle("dark-mode", settings.darkMode);

Object.entries(settingInputs).forEach(([key, input]) => {
  input.checked = settings[key];

  input.addEventListener("change", () => {
    settings[key] = input.checked;
    saveSettings();

    if (key === "darkMode") body.classList.toggle("dark-mode", input.checked);
    if (key === "timeMinutes") renderDepartures();
    if (key === "hideNavBar") hideNav();
    if (key === "hideDetails" || key === "hideNavBar") fitDepartures();   // zmieniają dostępne miejsce
  });
});

// ===== WYSUWANY PASEK NAWIGACJI =====
// przy ukrytym pasku klik w nazwę przystanku wysuwa go; znika po 5 s od ostatniej aktywności na nim
const footer = document.querySelector("footer");
let navTimer = null;

function resetNavTimer() {
  clearTimeout(navTimer);
  navTimer = setTimeout(hideNav, 5000);
}

function showNav() {
  body.classList.add("show-nav");
  resetNavTimer();
}

function hideNav() {
  body.classList.remove("show-nav");
  clearTimeout(navTimer);
}

document.querySelector("button.showNavBar").addEventListener("click", () => {
  if (!settings.hideNavBar) return;
  if (body.classList.contains("show-nav")) hideNav();
  else showNav();
});

// każda aktywność na pasku (dotyk, ruch myszy, fokus z klawiatury) odnawia 5 s
["pointerdown", "pointermove", "focusin"].forEach(eventName => {
  footer.addEventListener(eventName, () => {
    if (body.classList.contains("show-nav")) resetNavTimer();
  });
});




// start
renderStopCards();
loadProfiles();
loadCurTime();
loadStopNames();

// zegar co sekundę
setInterval(loadCurTime, 1000);

setInterval(loadProfiles, 30000);