/* KambalConnect — Frontend Application Logic (Zero-build ES6 SPA) */

const API_BASE = ((window.KAMBAL_CONFIG && window.KAMBAL_CONFIG.API_BASE_URL) || "").replace(/\/$/, "");

const SAMPLE_MESSAGES = [
  {
    label: "Hinglish · Old Delhi",
    text: "Old Delhi station gate 2 ke paas 15 logon ko kambal aur garam chai chahiye, bahut thand hai",
  },
  {
    label: "Hinglish · Lucknow",
    text: "Charbagh Lucknow station ke bahar 12 buzurg log bina rajai ke baithe hain, urgent rain basera madad chahiye!",
  },
  {
    label: "English · Jaipur",
    text: "Outside SMS Hospital gate Jaipur, 20 patient attendants and kids urgently need woollen jackets and hot dinner tonight.",
  },
  {
    label: "हिंदी · Patna",
    text: "पटना जंक्शन महावीर मंदिर के पास 10 लोगों को तुरंत कंबल और गरम खाने की जरूरत है।",
  },
];

const state = {
  activeTab: "map",
  cities: [],
  needs: [],
  shelters: [],
  pledges: [],
  stats: null,
  health: null,
  filterCity: "all",
  filterUrgency: "all",
  filterSearch: "",
  showShelters: true,
  showHeatZones: true,
  map: null,
  baseLayerGroup: null,
  basemapStyle: "satellite",
  zonesLayer: null,
  markersLayer: null,
  userMarker: null,
  userAccuracyCircle: null,
  userLocation: null,
  routeMap: null,
  routeBaseGroup: null,
  routeBasemapStyle: "roadmap",
  routeLayer: null,
  planStart: null,
  planCustomStops: [],
  lastWhatsappBrief: "",
};

const INDIA_BOUNDS = [
  [5.0, 64.0],
  [38.5, 100.0],
];

const CITY_COLD_TEMPS = {
  "Amritsar": { temp: 4, lat: 31.634, lng: 74.8723 },
  "Delhi NCR": { temp: 6, lat: 28.6415, lng: 77.2197 },
  "Kanpur": { temp: 6, lat: 26.4499, lng: 80.3319 },
  "Lucknow": { temp: 7, lat: 26.8467, lng: 80.9462 },
  "Jaipur": { temp: 7, lat: 26.9124, lng: 75.7873 },
  "Patna": { temp: 8, lat: 25.6093, lng: 85.1376 },
};

const BASEMAPS = {
  satellite: {
    layers: [
      {
        url: "https://{s}.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}",
        options: {
          subdomains: ["mt0", "mt1", "mt2", "mt3"],
          attribution: "Map data &copy; Google",
          maxNativeZoom: 20,
          maxZoom: 21,
          minZoom: 4,
          noWrap: true,
        },
      },
    ],
  },
  roadmap: {
    layers: [
      {
        url: "https://{s}.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}",
        options: {
          subdomains: ["mt0", "mt1", "mt2", "mt3"],
          attribution: "Map data &copy; Google",
          maxNativeZoom: 20,
          maxZoom: 21,
          minZoom: 4,
          noWrap: true,
        },
      },
    ],
  },
  terrain: {
    layers: [
      {
        url: "https://{s}.google.com/vt/lyrs=p&hl=en&x={x}&y={y}&z={z}",
        options: {
          subdomains: ["mt0", "mt1", "mt2", "mt3"],
          attribution: "Map data &copy; Google",
          maxNativeZoom: 18,
          maxZoom: 21,
          minZoom: 4,
          noWrap: true,
        },
      },
    ],
  },
  dark: {
    layers: [
      {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        options: {
          attribution: "Tiles &copy; Esri &mdash; Dark Gray Canvas",
          maxNativeZoom: 15,
          maxZoom: 21,
          minZoom: 4,
          noWrap: true,
        },
      },
      {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
        options: {
          maxNativeZoom: 15,
          maxZoom: 21,
          minZoom: 4,
          noWrap: true,
          opacity: 0.95,
        },
      },
    ],
  },
};

// -------------------- Utilities --------------------

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function fetchJson(path, options = {}) {
  const res = await fetch(apiUrl(path), {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch (_) {
      // keep default message
    }
    throw new Error(detail);
  }
  return res.json();
}

function timeAgo(iso) {
  if (!iso) return "just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  const styles = {
    success: "bg-emerald-600 text-white",
    error: "bg-red-600 text-white",
    info: "bg-slate-900 text-white",
  };
  const el = document.createElement("div");
  el.className = `toast-enter px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-semibold flex items-center gap-2 ${styles[type] || styles.info}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function urgencyBadge(urgency) {
  const map = {
    critical: "bg-red-100 text-red-700 border-red-200",
    high: "bg-amber-100 text-amber-800 border-amber-200",
    normal: "bg-sky-100 text-sky-800 border-sky-200",
  };
  const cls = map[urgency] || map.normal;
  return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${cls}">${escapeHtml(urgency)}</span>`;
}

function statusBadge(status) {
  const map = {
    open: "bg-rose-50 text-rose-700 border-rose-200",
    partial: "bg-amber-50 text-amber-700 border-amber-200",
    claimed: "bg-indigo-50 text-indigo-700 border-indigo-200",
    fulfilled: "bg-emerald-50 text-emerald-700 border-emerald-200",
    pledged: "bg-indigo-50 text-indigo-700 border-indigo-200",
    delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  const labels = {
    open: "Unclaimed",
    partial: "Partially Covered",
    claimed: "Claimed",
    fulfilled: "Delivered",
    pledged: "In Transit",
    delivered: "Delivered",
  };
  const cls = map[status] || "bg-slate-100 text-slate-600 border-slate-200";
  return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${cls}">${labels[status] || escapeHtml(status)}</span>`;
}

// -------------------- Navigation --------------------

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab-panel").forEach((el) => el.classList.add("hidden"));
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-tab").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("nav-tab-active", active);
    btn.classList.toggle("text-white", active);
  });

  if (tabName === "map" && state.map) {
    setTimeout(() => state.map.invalidateSize(), 60);
  }
  if (tabName === "planner" && state.routeMap) {
    setTimeout(() => state.routeMap.invalidateSize(), 60);
  }
  if (tabName === "shelters") renderShelters();
  if (tabName === "impact") renderImpactTab();
  refreshIcons();
}

// -------------------- Data Loading --------------------

