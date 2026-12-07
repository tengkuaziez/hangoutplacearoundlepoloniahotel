/**
 * Main WebGIS Application Controller
 * Hangout Places Around LePolonia Hotel & Convention, Medan Polonia
 */
(function () {
  "use strict";

  const G = window.GeoUtils;
  const $ = (id) => document.getElementById(id);

  const BANDS = {
    1: { label: "0–500 m", radius: 500, color: "#f2c14e" },
    2: { label: "500 m–1 km", radius: 1000, color: "#38bdf8" },
    3: { label: "1–2 km", radius: 2000, color: "#f78c6b" },
  };

  const CAT_COLORS = {
    warkop: "#c2591b",
    cafe: "#0d7482",
  };

  const STORAGE_KEYS = {
    theme: "lepolonia_webgis_theme",
    favorites: "lepolonia_webgis_favorites",
  };

  /* ================= STATE ================= */
  const state = {
    hotel: null,
    geojsonRaw: null,
    places: [],
    band: 0,
    types: { warkop: true, cafe: true },
    onlyOpen: false,
    only24h: false,
    onlyTop: false,
    onlyFav: false,
    query: "",
    sort: "distance",
    selectedRank: null,
    showLabels: true,
    showRings: true,
    basemap: "satHybrid",
    favorites: loadFavorites(),
    userLatLng: null,
    measuring: false,
    measurePoints: [],
  };

  let map;
  let basemapLayers = {};
  let ringsGroup;
  let ringShapes = {};
  let markers = {};
  let sightlineGroup;
  let userLocationGroup;
  let measureGroup;
  let toastTimer;

  /* ================= PERSISTENCE ================= */
  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.favorites);
      const arr = JSON.parse(raw || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEYS.theme);
    } catch {
      saved = null;
    }
    const theme = saved === "dark" || saved === "light" ? saved : "light";
    applyTheme(theme, false);
  }

  function applyTheme(theme, persist = true) {
    document.documentElement.setAttribute("data-theme", theme);
    $("bTheme").setAttribute("aria-pressed", String(theme === "dark"));
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEYS.theme, theme);
      } catch {
        // Ignore
      }
    }
  }

  /* ================= DATA LOADING ================= */
  async function loadGeoJson() {
    try {
      const res = await fetch("./data/places.geojson", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      if (window.FALLBACK_GEOJSON) {
        return window.FALLBACK_GEOJSON;
      }
      throw new Error("Dataset GeoJSON tidak dapat dimuat.");
    }
  }

  function hydrateDataset(geojson) {
    state.geojsonRaw = geojson;
    const center = geojson.metadata.center;
    state.hotel = {
      name: center.name,
      address: center.address,
      lng: center.coordinates[0],
      lat: center.coordinates[1],
    };

    const parsed = geojson.features
      .map((f) => {
        const [lng, lat] = f.geometry.coordinates;
        const p = f.properties;
        const distance = G.haversineDistance(state.hotel.lat, state.hotel.lng, lat, lng);
        const bearing = G.bearingDegrees(state.hotel.lat, state.hotel.lng, lat, lng);
        const band = distance < 500 ? 1 : distance < 1000 ? 2 : 3;
        return {
          ...p,
          lat,
          lng,
          distance,
          bearing,
          compass: G.compassLabel(bearing),
          travel: G.estimateTravel(distance),
          band,
          zoneLabel: BANDS[band].label,
          is24h: G.is24Hours(p.hours),
          searchText: `${p.name} ${p.category} ${p.note} ${(p.tags || []).join(" ")} ${p.hours_text}`.toLowerCase(),
        };
      })
      .filter((p) => p.distance <= 2000)
      .sort((a, b) => a.distance - b.distance);

    parsed.forEach((p, idx) => {
      p.rank = idx + 1;
    });

    state.places = parsed;
  }

  /* ================= MAP SETUP ================= */
  function initMap() {
    map = L.map("map", {
      zoomControl: false,
      attributionControl: true,
    }).setView([state.hotel.lat, state.hotel.lng], 15);

    const esriSat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, maxNativeZoom: 19, attribution: "Citra © Esri, Maxar, Earthstar Geographics" }
    );
    const esriRoads = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, opacity: 0.9 }
    );
    const esriLabels = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19 }
    );
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    });
    const cartoLight = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      { maxZoom: 20, attribution: "© OpenStreetMap · © CARTO" }
    );
    const cartoDark = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      { maxZoom: 20, attribution: "© OpenStreetMap · © CARTO" }
    );

    basemapLayers = {
      satHybrid: L.layerGroup([esriSat, esriRoads, esriLabels]),
      satOnly: esriSat,
      osm,
      cartoLight,
      cartoDark,
    };

    basemapLayers[state.basemap].addTo(map);
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);

    // Concentric radius buffers
    ringsGroup = L.layerGroup().addTo(map);
    [3, 2, 1].forEach((b) => {
      const cfg = BANDS[b];
      const circle = L.circle([state.hotel.lat, state.hotel.lng], {
        radius: cfg.radius,
        color: cfg.color,
        weight: 2.5,
        dashArray: "8 8",
        fill: true,
        fillColor: cfg.color,
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(ringsGroup);

      L.tooltip({ permanent: true, direction: "center", className: "rlbl" })
        .setLatLng(L.latLng(state.hotel.lat + cfg.radius / 110574, state.hotel.lng))
        .setContent(cfg.radius < 1000 ? `${cfg.radius} m` : `${cfg.radius / 1000} km`)
        .addTo(ringsGroup);

      ringShapes[b] = circle;
    });

    // Hotel center landmark
    const hotelIcon = L.divIcon({
      className: "",
      html: `<div class="hotel-pin"><svg viewBox="0 0 24 24"><path d="M7 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9a4 4 0 0 0-4-4z"/></svg></div>`,
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    });

    L.marker([state.hotel.lat, state.hotel.lng], {
      icon: hotelIcon,
      zIndexOffset: 1000,
      keyboard: true,
      title: state.hotel.name,
    })
      .addTo(map)
      .bindPopup(
        `<div class="pp">
          <div class="pp-title">${G.esc(state.hotel.name)}</div>
          <div class="pp-meta">Titik pusat referensi (0 m) · Medan Polonia</div>
          <div class="pp-note">${G.esc(state.hotel.address)}</div>
          <div class="pp-travel">
            <span class="pp-chip">${state.hotel.lat.toFixed(5)}°, ${state.hotel.lng.toFixed(5)}°</span>
          </div>
        </div>`
      )
      .bindTooltip("LePolonia Hotel", {
        permanent: true,
        direction: "bottom",
        offset: [0, 20],
        className: "lbl",
      });

    // Overlay groups
    sightlineGroup = L.layerGroup().addTo(map);
    userLocationGroup = L.layerGroup().addTo(map);
    measureGroup = L.layerGroup().addTo(map);

    // Place markers
    state.places.forEach((p) => {
      const m = L.marker([p.lat, p.lng], {
        icon: createPlaceIcon(p),
        title: p.name,
        keyboard: true,
      });
      m.bindPopup(() => buildPopupHtml(p), { maxWidth: 295 });
      m.bindTooltip(p.name, {
        permanent: true,
        direction: "right",
        offset: [15, 0],
        className: "lbl",
      });
      m.on("click", () => {
        if (state.measuring) return;
        selectPlace(p.rank, false);
      });
      markers[p.rank] = m;
    });

    // Map listeners
    map.on("zoomend", () => {
      $("zoomText").textContent = `Z${map.getZoom()}`;
      syncMarkerLabels();
    });

    map.on("mousemove", (e) => {
      $("coordText").textContent = `${e.latlng.lat.toFixed(5)}°, ${e.latlng.lng.toFixed(5)}°`;
    });

    map.on("click", (e) => {
      if (state.measuring) {
        addMeasureVertex(e.latlng);
      }
    });

    map.on("popupclose", () => {
      // Keep selection subtle or clear sightline only when explicit
    });
  }

  function createPlaceIcon(p) {
    const isSel = state.selectedRank === p.rank;
    const isFav = state.favorites.has(p.slug);
    const cls = ["mk", isSel ? "on" : "", isFav ? "fav" : ""].filter(Boolean).join(" ");
    return L.divIcon({
      className: "",
      html: `<div class="${cls}" id="m${p.rank}" style="background:${CAT_COLORS[p.category]}">${p.rank}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -16],
    });
  }

  function refreshMarkerIcon(p) {
    const m = markers[p.rank];
    if (m) m.setIcon(createPlaceIcon(p));
  }

  function buildPopupHtml(p) {
    const status = G.getOpenStatus(p.hours);
    const statusClass = status.open === null ? "unknown" : status.open ? "open" : "closed";
    const originLat = state.userLatLng ? state.userLatLng[0] : state.hotel.lat;
    const originLng = state.userLatLng ? state.userLatLng[1] : state.hotel.lng;
    const originLabel = state.userLatLng ? "Rute dari lokasi saya" : "Rute dari hotel";
    const routeUrl = G.buildGoogleMapsRouteUrl(originLat, originLng, p);
    const placeUrl = G.buildGoogleMapsPlaceUrl(p);

    const userDistHtml = state.userLatLng
      ? `<span class="pp-chip">Dari Anda: ${G.formatDistance(
          G.haversineDistance(state.userLatLng[0], state.userLatLng[1], p.lat, p.lng)
        )}</span>`
      : "";

    return `
      <div class="pp">
        <div class="pp-title">${p.rank}. ${G.esc(p.name)}</div>
        <div class="pp-meta">
          <span class="cat-badge ${p.category}">${p.category === "warkop" ? "Warkop" : "Kafe"}</span>
          · <span class="rating-pill"><span class="st">★</span> ${p.rating.toFixed(1).replace(".", ",")}</span> (${p.reviews.toLocaleString("id-ID")})
        </div>
        <div class="pp-meta">
          <span class="status-pill ${statusClass}">${G.esc(status.label)}${status.detail ? " · " + G.esc(status.detail) : ""}</span>
        </div>
        <div class="pp-meta">${G.esc(p.hours_text)}</div>
        <div class="pp-travel">
          <span class="pp-chip">±${G.formatDistance(p.distance)} (${G.esc(p.compass)})</span>
          <span class="pp-chip">🚶 ~${p.travel.walkMin} mnt</span>
          <span class="pp-chip">🛵 ~${p.travel.driveMin} mnt</span>
          ${userDistHtml}
        </div>
        <div class="pp-note">${G.esc(p.note)}</div>
        <div class="pp-acts">
          <a class="btn pri" href="${routeUrl}" target="_blank" rel="noopener">${originLabel}</a>
          <a class="btn" href="${placeUrl}" target="_blank" rel="noopener">Google Maps</a>
          <button class="btn" type="button" data-share="${G.esc(p.slug)}">Salin Link</button>
        </div>
      </div>`;
  }

  /* ================= FILTERING, SORTING & RENDERING ================= */
  function matchesFilters(p, ignoreBand = false) {
    if (!ignoreBand && state.band && p.band !== state.band) return false;
    if (!state.types[p.category]) return false;
    if (state.onlyOpen && G.getOpenStatus(p.hours).open !== true) return false;
    if (state.only24h && !p.is24h) return false;
    if (state.onlyTop && p.rating < 4.7) return false;
    if (state.onlyFav && !state.favorites.has(p.slug)) return false;
    if (state.query && !p.searchText.includes(state.query)) return false;
    return true;
  }

  function sortPlaces(items) {
    const arr = [...items];
    switch (state.sort) {
      case "rating":
        return arr.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews || a.distance - b.distance);
      case "reviews":
        return arr.sort((a, b) => b.reviews - a.reviews || b.rating - a.rating);
      case "name":
        return arr.sort((a, b) => a.name.localeCompare(b.name, "id"));
      case "distance":
      default:
        return arr.sort((a, b) => a.distance - b.distance);
    }
  }

  function hasActiveFilters() {
    return (
      state.band !== 0 ||
      !state.types.warkop ||
      !state.types.cafe ||
      state.onlyOpen ||
      state.only24h ||
      state.onlyTop ||
      state.onlyFav ||
      Boolean(state.query)
    );
  }

  function render(fit = false) {
    const nowInfo = G.getMedanNow();
    $("wibClock").textContent = nowInfo.clockText;

    // Band tab live counts (ignoring band filter so user sees available spots per ring)
    const nonBandMatches = state.places.filter((p) => matchesFilters(p, true));
    $("cntBand0").textContent = nonBandMatches.length;
    $("cntBand1").textContent = nonBandMatches.filter((p) => p.band === 1).length;
    $("cntBand2").textContent = nonBandMatches.filter((p) => p.band === 2).length;
    $("cntBand3").textContent = nonBandMatches.filter((p) => p.band === 3).length;

    const visible = sortPlaces(state.places.filter((p) => matchesFilters(p, false)));
    const visSet = new Set(visible.map((p) => p.rank));

    // Sync map markers
    state.places.forEach((p) => {
      const m = markers[p.rank];
      const shouldShow = visSet.has(p.rank);
      if (shouldShow && !map.hasLayer(m)) m.addTo(map);
      if (!shouldShow && map.hasLayer(m)) map.removeLayer(m);
    });
    syncMarkerLabels();

    // Update ring visual emphasis
    Object.entries(ringShapes).forEach(([b, circle]) => {
      const bandNum = Number(b);
      circle.setStyle({
        weight: !state.band || bandNum === state.band ? 2.8 : 1.5,
        opacity: !state.band || bandNum === state.band ? 0.95 : 0.4,
        fillOpacity: bandNum === state.band ? 0.13 : 0.05,
      });
    });

    // Update header summary
    $("ht").textContent = state.band ? `Radius ${BANDS[state.band].label}` : "Semua tempat (0–2 km)";
    const openCount = visible.filter((p) => G.getOpenStatus(p.hours, nowInfo).open === true).length;
    $("openSummary").textContent = `${openCount} buka sekarang`;
    $("cnt").textContent = `${visible.length} dari ${state.places.length} tempat`;
    $("favCount").textContent = state.favorites.size ? `(${state.favorites.size})` : "";
    $("bResetFilters").hidden = !hasActiveFilters();

    renderList(visible, nowInfo);

    if (fit) fitBand();
  }

  function syncMarkerLabels() {
    const zoom = map.getZoom();
    state.places.forEach((p) => {
      const m = markers[p.rank];
      if (!map.hasLayer(m)) return;
      if (state.showLabels && zoom >= 16) {
        m.openTooltip();
      } else {
        m.closeTooltip();
      }
    });
  }

  function renderList(visible, nowInfo) {
    const listEl = $("list");
    if (!visible.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>Tidak ada tempat yang cocok</strong>
          <span>Coba ubah kata kunci pencarian atau matikan beberapa filter.</span><br>
          <button class="btn pri" type="button" id="bEmptyReset">Reset semua filter</button>
        </div>`;
      return;
    }

    // Group by radius band only when sorting by distance
    if (state.sort === "distance") {
      const bandsToShow = state.band ? [state.band] : [1, 2, 3];
      listEl.innerHTML = bandsToShow
        .map((b) => {
          const items = visible.filter((p) => p.band === b);
          if (!items.length) return "";
          return (
            `<div class="group-head"><i style="background:${BANDS[b].color}"></i>${BANDS[b].label} · ${items.length} tempat</div>` +
            items.map((p) => buildCardHtml(p, nowInfo)).join("")
          );
        })
        .join("");
    } else {
      listEl.innerHTML = visible.map((p) => buildCardHtml(p, nowInfo)).join("");
    }
  }

  function buildCardHtml(p, nowInfo) {
    const status = G.getOpenStatus(p.hours, nowInfo);
    const statusClass = status.open === null ? "unknown" : status.open ? "open" : "closed";
    const isSel = state.selectedRank === p.rank;
    const isFav = state.favorites.has(p.slug);
    const routeUrl = G.buildGoogleMapsRouteUrl(state.hotel.lat, state.hotel.lng, p);
    const placeUrl = G.buildGoogleMapsPlaceUrl(p);
    const tagsHtml = (p.tags || [])
      .slice(0, 3)
      .map((t) => `<span class="vibe-tag">${G.esc(t)}</span>`)
      .join("");

    return `
      <article class="card${isSel ? " on" : ""}" data-rank="${p.rank}" id="c${p.rank}" role="listitem" tabindex="0">
        <span class="card-num" style="background:${CAT_COLORS[p.category]}">${p.rank}</span>
        <div>
          <div class="card-top">
            <span class="card-name">${G.esc(p.name)}</span>
            <button class="fav-btn${isFav ? " active" : ""}" type="button" data-fav="${G.esc(p.slug)}" title="${isFav ? "Hapus dari favorit" : "Simpan ke favorit"}" aria-label="${isFav ? "Hapus dari favorit" : "Simpan ke favorit"}" aria-pressed="${isFav}">
              <svg viewBox="0 0 24 24" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>
          </div>
          <div class="card-meta">
            <span class="rating-pill"><span class="st">★</span> ${p.rating.toFixed(1).replace(".", ",")}</span>
            <span>(${p.reviews.toLocaleString("id-ID")})</span>
            <span class="cat-badge ${p.category}">${p.category === "warkop" ? "Warkop" : "Kafe"}</span>
            <span class="status-pill ${statusClass}">${G.esc(status.label)}</span>
          </div>
          <div class="card-meta">
            <span class="dist-strong">±${G.formatDistance(p.distance)}</span>
            <span>· ~${p.travel.walkMin} mnt jalan</span>
            <span>· ${G.esc(p.hours_text)}</span>
          </div>
          <div class="card-note">${G.esc(p.note)}</div>
          ${tagsHtml ? `<div class="tag-row">${tagsHtml}</div>` : ""}
          <div class="card-acts">
            <a class="btn pri" href="${routeUrl}" target="_blank" rel="noopener">Rute dari hotel</a>
            <a class="btn" href="${placeUrl}" target="_blank" rel="noopener">Google Maps</a>
            <button class="btn" type="button" data-share="${G.esc(p.slug)}">Salin Link</button>
          </div>
        </div>
      </article>`;
  }

  /* ================= SELECTION & SIGHTLINE ================= */
  function getPaddingOptions() {
    const mobile = window.innerWidth <= 760;
    const collapsed = document.body.classList.contains("panel-collapsed");
    if (mobile) {
      return {
        paddingTopLeft: [20, 120],
        paddingBottomRight: [20, $("panel").offsetHeight + 24],
      };
    }
    return {
      paddingTopLeft: [70, 110],
      paddingBottomRight: [collapsed ? 30 : $("panel").offsetWidth + 42, 40],
    };
  }

  function fitBand() {
    const radius = state.band ? BANDS[state.band].radius : 2000;
    map.flyToBounds(L.latLng(state.hotel.lat, state.hotel.lng).toBounds(radius * 2), {
      ...getPaddingOptions(),
      duration: 0.65,
    });
  }

  function drawSightline(place) {
    sightlineGroup.clearLayers();
    if (!place) return;
    const from = state.userLatLng || [state.hotel.lat, state.hotel.lng];
    const to = [place.lat, place.lng];
    const dist = G.haversineDistance(from[0], from[1], to[0], to[1]);
    const bearing = G.bearingDegrees(from[0], from[1], to[0], to[1]);
    const travel = G.estimateTravel(dist);

    L.polyline([from, to], {
      color: CAT_COLORS[place.category],
      weight: 3,
      dashArray: "7 7",
      opacity: 0.9,
      interactive: false,
    }).addTo(sightlineGroup);

    const midLat = (from[0] + to[0]) / 2;
    const midLng = (from[1] + to[1]) / 2;
    L.tooltip({ permanent: true, direction: "center", className: "sightline-lbl" })
      .setLatLng([midLat, midLng])
      .setContent(`±${G.formatDistance(dist)} · ${G.compassLabel(bearing)} · ~${travel.walkMin} mnt`)
      .addTo(sightlineGroup);
  }

  function selectPlace(rank, fly = true) {
    const prevRank = state.selectedRank;
    state.selectedRank = rank;
    const place = state.places.find((x) => x.rank === rank);
    if (!place) return;

    if (prevRank && prevRank !== rank) {
      const prevPlace = state.places.find((x) => x.rank === prevRank);
      if (prevPlace) refreshMarkerIcon(prevPlace);
      const prevCard = $("c" + prevRank);
      if (prevCard) prevCard.classList.remove("on");
    }

    refreshMarkerIcon(place);
    drawSightline(place);

    const card = $("c" + rank);
    if (card) {
      card.classList.add("on");
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // Update URL query param cleanly without reloading
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("place", place.slug);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore on file://
    }

    if (fly) {
      const pad = getPaddingOptions();
      const targetZoom = Math.max(map.getZoom(), 17);
      const projected = map.project([place.lat, place.lng], targetZoom);
      const dx = (pad.paddingBottomRight[0] - pad.paddingTopLeft[0]) / 2;
      const dy = (pad.paddingBottomRight[1] - pad.paddingTopLeft[1]) / 2;
      map.flyTo(map.unproject(projected.add([dx, dy]), targetZoom), targetZoom, { duration: 0.6 });
      map.once("moveend", () => {
        if (markers[rank] && map.hasLayer(markers[rank])) {
          markers[rank].openPopup();
        }
      });
    }
  }

  function clearSelection() {
    const prev = state.selectedRank;
    state.selectedRank = null;
    sightlineGroup.clearLayers();
    map.closePopup();
    if (prev) {
      const p = state.places.find((x) => x.rank === prev);
      if (p) refreshMarkerIcon(p);
      const c = $("c" + prev);
      if (c) c.classList.remove("on");
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("place");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore
    }
  }

  /* ================= DISTANCE MEASURE TOOL ================= */
  function toggleMeasure(force) {
    state.measuring = typeof force === "boolean" ? force : !state.measuring;
    $("bMeasure").setAttribute("aria-pressed", String(state.measuring));
    $("measureBanner").hidden = !state.measuring;
    $("map").classList.toggle("measuring", state.measuring);

    if (state.measuring) {
      clearSelection();
      toast("Klik beberapa titik di peta untuk mengukur jarak");
      updateMeasureDisplay();
    } else {
      clearMeasure();
    }
  }

  function addMeasureVertex(latlng) {
    state.measurePoints.push(latlng);
    redrawMeasure();
  }

  function clearMeasure() {
    state.measurePoints = [];
    measureGroup.clearLayers();
    updateMeasureDisplay();
  }

  function redrawMeasure() {
    measureGroup.clearLayers();
    const pts = state.measurePoints;
    pts.forEach((pt, idx) => {
      L.circleMarker(pt, {
        radius: idx === 0 || idx === pts.length - 1 ? 6 : 4.5,
        color: "#fff",
        weight: 2,
        fillColor: "#dc2626",
        fillOpacity: 1,
      }).addTo(measureGroup);
    });

    if (pts.length >= 2) {
      L.polyline(pts, {
        color: "#fde047",
        weight: 3.5,
        dashArray: "6 6",
      }).addTo(measureGroup);
    }

    updateMeasureDisplay();
  }

  function updateMeasureDisplay() {
    const pts = state.measurePoints;
    if (pts.length === 0) {
      $("measureReadout").textContent = "Klik di peta untuk mulai mengukur";
      return;
    }
    if (pts.length === 1) {
      $("measureReadout").textContent = "1 titik dipilih · klik titik berikutnya";
      return;
    }
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += G.haversineDistance(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
    }
    const travel = G.estimateTravel(total);
    $("measureReadout").textContent = `${G.formatDistance(total)} (${pts.length} titik · ~${travel.walkMin} mnt jalan)`;
  }

  /* ================= BASEMAP SWITCHING ================= */
  function setBasemap(key) {
    if (!basemapLayers[key] || key === state.basemap) return;
    map.removeLayer(basemapLayers[state.basemap]);
    basemapLayers[key].addTo(map);
    state.basemap = key;
    document.querySelectorAll(".bm-opt").forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn.dataset.bm === key));
    });
    toggleBasemapPopover(false);
    toast("Peta dasar diperbarui");
  }

  function toggleBasemapPopover(force) {
    const pop = $("basemapPopover");
    const open = typeof force === "boolean" ? force : pop.hidden;
    pop.hidden = !open;
    $("bLayers").setAttribute("aria-expanded", String(open));
  }

  /* ================= STATS MODAL ================= */
  function openStatsModal() {
    const nowInfo = G.getMedanNow();
    const total = state.places.length;
    const openNowCount = state.places.filter((p) => G.getOpenStatus(p.hours, nowInfo).open === true).length;
    const h24Count = state.places.filter((p) => p.is24h).length;
    const avgRating = (state.places.reduce((s, p) => s + p.rating, 0) / Math.max(1, total)).toFixed(2).replace(".", ",");

    $("kpiGrid").innerHTML = `
      <div class="kpi-box"><div class="kpi-val">${total}</div><div class="kpi-lbl">Total Lokasi</div></div>
      <div class="kpi-box"><div class="kpi-val" style="color:var(--open)">${openNowCount}</div><div class="kpi-lbl">Buka Sekarang</div></div>
      <div class="kpi-box"><div class="kpi-val">${h24Count}</div><div class="kpi-lbl">Buka 24 Jam</div></div>
      <div class="kpi-box"><div class="kpi-val">★ ${avgRating}</div><div class="kpi-lbl">Rata-rata Rating</div></div>`;

    const maxBandCount = Math.max(
      1,
      ...[1, 2, 3].map((b) => state.places.filter((p) => p.band === b).length)
    );

    $("zoneBars").innerHTML = [1, 2, 3]
      .map((b) => {
        const items = state.places.filter((p) => p.band === b);
        const wk = items.filter((p) => p.category === "warkop").length;
        const cf = items.filter((p) => p.category === "cafe").length;
        const wkPct = (wk / maxBandCount) * 100;
        const cfPct = (cf / maxBandCount) * 100;
        return `
          <div class="z-row">
            <div class="z-meta">
              <span>${BANDS[b].label}</span>
              <span>${items.length} lokasi (${wk} Warkop · ${cf} Kafe)</span>
            </div>
            <div class="z-track">
              <div class="z-seg-wk" style="width:${wkPct}%"></div>
              <div class="z-seg-cf" style="width:${cfPct}%"></div>
            </div>
          </div>`;
      })
      .join("");

    $("statsModal").hidden = false;
  }

  /* ================= EXPORTS & SHARE ================= */
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportFilteredGeoJson() {
    const filtered = sortPlaces(state.places.filter((p) => matchesFilters(p, false)));
    const fc = {
      type: "FeatureCollection",
      name: "hangout_places_lepolonia_filtered",
      metadata: {
        ...state.geojsonRaw.metadata,
        exported_at: new Date().toISOString(),
        feature_count: filtered.length,
      },
      features: filtered.map((p) => ({
        type: "Feature",
        properties: {
          rank: p.rank,
          slug: p.slug,
          name: p.name,
          category: p.category,
          radius_zone: p.zoneLabel,
          distance_m: Math.round(p.distance),
          bearing_deg: Math.round(p.bearing),
          walk_min: p.travel.walkMin,
          drive_min: p.travel.driveMin,
          rating: p.rating,
          reviews: p.reviews,
          hours_text: p.hours_text,
          note: p.note,
          tags: p.tags,
          place_id: p.place_id,
        },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      })),
    };
    downloadFile("lepolonia-hangout-places.geojson", JSON.stringify(fc, null, 2), "application/geo+json");
    toast(`Mengunduh ${filtered.length} fitur GeoJSON`);
  }

  function exportFilteredCsv() {
    const filtered = sortPlaces(state.places.filter((p) => matchesFilters(p, false)));
    downloadFile("lepolonia-hangout-places.csv", G.toCsv(filtered), "text/csv;charset=utf-8");
    toast(`Mengunduh ${filtered.length} baris CSV`);
  }

  function sharePlace(slug) {
    const url = new URL(window.location.href);
    url.searchParams.set("place", slug);
    const link = url.toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(
        () => toast("Tautan lokasi disalin ke clipboard"),
        () => toast("Gagal menyalin tautan")
      );
    } else {
      toast("Salin tautan dari bilah alamat browser");
    }
  }

  /* ================= MOBILE BOTTOM SHEET ================= */
  function setSheet(mode) {
    if (window.innerWidth > 760) return;
    const panel = $("panel");
    panel.classList.toggle("min", mode === "min");
    panel.classList.toggle("max", mode === "max");
  }

  /* ================= TOAST ================= */
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
  }

  /* ================= RESET FILTERS ================= */
  function resetAllFilters() {
    state.band = 0;
    state.types = { warkop: true, cafe: true };
    state.onlyOpen = false;
    state.only24h = false;
    state.onlyTop = false;
    state.onlyFav = false;
    state.query = "";
    state.sort = "distance";

    $("searchInput").value = "";
    $("clearSearch").hidden = true;
    $("sortSelect").value = "distance";
    document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.band === "0")));
    document.querySelectorAll("[data-type]").forEach((b) => b.setAttribute("aria-pressed", "true"));
    ["bOpen", "b24h", "bTop", "bFav"].forEach((id) => $(id).setAttribute("aria-pressed", "false"));

    clearSelection();
    render(true);
    toast("Semua filter direset");
  }

  /* ================= EVENT BINDINGS ================= */
  function bindEvents() {
    // Radius tabs
    $("tabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".tab");
      if (!btn) return;
      state.band = Number(btn.dataset.band);
      document.querySelectorAll(".tab").forEach((x) => x.setAttribute("aria-pressed", String(x === btn)));
      clearSelection();
      render(true);
      setSheet("mid");
    });

    // Category chips
    document.querySelectorAll("[data-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.type;
        const other = t === "cafe" ? "warkop" : "cafe";
        if (state.types[t] && !state.types[other]) {
          return toast("Minimal satu kategori (Warkop/Kafe) harus aktif");
        }
        state.types[t] = !state.types[t];
        btn.setAttribute("aria-pressed", String(state.types[t]));
        render(false);
      });
    });

    // Toggle chips
    $("bOpen").addEventListener("click", (e) => {
      state.onlyOpen = !state.onlyOpen;
      e.currentTarget.setAttribute("aria-pressed", String(state.onlyOpen));
      render(false);
    });

    $("b24h").addEventListener("click", (e) => {
      state.only24h = !state.only24h;
      e.currentTarget.setAttribute("aria-pressed", String(state.only24h));
      render(false);
    });

    $("bTop").addEventListener("click", (e) => {
      state.onlyTop = !state.onlyTop;
      e.currentTarget.setAttribute("aria-pressed", String(state.onlyTop));
      render(false);
    });

    $("bFav").addEventListener("click", (e) => {
      state.onlyFav = !state.onlyFav;
      e.currentTarget.setAttribute("aria-pressed", String(state.onlyFav));
      render(false);
    });

    // Search & Sort
    $("searchInput").addEventListener("input", (e) => {
      state.query = e.target.value.trim().toLowerCase();
      $("clearSearch").hidden = !state.query;
      $("kbdHint").hidden = Boolean(state.query);
      render(false);
    });

    $("clearSearch").addEventListener("click", () => {
      state.query = "";
      $("searchInput").value = "";
      $("clearSearch").hidden = true;
      $("kbdHint").hidden = false;
      $("searchInput").focus();
      render(false);
    });

    $("sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      render(false);
    });

    // List interactions (card select, favorite toggle, share button, empty reset)
    $("list").addEventListener("click", (e) => {
      if (e.target.closest("#bEmptyReset")) {
        resetAllFilters();
        return;
      }

      const shareBtn = e.target.closest("[data-share]");
      if (shareBtn) {
        e.stopPropagation();
        sharePlace(shareBtn.dataset.share);
        return;
      }

      const favBtn = e.target.closest("[data-fav]");
      if (favBtn) {
        e.stopPropagation();
        const slug = favBtn.dataset.fav;
        if (state.favorites.has(slug)) {
          state.favorites.delete(slug);
          toast("Dihapus dari favorit");
        } else {
          state.favorites.add(slug);
          toast("Disimpan ke favorit");
        }
        saveFavorites();
        const p = state.places.find((x) => x.slug === slug);
        if (p) refreshMarkerIcon(p);
        render(false);
        return;
      }

      if (e.target.closest("a.btn")) return;

      const card = e.target.closest(".card");
      if (!card) return;
      selectPlace(Number(card.dataset.rank), true);
      if (window.innerWidth <= 760) setSheet("min");
    });

    // Keyboard activation on card
    $("list").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest(".card");
      if (!card || e.target.closest("button, a")) return;
      e.preventDefault();
      selectPlace(Number(card.dataset.rank), true);
    });

    // Share button inside Leaflet popups
    document.addEventListener("click", (e) => {
      const shareBtn = e.target.closest(".leaflet-popup [data-share]");
      if (shareBtn) {
        sharePlace(shareBtn.dataset.share);
      }
      // Close basemap popover on outside click
      if (!$("basemapPopover").hidden && !e.target.closest(".basemap-wrap")) {
        toggleBasemapPopover(false);
      }
    });

    // Map Dock Buttons
    $("bZoomIn").addEventListener("click", () => map.zoomIn());
    $("bZoomOut").addEventListener("click", () => map.zoomOut());
    $("bHome").addEventListener("click", () => {
      clearSelection();
      fitBand();
    });

    $("bRings").addEventListener("click", (e) => {
      state.showRings = !state.showRings;
      e.currentTarget.setAttribute("aria-pressed", String(state.showRings));
      if (state.showRings) {
        ringsGroup.addTo(map);
      } else {
        map.removeLayer(ringsGroup);
      }
    });

    $("bLbl").addEventListener("click", (e) => {
      state.showLabels = !state.showLabels;
      e.currentTarget.setAttribute("aria-pressed", String(state.showLabels));
      syncMarkerLabels();
      toast(state.showLabels ? "Label nama aktif (zoom ≥ 16)" : "Label nama disembunyikan");
    });

    $("bLayers").addEventListener("click", () => toggleBasemapPopover());
    $("basemapPopover").addEventListener("click", (e) => {
      const opt = e.target.closest(".bm-opt");
      if (opt) setBasemap(opt.dataset.bm);
    });

    // Measure controls
    $("bMeasure").addEventListener("click", () => toggleMeasure());
    $("bMeasureClear").addEventListener("click", () => clearMeasure());
    $("bMeasureDone").addEventListener("click", () => toggleMeasure(false));

    // Geolocation
    $("bMe").addEventListener("click", () => {
      if (!navigator.geolocation) return toast("Browser tidak mendukung geolokasi");
      toast("Mencari lokasi GPS Anda…");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          state.userLatLng = [latitude, longitude];
          userLocationGroup.clearLayers();

          L.circle(state.userLatLng, {
            radius: Math.min(accuracy, 250),
            color: "#2563eb",
            weight: 1.5,
            fillColor: "#3b82f6",
            fillOpacity: 0.14,
            interactive: false,
          }).addTo(userLocationGroup);

          const distHotel = G.haversineDistance(state.hotel.lat, state.hotel.lng, latitude, longitude);
          const marker = L.circleMarker(state.userLatLng, {
            radius: 8,
            color: "#fff",
            weight: 3,
            fillColor: "#2563eb",
            fillOpacity: 1,
          })
            .addTo(userLocationGroup)
            .bindPopup(
              `<div class="pp"><div class="pp-title">Lokasi Anda</div><div class="pp-meta">±${G.formatDistance(
                distHotel
              )} dari LePolonia Hotel (akurasi ±${Math.round(accuracy)} m)</div></div>`
            );

          map.flyTo(state.userLatLng, 16, { duration: 0.7 });
          marker.openPopup();
          if (state.selectedRank) {
            const p = state.places.find((x) => x.rank === state.selectedRank);
            if (p) drawSightline(p);
          }
        },
        () => toast("Izin lokasi ditolak atau memerlukan HTTPS"),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    // Top bar actions
    $("bTheme").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
    });

    $("bPanelToggle").addEventListener("click", (e) => {
      const collapsed = document.body.classList.toggle("panel-collapsed");
      e.currentTarget.setAttribute("aria-expanded", String(!collapsed));
      setTimeout(() => map.invalidateSize(), 260);
    });

    $("bStats").addEventListener("click", openStatsModal);
    $("bCloseStats").addEventListener("click", () => ($("statsModal").hidden = true));
    $("statsModal").addEventListener("click", (e) => {
      if (e.target === $("statsModal")) $("statsModal").hidden = true;
    });

    // Footer buttons
    $("bExportGeojson").addEventListener("click", exportFilteredGeoJson);
    $("bExportCsv").addEventListener("click", exportFilteredCsv);
    $("bResetFilters").addEventListener("click", resetAllFilters);

    // Mobile sheet handle & swipe
    const panel = $("panel");
    $("grab").addEventListener("click", () => {
      setSheet(panel.classList.contains("min") ? "mid" : panel.classList.contains("max") ? "min" : "max");
    });

    let touchY = null;
    $("grab").addEventListener("touchstart", (e) => (touchY = e.touches[0].clientY), { passive: true });
    panel.querySelector(".panel-head").addEventListener("touchstart", (e) => (touchY = e.touches[0].clientY), { passive: true });
    panel.addEventListener(
      "touchend",
      (e) => {
        if (touchY === null) return;
        const dy = e.changedTouches[0].clientY - touchY;
        touchY = null;
        if (Math.abs(dy) < 42) return;
        const idx = panel.classList.contains("min") ? 0 : panel.classList.contains("max") ? 2 : 1;
        setSheet(["min", "mid", "max"][Math.max(0, Math.min(2, idx + (dy < 0 ? 1 : -1)))]);
      },
      { passive: true }
    );

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if (e.key === "/" && !inInput) {
        e.preventDefault();
        if (document.body.classList.contains("panel-collapsed")) {
          document.body.classList.remove("panel-collapsed");
          $("bPanelToggle").setAttribute("aria-expanded", "true");
        }
        $("searchInput").focus();
      } else if (e.key === "Escape") {
        if (!$("statsModal").hidden) {
          $("statsModal").hidden = true;
        } else if (!$("basemapPopover").hidden) {
          toggleBasemapPopover(false);
        } else if (state.measuring) {
          toggleMeasure(false);
        } else if (state.selectedRank) {
          clearSelection();
        }
      } else if (!inInput && e.key.toLowerCase() === "l") {
        $("bLbl").click();
      } else if (!inInput && e.key.toLowerCase() === "d") {
        $("bTheme").click();
      }
    });
  }

  /* ================= BOOTSTRAP ================= */
  async function boot() {
    initTheme();
    try {
      const geojson = await loadGeoJson();
      hydrateDataset(geojson);
      initMap();
      bindEvents();
      render(false);

      // Handle deep-link ?place=<slug>
      const params = new URLSearchParams(window.location.search);
      const targetSlug = params.get("place");
      const target = targetSlug ? state.places.find((p) => p.slug === targetSlug) : null;

      map.whenReady(() => {
        setTimeout(() => {
          if (target) {
            selectPlace(target.rank, true);
          } else {
            fitBand();
          }
        }, 160);
      });

      // Refresh live WIB clock & open statuses every 30s
      setInterval(() => render(false), 30000);
    } catch (err) {
      console.error(err);
      toast("Gagal memuat data WebGIS");
    }
  }

  boot();
})();