async function refreshAll() {
  try {
    const [health, cities, needs, shelters, pledges, stats] = await Promise.all([
      fetchJson("/api/health"),
      fetchJson("/api/cities"),
      fetchJson("/api/needs"),
      fetchJson("/api/shelters"),
      fetchJson("/api/pledges"),
      fetchJson("/api/stats"),
    ]);
    state.health = health;
    state.cities = cities;
    state.needs = needs;
    state.shelters = shelters;
    state.pledges = pledges;
    state.stats = stats;

    renderBackendBadge();
    renderStatsStrip();
    populateCitySelectors();
    renderCityFilterPills();
    renderNeedsList();
    renderMapMarkers();
    if (state.activeTab === "shelters") renderShelters();
    if (state.activeTab === "impact") renderImpactTab();
  } catch (err) {
    console.error(err);
    showToast(`Could not reach API: ${err.message}`, "error");
    const lbl = document.getElementById("backend-label");
    if (lbl) lbl.textContent = "API Offline";
    const dot = document.getElementById("backend-dot");
    if (dot) dot.className = "w-2 h-2 rounded-full bg-red-500";
  }
}

function renderBackendBadge() {
  const lbl = document.getElementById("backend-label");
  const dot = document.getElementById("backend-dot");
  if (!state.health || !lbl || !dot) return;

  if (state.health.mode === "aws-production") {
    lbl.textContent = "AWS Live · DynamoDB + Bedrock";
    dot.className = "w-2 h-2 rounded-full bg-emerald-400";
  } else {
    lbl.textContent = "Demo Mode · Local JSON";
    dot.className = "w-2 h-2 rounded-full bg-amber-400";
  }
}

function renderStatsStrip() {
  const s = state.stats;
  if (!s) return;
  document.getElementById("stat-critical").textContent = `${s.critical_open} alerts`;
  document.getElementById("stat-blankets").textContent = `${s.blankets_pledged_total} / ${s.blankets_needed_total}`;
  document.getElementById("stat-meals").textContent = `${s.meals_served_total} served`;
  document.getElementById("stat-beds").textContent = `${s.available_shelter_beds} / ${s.total_shelter_beds}`;
}

function populateCitySelectors() {
  const formCity = document.getElementById("form-city");
  const planCity = document.getElementById("plan-city");
  const shCity = document.getElementById("shelter-city-filter");

  if (formCity.options.length === 0) {
    state.cities.forEach((c) => {
      formCity.add(new Option(c.name, c.name));
      planCity.add(new Option(c.name, c.name));
      shCity.add(new Option(c.name, c.name));
    });
  }
}

function renderCityFilterPills() {
  const container = document.getElementById("city-filter-pills");
  const options = ["all", ...state.cities.map((c) => c.name)];
  container.innerHTML = options
    .map((city) => {
      const active = state.filterCity === city;
      const cls = active
        ? "bg-amber-500 text-slate-950 border-amber-500"
        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50";
      const label = city === "all" ? "All India" : city;
      return `<button onclick="selectCityFilter('${escapeHtml(city)}')" class="shrink-0 px-2.5 py-1 rounded-full border text-xs font-bold transition ${cls}">${escapeHtml(label)}</button>`;
    })
    .join("");
}

function selectCityFilter(city) {
  state.filterCity = city;
  renderCityFilterPills();
  renderNeedsList();
  renderMapMarkers();
  if (city === "all") {
    fitAllMarkers();
  } else {
    const c = state.cities.find((x) => x.name === city);
    if (c && state.map) state.map.flyTo([c.lat, c.lng], 12, { duration: 0.7 });
  }
}

function getFilteredNeeds() {
  const q = state.filterSearch.trim().toLowerCase();
  return state.needs.filter((n) => {
    if (state.filterCity !== "all" && n.city !== state.filterCity) return false;
    if (state.filterUrgency !== "all" && n.urgency !== state.filterUrgency) return false;
    if (q) {
      const hay = `${n.city} ${n.landmark} ${n.description} ${n.items_needed.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// -------------------- Map Initialization & Markers --------------------

function initMap() {
  state.map = L.map("relief-map", {
    zoomControl: true,
    minZoom: 4,
    maxZoom: 20,
    maxBounds: INDIA_BOUNDS,
    maxBoundsViscosity: 0.85,
  }).setView([27.8, 79.8], 6);

  state.baseLayerGroup = L.layerGroup().addTo(state.map);
  state.zonesLayer = L.layerGroup().addTo(state.map);
  state.markersLayer = L.layerGroup().addTo(state.map);

  L.control.scale({ imperial: false, position: "bottomright" }).addTo(state.map);
  setBasemap(state.basemapStyle);

  // Automatically re-measure map whenever Tailwind CDN or viewport resizes the container
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (state.map) state.map.invalidateSize({ animate: false });
    });
    const el = document.getElementById("relief-map");
    if (el) ro.observe(el);
  }
}

function setBasemap(style) {
  if (!state.map || !BASEMAPS[style] || !state.baseLayerGroup) return;
  state.basemapStyle = style;
  state.baseLayerGroup.clearLayers();
  BASEMAPS[style].layers.forEach((layerDef) => {
    L.tileLayer(layerDef.url, layerDef.options).addTo(state.baseLayerGroup);
  });

  // Update container background to match dark/satellite vs day basemaps
  const mapEl = document.getElementById("relief-map");
  if (mapEl) mapEl.style.background = style === "dark" || style === "satellite" ? "#0f172a" : "#e2e8f0";

  document.querySelectorAll(".basemap-btn").forEach((btn) => {
    const active = btn.dataset.basemap === style;
    btn.className = active
      ? "basemap-btn px-2.5 py-1 rounded-lg bg-slate-900 text-white transition"
      : "basemap-btn px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-100 transition";
  });
}

function renderUserLocationPin(lat, lng, accuracy = null, sourceLabel = "Your location") {
  if (state.userMarker) state.map.removeLayer(state.userMarker);
  if (state.userAccuracyCircle) state.map.removeLayer(state.userAccuracyCircle);

  state.userLocation = { lat, lng, label: sourceLabel };

  if (accuracy && accuracy > 30) {
    state.userAccuracyCircle = L.circle([lat, lng], {
      radius: Math.min(accuracy, 15000),
      color: "#2563eb",
      weight: 1.5,
      dashArray: "4,4",
      fillColor: "#3b82f6",
      fillOpacity: 0.12,
      interactive: false,
    }).addTo(state.map);
  }

  const accText = accuracy
    ? accuracy >= 1000
      ? `±${(accuracy / 1000).toFixed(1)} km (laptop Wi-Fi/IP — drag dot to fix)`
      : `±${Math.round(accuracy)} m`
    : "Exact pin (drag to adjust)";

  state.userMarker = L.marker([lat, lng], {
    draggable: true,
    icon: L.divIcon({
      className: "",
      html: `<div class="kc-user-dot"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    }),
    zIndexOffset: 900,
  })
    .bindTooltip(`${escapeHtml(sourceLabel)} · ${accText}`, {
      className: "kc-tooltip",
      direction: "top",
    })
    .on("dragend", (ev) => {
      const p = ev.target.getLatLng();
      renderUserLocationPin(p.lat, p.lng, null, "Your exact pin");
      showToast("Updated your exact location! Use it in Drive Planner.", "success");
    })
    .addTo(state.map);
}

function locateUserOnMap() {
  if (!navigator.geolocation) {
    showToast("GPS location is not supported in this browser.", "error");
    return;
  }
  showToast("Finding high-accuracy location…", "info");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      renderUserLocationPin(latitude, longitude, accuracy, "Your location");
      state.map.flyTo([latitude, longitude], accuracy > 1500 ? 12 : 14, { duration: 0.9 });
      if (accuracy && accuracy > 500) {
        showToast(
          `Approx location (±${(accuracy / 1000).toFixed(1)} km via Wi-Fi/IP). Drag the blue dot to your exact street!`,
          "info"
        );
      } else {
        showToast("Centered on your exact GPS location!", "success");
      }
    },
    () => showToast("Location permission denied — pick a city pill or search in Drive Planner.", "error"),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function makePinIcon(cls, text, size = 30) {
  return L.divIcon({
    className: "",
    html: `<div class="kc-pin ${cls}" style="width:${size}px;height:${size}px;">${text}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function renderColdZones() {
  if (!state.zonesLayer) return;
  state.zonesLayer.clearLayers();
  if (!state.showHeatZones) return;

  const citiesToDraw =
    state.filterCity === "all"
      ? Object.keys(CITY_COLD_TEMPS)
      : CITY_COLD_TEMPS[state.filterCity]
      ? [state.filterCity]
      : [];

  citiesToDraw.forEach((city) => {
    const info = CITY_COLD_TEMPS[city];
    const openCritical = state.needs.filter(
      (n) => n.city === city && n.urgency === "critical" && n.status !== "fulfilled"
    ).length;
    const color = openCritical > 0 ? "#ef4444" : info.temp <= 6 ? "#f59e0b" : "#38bdf8";
    const radius = openCritical > 0 ? 52000 : 38000;
    L.circle([info.lat, info.lng], {
      radius,
      color,
      weight: 1.5,
      dashArray: "5,5",
      fillColor: color,
      fillOpacity: 0.11,
      interactive: false,
    }).addTo(state.zonesLayer);
  });
}

function renderMapMarkers() {
  if (!state.markersLayer) return;
  state.markersLayer.clearLayers();
  renderColdZones();

  const needs = getFilteredNeeds();
  const summaryEl = document.getElementById("map-live-summary");
  if (summaryEl) {
    const openCrit = needs.filter((n) => n.urgency === "critical" && n.status !== "fulfilled").length;
    summaryEl.textContent = `${needs.length} alerts · ${openCrit} critical`;
  }

  // Render shelters underneath so urgent alert pins remain clearly visible on top
  if (state.showShelters) {
    const shelters =
      state.filterCity === "all"
        ? state.shelters
        : state.shelters.filter((s) => s.city === state.filterCity);

    shelters.forEach((s) => {
      const free = Math.max(0, s.capacity - s.occupied);
      const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
      const marker = L.marker([s.lat, s.lng], {
        icon: makePinIcon("kc-pin-shelter", "⌂", 26),
        zIndexOffset: -100,
      });
      marker.bindTooltip(`⌂ ${escapeHtml(s.name)} · ${free} beds free`, {
        className: "kc-tooltip",
        direction: "top",
        offset: [0, -12],
      });
      marker.bindPopup(`
        <div class="space-y-1.5">
          <div class="text-[10px] font-bold uppercase tracking-wide text-indigo-700">Rain Basera Shelter</div>
          <div class="font-extrabold text-slate-900 text-sm">${escapeHtml(s.name)}</div>
          <div class="text-[11px] text-slate-500">${escapeHtml(s.address)}</div>
          <div class="text-xs bg-indigo-50 border border-indigo-100 rounded-lg p-2 text-indigo-950">
            <div><strong>${free}</strong> beds free <span class="text-indigo-700/80">(${s.occupied}/${s.capacity} occupied)</span></div>
            <div>Blankets in stock: <strong>${s.blankets_stock}</strong> · Meals: <strong>${s.meals_available}</strong></div>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-[11px] font-mono text-slate-600">${escapeHtml(s.contact)}</span>
            <a href="${navUrl}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold">Navigate ↗</a>
          </div>
        </div>
      `);
      marker.addTo(state.markersLayer);
    });
  }

  needs.forEach((n) => {
    const isCovered = n.status === "claimed" || n.status === "fulfilled";
    const cls = isCovered
      ? "kc-pin-covered"
      : n.urgency === "critical"
      ? "kc-pin-critical"
      : n.urgency === "high"
      ? "kc-pin-high"
      : "kc-pin-normal";
    const zOffset = isCovered ? 50 : n.urgency === "critical" ? 500 : n.urgency === "high" ? 300 : 150;

    const remBlankets = Math.max(0, n.blankets_needed - n.blankets_pledged);
    const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${n.lat},${n.lng}`;
    const marker = L.marker([n.lat, n.lng], {
      icon: makePinIcon(cls, isCovered ? "✓" : `${n.people_count}`, 32),
      zIndexOffset: zOffset,
    });
    marker.bindTooltip(
      `${escapeHtml(n.landmark)} · ${n.people_count} ppl${remBlankets > 0 ? ` (${remBlankets} blankets left)` : " (covered)"}`,
      { className: "kc-tooltip", direction: "top", offset: [0, -14] }
    );

    const btnHtml =
      n.status === "fulfilled"
        ? `<div class="text-xs font-bold text-emerald-700 mt-1">✓ Verified Delivered</div>`
        : `<button onclick="openPledgeModal('${escapeHtml(n.id)}')" class="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition">I'm Covering This</button>`;

    marker.bindPopup(`
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">${urgencyBadge(n.urgency)} ${statusBadge(n.status)}</div>
        <div class="font-extrabold text-slate-900 text-sm leading-snug">${escapeHtml(n.landmark)}</div>
        <div class="text-[11px] font-semibold text-slate-500">${escapeHtml(n.city)} · ${n.people_count} people · ${timeAgo(n.created_at)}</div>
        <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(n.description)}</p>
        <div class="text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-100">
          <div>Blankets: <strong>${n.blankets_pledged}/${n.blankets_needed}</strong> ${remBlankets > 0 ? `<span class="text-red-600">(${remBlankets} left)</span>` : ""}</div>
          <div>Meals/Tea: <strong>${n.meals_pledged}/${n.meals_needed}</strong></div>
        </div>
        <div class="flex items-center gap-1.5 pt-1">
          ${btnHtml}
          <a href="${navUrl}" target="_blank" rel="noopener" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs shrink-0">Route ↗</a>
        </div>
      </div>
    `);
    marker.addTo(state.markersLayer);
  });
}

function fitAllMarkers() {
  if (!state.map || !state.markersLayer) return;
  state.map.invalidateSize({ animate: false });
  const size = state.map.getSize();
  if (!size || size.x < 100 || size.y < 100) {
    state.map.setView([27.8, 79.8], 6);
    return;
  }
  const bounds = L.latLngBounds([]);
  state.markersLayer.eachLayer((layer) => {
    if (layer.getLatLng) bounds.extend(layer.getLatLng());
  });
  if (bounds.isValid()) {
    state.map.fitBounds(bounds, { padding: [48, 48], minZoom: 5, maxZoom: 13 });
  } else {
    state.map.setView([27.8, 79.8], 6);
  }
}

function focusNeedOnMap(needId) {
  const n = state.needs.find((x) => x.id === needId);
  if (!n) return;
  switchTab("map");
  setTimeout(() => {
    state.map.flyTo([n.lat, n.lng], 14, { duration: 0.7 });
  }, 80);
}

// -------------------- Needs Feed --------------------

function renderNeedsList() {
  const list = document.getElementById("needs-list");
  const filtered = getFilteredNeeds();
  document.getElementById("needs-count-pill").textContent = filtered.length;

  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="text-center py-10 text-slate-400 text-sm">
        <p class="font-semibold text-slate-600">No matching alerts</p>
        <p class="text-xs mt-1">Try switching city filter or posting a new AI report.</p>
      </div>`;
    return;
  }

  list.innerHTML = filtered
    .map((n) => {
      const stripCls =
        n.status === "fulfilled" || n.status === "claimed"
          ? "border-l-emerald-500"
          : n.urgency === "critical"
          ? "border-l-red-600"
          : n.urgency === "high"
          ? "border-l-amber-500"
          : "border-l-sky-500";
      const pct = n.blankets_needed > 0 ? Math.min(100, Math.round((n.blankets_pledged / n.blankets_needed) * 100)) : 100;
      const barCls = pct >= 100 ? "bg-emerald-500" : pct > 0 ? "bg-amber-500" : "bg-red-500";
      const itemsTags = n.items_needed
        .slice(0, 4)
        .map((it) => `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold capitalize">${escapeHtml(it)}</span>`)
        .join("");

      return `
        <article class="alert-card border border-slate-200 border-l-4 ${stripCls} rounded-2xl p-3.5 bg-white space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${urgencyBadge(n.urgency)}
              ${statusBadge(n.status)}
            </div>
            <span class="text-[11px] text-slate-400 shrink-0">${timeAgo(n.created_at)}</span>
          </div>

          <div>
            <button onclick="focusNeedOnMap('${escapeHtml(n.id)}')" class="text-left font-bold text-slate-900 text-sm hover:text-amber-700 leading-snug">
              ${escapeHtml(n.landmark)}
            </button>
            <div class="text-[11px] text-slate-500 font-medium">${escapeHtml(n.city)} · <strong>${n.people_count}</strong> people affected</div>
          </div>

          <p class="text-xs text-slate-600 line-clamp-2 leading-relaxed">${escapeHtml(n.description)}</p>

          <div class="flex flex-wrap gap-1">${itemsTags}</div>

          <div class="pt-1">
            <div class="flex justify-between text-[10px] font-semibold text-slate-500 mb-1 tabular-nums">
              <span>Blankets ${n.blankets_pledged}/${n.blankets_needed}</span>
              <span>Meals ${n.meals_pledged}/${n.meals_needed}</span>
            </div>
            <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full ${barCls} rounded-full transition-all" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="flex items-center gap-2 pt-1">
            ${
              n.status === "fulfilled"
                ? `<span class="flex-1 text-center text-xs font-bold text-emerald-700 bg-emerald-50 py-1.5 rounded-xl">✓ Verified Delivered</span>`
                : `<button onclick="openPledgeModal('${escapeHtml(n.id)}')" class="btn-warm flex-1 py-1.5 rounded-xl font-extrabold text-xs">Claim Pledge</button>`
            }
            <button onclick="focusNeedOnMap('${escapeHtml(n.id)}')" class="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600">
              Pin
            </button>
          </div>
        </article>`;
    })
    .join("");
}

// -------------------- AI Smart Report --------------------

function renderSampleMessages() {
  const container = document.getElementById("sample-messages");
  container.innerHTML = SAMPLE_MESSAGES.map(
    (s, i) => `
      <button type="button" onclick="useSampleMessage(${i})"
        class="w-full text-left px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 transition">
        <span class="text-[10px] font-bold uppercase tracking-wide text-amber-700 block">${escapeHtml(s.label)}</span>
        <span class="text-xs text-slate-700 line-clamp-1">${escapeHtml(s.text)}</span>
      </button>`
  ).join("");
}

function useSampleMessage(index) {
  const s = SAMPLE_MESSAGES[index];
  if (!s) return;
  document.getElementById("ai-message-input").value = s.text;
  analyzeMessageWithAI();
}

async function analyzeMessageWithAI() {
  const msg = document.getElementById("ai-message-input").value.trim();
  if (msg.length < 4) {
    showToast("Paste a short message first.", "error");
    return;
  }
  const btn = document.getElementById("btn-analyze-ai");
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span>Analyzing message…</span>`;

  try {
    const res = await fetchJson("/api/ai/triage", {
      method: "POST",
      body: JSON.stringify({ message: msg, preferred_city: document.getElementById("form-city").value || null }),
    });

    document.getElementById("form-city").value = res.city;
    document.getElementById("form-urgency").value = res.urgency;
    document.getElementById("form-landmark").value = res.landmark;
    document.getElementById("form-description").value = res.description;
    document.getElementById("form-people").value = res.people_count;
    document.getElementById("form-blankets").value = res.blankets_needed;
    document.getElementById("form-meals").value = res.meals_needed;
    document.getElementById("form-lat").value = res.lat;
    document.getElementById("form-lng").value = res.lng;
    document.getElementById("form-suggested-action").value = res.suggested_action;
    document.getElementById("form-ai-engine").value = res.engine;

    document.querySelectorAll(".item-cb").forEach((cb) => {
      cb.checked = res.items_needed.includes(cb.value);
    });

    document.getElementById("ai-res-engine").textContent = res.engine;
    document.getElementById("ai-res-lang").textContent = `${res.detected_language} · ${Math.round(res.confidence * 100)}%`;
    document.getElementById("ai-res-reasoning").textContent = res.reasoning;
    document.getElementById("ai-res-action").textContent = res.suggested_action;
    document.getElementById("ai-result-box").classList.remove("hidden");
    document.getElementById("form-mode-badge").textContent = "AI Auto-Filled ✓";
    document.getElementById("form-mode-badge").className = "text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800";

    showToast(`Parsed ${res.detected_language} report for ${res.city}!`, "success");
    refreshIcons();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
    refreshIcons();
  }
}

function resetReportForm() {
  document.getElementById("need-form").reset();
  document.getElementById("ai-message-input").value = "";
  document.getElementById("ai-result-box").classList.add("hidden");
  document.getElementById("form-suggested-action").value = "";
  document.getElementById("form-ai-engine").value = "manual";
  document.getElementById("form-mode-badge").textContent = "Step 2 of 2";
  document.getElementById("form-mode-badge").className = "text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600";
}

async function submitNeedForm(event) {
  event.preventDefault();
  const items = Array.from(document.querySelectorAll(".item-cb:checked")).map((cb) => cb.value);
  const payload = {
    city: document.getElementById("form-city").value,
    landmark: document.getElementById("form-landmark").value.trim(),
    description: document.getElementById("form-description").value.trim(),
    lat: parseFloat(document.getElementById("form-lat").value),
    lng: parseFloat(document.getElementById("form-lng").value),
    people_count: parseInt(document.getElementById("form-people").value, 10) || 1,
    urgency: document.getElementById("form-urgency").value,
    items_needed: items.length ? items : ["blankets"],
    blankets_needed: parseInt(document.getElementById("form-blankets").value, 10) || 0,
    meals_needed: parseInt(document.getElementById("form-meals").value, 10) || 0,
    source_message: document.getElementById("ai-message-input").value.trim(),
    ai_suggested_action: document.getElementById("form-suggested-action").value,
    reporter_name: document.getElementById("form-reporter").value.trim() || "Community Spotter",
    ai_engine: document.getElementById("form-ai-engine").value || "manual",
  };

  try {
    const created = await fetchJson("/api/needs", { method: "POST", body: JSON.stringify(payload) });
    showToast(`Alert posted in ${created.city}!`, "success");
    resetReportForm();
    await refreshAll();
    state.filterCity = "all";
    renderCityFilterPills();
    switchTab("map");
    setTimeout(() => state.map.flyTo([created.lat, created.lng], 13, { duration: 0.7 }), 100);
  } catch (err) {
    showToast(err.message, "error");
  }
}

// -------------------- Pledge Modal --------------------

function openPledgeModal(needId) {
  const n = state.needs.find((x) => x.id === needId);
  if (!n) return;
  const remBlankets = Math.max(0, n.blankets_needed - n.blankets_pledged);
  const remMeals = Math.max(0, n.meals_needed - n.meals_pledged);

  document.getElementById("pledge-need-id").value = n.id;
  document.getElementById("pledge-modal-landmark").textContent = `${n.landmark} · ${n.city}`;
  document.getElementById("pledge-modal-gap").innerHTML =
    `Remaining gap: <strong>${remBlankets} blankets</strong> &amp; <strong>${remMeals} warm meals</strong>. Partial pledges are warmly welcome!`;
  document.getElementById("pledge-blankets").value = remBlankets > 0 ? Math.min(remBlankets, 10) : 0;
  document.getElementById("pledge-meals").value = remMeals > 0 ? Math.min(remMeals, 10) : 0;
  document.getElementById("pledge-modal").classList.remove("hidden");
  refreshIcons();
}

function closePledgeModal() {
  document.getElementById("pledge-modal").classList.add("hidden");
}

async function submitPledge(event) {
  event.preventDefault();
  const payload = {
    need_id: document.getElementById("pledge-need-id").value,
    donor_name: document.getElementById("pledge-donor-name").value.trim(),
    donor_phone: document.getElementById("pledge-donor-phone").value.trim(),
    blankets_count: parseInt(document.getElementById("pledge-blankets").value, 10) || 0,
    meals_count: parseInt(document.getElementById("pledge-meals").value, 10) || 0,
    note: document.getElementById("pledge-note").value.trim(),
  };

  try {
    await fetchJson("/api/pledges", { method: "POST", body: JSON.stringify(payload) });
    closePledgeModal();
    document.getElementById("pledge-donor-name").value = "";
    document.getElementById("pledge-donor-phone").value = "";
    document.getElementById("pledge-note").value = "";
    showToast("Thank you! Pledge recorded live.", "success");
    await refreshAll();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// -------------------- Shelters Directory --------------------

function renderShelters() {
  const city = document.getElementById("shelter-city-filter").value || "all";
  const items = city === "all" ? state.shelters : state.shelters.filter((s) => s.city === city);
  const grid = document.getElementById("shelters-grid");

  grid.innerHTML = items
    .map((s) => {
      const free = Math.max(0, s.capacity - s.occupied);
      const pct = Math.min(100, Math.round((s.occupied / Math.max(1, s.capacity)) * 100));
      const barCls = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500";
      const tags = (s.tags || [])
        .map((t) => `<span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">${escapeHtml(t)}</span>`)
        .join("");

      return `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between gap-4 hover:shadow-md transition">
          <div class="space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-[11px] font-bold uppercase tracking-wide text-indigo-600">${escapeHtml(s.city)} · ${escapeHtml(s.operator)}</div>
                <h3 class="font-extrabold text-slate-900 text-base leading-snug mt-0.5">${escapeHtml(s.name)}</h3>
              </div>
              <span class="shrink-0 px-2.5 py-1 rounded-xl text-xs font-extrabold ${free > 15 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}">
                ${free} free
              </span>
            </div>
            <p class="text-xs text-slate-500">${escapeHtml(s.address)}</p>
            <div class="flex flex-wrap gap-1.5">${tags}</div>
          </div>

          <div class="space-y-3">
            <div>
              <div class="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                <span>Bed Occupancy</span>
                <span>${s.occupied} / ${s.capacity} (${pct}%)</span>
              </div>
              <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div class="h-full ${barCls} rounded-full transition-all" style="width:${pct}%"></div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2 text-xs">
              <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div class="text-[10px] text-slate-500 font-semibold uppercase">Blanket Stock</div>
                <div class="font-extrabold text-slate-900 text-sm">${s.blankets_stock}</div>
              </div>
              <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div class="text-[10px] text-slate-500 font-semibold uppercase">Hot Meals</div>
                <div class="font-extrabold text-slate-900 text-sm">${s.meals_available}</div>
              </div>
            </div>

            <div class="flex items-center justify-between gap-2 pt-1 text-xs">
              <span class="font-mono text-slate-500">${escapeHtml(s.contact)}</span>
              <div class="flex items-center gap-1.5">
                <button onclick="openShelterModal('${escapeHtml(s.id)}')" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition">Update Stock</button>
              </div>
            </div>
          </div>
        </div>`;
    })
    .join("");
}

function openShelterModal(shelterId) {
  const s = state.shelters.find((x) => x.id === shelterId);
  if (!s) return;
  document.getElementById("shelter-edit-id").value = s.id;
  document.getElementById("shelter-modal-name").textContent = s.name;
  document.getElementById("shelter-modal-cap").textContent = `(max ${s.capacity})`;
  const occInput = document.getElementById("shelter-edit-occupied");
  occInput.max = s.capacity;
  occInput.value = s.occupied;
  document.getElementById("shelter-edit-blankets").value = s.blankets_stock;
  document.getElementById("shelter-edit-meals").value = s.meals_available;
  document.getElementById("shelter-modal").classList.remove("hidden");
  refreshIcons();
}

function closeShelterModal() {
  document.getElementById("shelter-modal").classList.add("hidden");
}

async function submitShelterUpdate(event) {
  event.preventDefault();
  const id = document.getElementById("shelter-edit-id").value;
  const payload = {
    occupied: parseInt(document.getElementById("shelter-edit-occupied").value, 10),
    blankets_stock: parseInt(document.getElementById("shelter-edit-blankets").value, 10),
    meals_available: parseInt(document.getElementById("shelter-edit-meals").value, 10),
  };
  try {
    await fetchJson(`/api/shelters/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
    closeShelterModal();
    showToast("Shelter beds & stock updated!", "success");
    await refreshAll();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// -------------------- AI Drive Planner (Real OSRM Road Routing + Multi-Location) --------------------

function setRouteBasemap(style) {
  state.routeBasemapStyle = style === "satellite" ? "satellite" : "roadmap";
  if (state.routeBaseGroup && BASEMAPS[state.routeBasemapStyle]) {
    state.routeBaseGroup.clearLayers();
    BASEMAPS[state.routeBasemapStyle].layers.forEach((ld) => {
      L.tileLayer(ld.url, ld.options).addTo(state.routeBaseGroup);
    });
  }
  document.querySelectorAll(".rmap-btn").forEach((btn) => {
    const active = btn.dataset.rmap === state.routeBasemapStyle;
    btn.className = active
      ? "rmap-btn px-2 py-0.5 rounded-md bg-slate-900 text-white"
      : "rmap-btn px-2 py-0.5 rounded-md text-slate-600 hover:bg-slate-200";
  });
}

function renderCustomStopChips() {
  const box = document.getElementById("plan-custom-stops-chips");
  if (!box) return;
  if (!state.planCustomStops.length) {
    box.innerHTML = `<span>No custom stops added yet — add any landmark, station, or hospital above.</span>`;
    return;
  }
  box.innerHTML = state.planCustomStops
    .map(
      (s, i) => `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-blue-900 border border-blue-200 font-bold text-[11px]">
        ${escapeHtml(s.label)}
        <button type="button" onclick="removeCustomStop(${i})" class="text-blue-700 hover:text-red-600 font-extrabold leading-none" title="Remove">×</button>
      </span>`
    )
    .join("");
}

function removeCustomStop(idx) {
  state.planCustomStops.splice(idx, 1);
  renderCustomStopChips();
  generateDrivePlan();
}

function clearPlanStart() {
  state.planStart = null;
  document.getElementById("plan-start-input").value = "";
  document.getElementById("plan-start-chip").innerHTML =
    `Using nearest <strong>Rain Basera</strong> / city center (or set your exact spot above).`;
  generateDrivePlan();
}

async function useMyLocationAsStart() {
  if (state.userLocation) {
    state.planStart = { ...state.userLocation, label: state.userLocation.label || "My Live Location" };
    document.getElementById("plan-start-chip").innerHTML =
      `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold">Start A: ${escapeHtml(state.planStart.label)} <button type="button" onclick="clearPlanStart()" class="hover:text-red-600">×</button></span>`;
    showToast("Starting point set to your pin!", "success");
    generateDrivePlan();
    return;
  }
  if (!navigator.geolocation) {
    showToast("GPS not supported — type a starting address instead.", "error");
    return;
  }
  showToast("Fetching your location…", "info");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      state.userLocation = { lat: latitude, lng: longitude, label: "My Live Location" };
      state.planStart = { ...state.userLocation };
      const accMsg = accuracy && accuracy > 500 ? ` (±${(accuracy / 1000).toFixed(1)} km)` : "";
      document.getElementById("plan-start-chip").innerHTML =
        `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold">Start A: My Location${accMsg} <button type="button" onclick="clearPlanStart()" class="hover:text-red-600">×</button></span>`;
      showToast("Start set to your location!", "success");
      generateDrivePlan();
    },
    () => showToast("Location blocked — type a starting place above.", "error"),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

async function geocodeIndiaPlace(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Location lookup unavailable right now.");
  const items = await res.json();
  if (!items || !items.length) throw new Error(`Could not find "${query}" in India. Try adding the city name.`);
  const hit = items[0];
  const shortLabel = (hit.display_name || query).split(",").slice(0, 2).join(",").trim();
  return { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon), label: shortLabel };
}

async function searchPlanLocation(role) {
  const city = document.getElementById("plan-city").value || "";
  const inputId = role === "start" ? "plan-start-input" : "plan-add-stop-input";
  const raw = document.getElementById(inputId).value.trim();
  if (raw.length < 3) {
    showToast("Type a place name first (e.g. Gandhi Maidan Patna).", "error");
    return;
  }
  const q = raw.toLowerCase().includes(city.toLowerCase().split(" ")[0]) ? raw : `${raw}, ${city}`;
  showToast(`Searching "${raw}"…`, "info");
  try {
    const loc = await geocodeIndiaPlace(q);
    if (role === "start") {
      state.planStart = loc;
      document.getElementById("plan-start-chip").innerHTML =
        `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold">Start A: ${escapeHtml(loc.label)} <button type="button" onclick="clearPlanStart()" class="hover:text-red-600">×</button></span>`;
      showToast(`Starting point set: ${loc.label}`, "success");
    } else {
      state.planCustomStops.push(loc);
      document.getElementById(inputId).value = "";
      renderCustomStopChips();
      showToast(`Added stop: ${loc.label}`, "success");
    }
    await generateDrivePlan();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function fetchRealRoadRoute(waypoints) {
  if (waypoints.length < 2) return null;
  const coordStr = waypoints.map((w) => `${w.lng},${w.lat}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes || !data.routes.length) return null;
  const route = data.routes[0];
  return {
    latlngs: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distanceKm: route.distance / 1000,
    durationMin: Math.max(5, Math.round(route.duration / 60)),
  };
}

async function generateDrivePlan() {
  const city = document.getElementById("plan-city").value;
  const payload = {
    city,
    vehicle: document.getElementById("plan-vehicle").value,
    available_blankets: parseInt(document.getElementById("plan-blankets").value, 10) || 0,
    available_meals: parseInt(document.getElementById("plan-meals").value, 10) || 0,
  };
  const btn = document.getElementById("btn-generate-plan");
  btn.disabled = true;
  try {
    const plan = await fetchJson("/api/ai/drive-plan", { method: "POST", body: JSON.stringify(payload) });
    document.getElementById("planner-empty").classList.add("hidden");
    document.getElementById("planner-output").classList.remove("hidden");

    // Pick a real Starting Point (A): user's chosen start OR nearest Rain Basera in that city!
    const cityShelter = state.shelters.find((s) => s.city === city);
    const startPoint = state.planStart
      ? { ...state.planStart, isCustomStart: true }
      : cityShelter
      ? { lat: cityShelter.lat, lng: cityShelter.lng, label: cityShelter.name, isShelter: true }
      : null;

    // Combine API alert stops + user-added custom stops so even 1-alert cities have a real multi-stop route!
    const combinedStops = [
      ...plan.stops.map((s) => ({ ...s, isCustom: false })),
      ...state.planCustomStops.map((c, idx) => ({
        order: plan.stops.length + idx + 1,
        need_id: `custom-${idx}`,
        landmark: c.label,
        urgency: "normal",
        people_count: 0,
        deliver_blankets: 0,
        deliver_meals: 0,
        action_tip: "Custom added location stop — confirm local relief needs on arrival.",
        lat: c.lat,
        lng: c.lng,
        isCustom: true,
      })),
    ];

    const waypoints = [
      ...(startPoint ? [{ lat: startPoint.lat, lng: startPoint.lng, label: startPoint.label }] : []),
      ...combinedStops.map((s) => ({ lat: s.lat, lng: s.lng, label: s.landmark })),
    ];

    // Fetch REAL road-following route from OSRM
    let road = null;
    try {
      road = await fetchRealRoadRoute(waypoints);
    } catch (_) {
      road = null;
    }

    const totalKm = road ? road.distanceKm.toFixed(1) : plan.estimated_distance_km;
    const totalMin = road
      ? Math.max(10, road.durationMin + combinedStops.length * 8)
      : plan.estimated_duration_minutes;

    document.getElementById("plan-meta-time").textContent = `~${totalMin} min drive`;
    document.getElementById("plan-meta-dist").textContent = `${totalKm} km road`;
    document.getElementById("plan-meta-people").textContent = `${plan.total_people_helped} people reached`;
    document.getElementById("plan-route-source").textContent = road ? "Live Road Route · OSRM" : "Approx Direct Line";
    document.getElementById("plan-route-source").className = road
      ? "px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold"
      : "px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold";
    document.getElementById("plan-engine").textContent = plan.engine;
    document.getElementById("plan-summary").textContent = startPoint
      ? `Starting from ${startPoint.label} → ${combinedStops.length} stop(s) across ${city} (${totalKm} km by road, ~${totalMin} min incl. handoffs).`
      : plan.summary;

    // Build Google Maps multi-stop turn-by-turn link
    const gmapsUrl =
      waypoints.length >= 2
        ? `https://www.google.com/maps/dir/${waypoints.map((w) => `${w.lat},${w.lng}`).join("/")}`
        : waypoints.length === 1
        ? `https://www.google.com/maps/search/?api=1&query=${waypoints[0].lat},${waypoints[0].lng}`
        : "#";
    document.getElementById("plan-gmaps-link").href = gmapsUrl;

    // Render stop cards (including Start A card!)
    const startCard = startPoint
      ? `
        <div class="flex items-start gap-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70">
          <div class="w-8 h-8 rounded-full bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">A</div>
          <div class="flex-1 space-y-0.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-bold text-emerald-950 text-sm">${escapeHtml(startPoint.label)}</span>
              <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">${startPoint.isCustomStart ? "Your Start" : "Rain Basera Start"}</span>
            </div>
            <p class="text-[11px] text-emerald-800/80">Load supplies & begin driving route from here.</p>
          </div>
        </div>`
      : "";

    const stopCards = combinedStops
      .map(
        (s, idx) => `
        <div class="flex items-start gap-3 p-3.5 rounded-xl border ${s.isCustom ? "border-blue-200 bg-blue-50/60" : "border-slate-200 bg-slate-50/70"}">
          <div class="w-8 h-8 rounded-full ${s.isCustom ? "bg-blue-600 text-white" : "bg-slate-900 text-amber-400"} font-extrabold text-sm flex items-center justify-center shrink-0">${idx + 1}</div>
          <div class="flex-1 space-y-1">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-bold text-slate-900 text-sm">${escapeHtml(s.landmark)}</span>
              ${s.isCustom ? `<span class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold uppercase">Custom Stop</span>` : urgencyBadge(s.urgency)}
            </div>
            ${
              s.isCustom
                ? `<div class="text-xs font-semibold text-blue-800">Added custom destination stop</div>`
                : `<div class="text-xs font-semibold text-slate-600">Drop: <span class="text-amber-700">${s.deliver_blankets} blankets</span> · <span class="text-emerald-700">${s.deliver_meals} meals</span> (${s.people_count} people)</div>`
            }
            <p class="text-[11px] text-slate-500">${escapeHtml(s.action_tip)}</p>
          </div>
        </div>`
      )
      .join("");

    document.getElementById("plan-stops-list").innerHTML =
      combinedStops.length > 0
        ? startCard + stopCards
        : `<div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">All pins in ${escapeHtml(plan.city)} are already covered! Add a custom stop above to plan a drive.</div>`;

    document.getElementById("plan-checklist").innerHTML = plan.packing_checklist
      .map((c) => `<li class="flex items-start gap-2"><span class="text-emerald-600 font-bold">✓</span><span>${escapeHtml(c)}</span></li>`)
      .join("");
    document.getElementById("plan-safety").innerHTML = plan.safety_tips
      .map((c) => `<li class="flex items-start gap-2"><span class="text-indigo-600 font-bold">•</span><span>${escapeHtml(c)}</span></li>`)
      .join("");

    const waStops = combinedStops
      .map((s, idx) => `${idx + 1}. ${s.landmark}${s.isCustom ? " (Custom Stop)" : ` — ${s.deliver_blankets} blankets, ${s.deliver_meals} meals`}`)
      .join("\n");
    state.lastWhatsappBrief = `*KambalConnect ${city} Drive* (${totalKm} km · ~${totalMin} min)\nStart A: ${startPoint ? startPoint.label : city}\n${waStops}\nGoogle Maps: ${gmapsUrl}`;
    document.getElementById("plan-whatsapp").textContent = state.lastWhatsappBrief;

    // Render Google-Maps-style real road route map
    if (!state.routeMap) {
      state.routeMap = L.map("route-map", { minZoom: 4, maxZoom: 20 }).setView([28.64, 77.22], 12);
      state.routeBaseGroup = L.layerGroup().addTo(state.routeMap);
      state.routeLayer = L.layerGroup().addTo(state.routeMap);
      setRouteBasemap(state.routeBasemapStyle);
    }
    state.routeLayer.clearLayers();

    if (waypoints.length > 0) {
      const routeLatLngs = road ? road.latlngs : waypoints.map((w) => [w.lat, w.lng]);

      // Two-layer bold Google-Maps-style road casing + vibrant route line!
      if (routeLatLngs.length >= 2) {
        L.polyline(routeLatLngs, {
          color: "#0f172a",
          weight: 9,
          opacity: 0.72,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(state.routeLayer);
        L.polyline(routeLatLngs, {
          color: road ? "#2563eb" : "#f59e0b",
          weight: 5.5,
          opacity: 0.96,
          dashArray: road ? null : "8,8",
          lineCap: "round",
          lineJoin: "round",
        }).addTo(state.routeLayer);
      }

      if (startPoint) {
        L.marker([startPoint.lat, startPoint.lng], {
          icon: makePinIcon("kc-pin-start", "A", 32),
          zIndexOffset: 600,
        })
          .bindPopup(`<strong>Start A:</strong> ${escapeHtml(startPoint.label)}`)
          .addTo(state.routeLayer);
      }

      combinedStops.forEach((s, idx) => {
        L.marker([s.lat, s.lng], {
          icon: makePinIcon(s.isCustom ? "kc-pin-custom" : "kc-pin-route", `${idx + 1}`, 30),
          zIndexOffset: 500,
        })
          .bindPopup(`<strong>Stop ${idx + 1}:</strong> ${escapeHtml(s.landmark)}`)
          .addTo(state.routeLayer);
      });

      setTimeout(() => {
        state.routeMap.invalidateSize();
        state.routeMap.fitBounds(L.latLngBounds(routeLatLngs).pad(0.22), { maxZoom: 15 });
      }, 90);
    }
    showToast(road ? `Real road route built (${totalKm} km)!` : `Route built for ${plan.city}!`, "success");
    refreshIcons();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

async function copyWhatsappBrief() {
  if (!state.lastWhatsappBrief) return;
  try {
    await navigator.clipboard.writeText(state.lastWhatsappBrief);
    showToast("WhatsApp brief copied!", "success");
  } catch (_) {
    showToast("Copy blocked by browser — select text manually.", "info");
  }
}

// -------------------- Impact & AWS Tab --------------------

function renderImpactTab() {
  const s = state.stats;
  if (!s) return;

  document.getElementById("impact-kpis").innerHTML = [
    { label: "Total Active Spots", value: s.open_needs + s.partial_needs, sub: `${s.critical_open} critical`, cls: "text-red-600", bar: "bg-red-500" },
    { label: "Blankets Delivered", value: s.blankets_delivered_total, sub: `${s.blankets_pledged_total} total pledged`, cls: "text-amber-600", bar: "bg-amber-500" },
    { label: "Warm Meals Served", value: s.meals_served_total, sub: `${s.active_pledges} pledges en route`, cls: "text-emerald-600", bar: "bg-emerald-500" },
    { label: "Rain Basera Capacity", value: `${s.available_shelter_beds} free`, sub: `across ${s.shelters_count} shelters`, cls: "text-indigo-600", bar: "bg-indigo-500" },
  ]
    .map(
      (k) => `
      <div class="kpi-card rounded-2xl p-4 relative overflow-hidden">
        <div class="absolute top-0 left-0 right-0 h-1 ${k.bar}"></div>
        <div class="text-[11px] font-bold uppercase tracking-wide text-slate-500">${k.label}</div>
        <div class="text-2xl font-extrabold mt-1 tabular-nums ${k.cls}">${k.value}</div>
        <div class="text-xs text-slate-500 mt-0.5">${k.sub}</div>
      </div>`
    )
    .join("");

  document.getElementById("city-breakdown").innerHTML = s.cities
    .map((c) => {
      const pct = c.blankets_needed > 0 ? Math.min(100, Math.round((c.blankets_pledged / c.blankets_needed) * 100)) : 100;
      const barCls = pct >= 80 ? "bg-emerald-500" : pct >= 35 ? "bg-amber-500" : "bg-red-500";
      return `
        <div>
          <div class="flex items-center justify-between text-xs font-semibold mb-1">
            <span class="text-slate-900 font-bold">${escapeHtml(c.city)}</span>
            <span class="text-slate-500">${c.blankets_pledged}/${c.blankets_needed} blankets · ${c.available_beds} beds free</span>
          </div>
          <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full ${barCls} rounded-full transition-all" style="width:${pct}%"></div>
          </div>
        </div>`;
    })
    .join("");

  if (state.health) {
    document.getElementById("aws-mode-pill").textContent =
      state.health.mode === "aws-production" ? "AWS LIVE" : "DEMO MODE";
    document.getElementById("health-json").textContent = JSON.stringify(state.health, null, 2);
  }

  document.getElementById("pledges-count-pill").textContent = state.pledges.length;
  document.getElementById("pledges-tbody").innerHTML = state.pledges
    .map(
      (p) => `
      <tr class="hover:bg-slate-50/70">
        <td class="px-5 py-3">
          <div class="font-bold text-slate-900 text-xs sm:text-sm">${escapeHtml(p.donor_name)}</div>
          <div class="text-[11px] text-slate-500">${timeAgo(p.created_at)}</div>
        </td>
        <td class="px-4 py-3">
          <div class="font-medium text-slate-800 text-xs">${escapeHtml(p.landmark)}</div>
          <div class="text-[11px] text-slate-400">${escapeHtml(p.city)}</div>
        </td>
        <td class="px-4 py-3 text-xs font-semibold text-slate-700">
          ${p.blankets_count} blankets · ${p.meals_count} meals
        </td>
        <td class="px-4 py-3">${statusBadge(p.status)}</td>
        <td class="px-5 py-3 text-right">
          ${
            p.status === "pledged"
              ? `<button onclick="markPledgeDelivered('${escapeHtml(p.id)}')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition">Mark Delivered</button>`
              : `<span class="text-xs font-semibold text-emerald-700">Verified ✓</span>`
          }
        </td>
      </tr>`
    )
    .join("");
}

async function markPledgeDelivered(pledgeId) {
  try {
    await fetchJson(`/api/pledges/${pledgeId}/deliver`, {
      method: "PATCH",
      body: JSON.stringify({ note: "Confirmed via KambalConnect dashboard" }),
    });
    showToast("Delivery verified — impact stats updated!", "success");
    await refreshAll();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// -------------------- Event Listeners & Boot --------------------

function bindEvents() {
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("filter-search").addEventListener("input", (e) => {
    state.filterSearch = e.target.value;
    renderNeedsList();
    renderMapMarkers();
  });

  document.querySelectorAll(".urg-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filterUrgency = btn.dataset.urgency;
      document.querySelectorAll(".urg-pill").forEach((b) => {
        const active = b.dataset.urgency === state.filterUrgency;
        b.className = active
          ? "urg-pill px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-900 text-white"
          : "urg-pill px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200";
      });
      renderNeedsList();
      renderMapMarkers();
    });
  });

  document.getElementById("toggle-shelters").addEventListener("change", (e) => {
    state.showShelters = e.target.checked;
    renderMapMarkers();
  });

  const heatToggle = document.getElementById("toggle-heat-zones");
  if (heatToggle) {
    heatToggle.addEventListener("change", (e) => {
      state.showHeatZones = e.target.checked;
      renderColdZones();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closePledgeModal();
      closeShelterModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  initMap();
  bindEvents();
  renderSampleMessages();
  switchTab("map");
  await refreshAll();
  setTimeout(() => fitAllMarkers(), 300);
});

window.addEventListener("load", () => {
  if (state.map) {
    state.map.invalidateSize({ animate: false });
    setTimeout(() => fitAllMarkers(), 150);
  }
});
