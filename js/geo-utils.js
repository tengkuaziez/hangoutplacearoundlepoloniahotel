/**
 * Geospatial, formatting, and Medan (WIB / UTC+7) schedule utilities
 * for Hangout Places Around LePolonia Hotel WebGIS.
 */
(function (global) {
  "use strict";

  const EARTH_RADIUS_M = 6371000;
  const DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  const COMPASS_ID = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"];

  /**
   * Escape HTML special characters to prevent XSS.
   */
  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  /**
   * Compute great-circle (Haversine) distance in meters between two WGS84 coordinates.
   */
  function haversineDistance(lat1, lng1, lat2, lng2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLng = (lng2 - lng1) * toRad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /**
   * Compute initial compass bearing (0..360 degrees) from point 1 to point 2.
   */
  function bearingDegrees(lat1, lng1, lat2, lng2) {
    const toRad = Math.PI / 180;
    const y = Math.sin((lng2 - lng1) * toRad) * Math.cos(lat2 * toRad);
    const x =
      Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
      Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lng2 - lng1) * toRad);
    return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
  }

  /**
   * Convert bearing degrees to Indonesian 8-wind compass direction.
   */
  function compassLabel(deg) {
    const idx = Math.round(((deg % 360) / 45)) % 8;
    return `${Math.round(deg)}° ${COMPASS_ID[idx]}`;
  }

  /**
   * Format distance in Indonesian locale (m / km).
   */
  function formatDistance(meters) {
    if (meters < 1000) {
      return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
    }
    return `${(meters / 1000).toFixed(2).replace(".", ",")} km`;
  }

  /**
   * Estimate practical urban travel times using a 1.28x road-detour factor.
   * Walking ~4.5 km/h (75 m/min), Driving/Motorbike ~24 km/h (400 m/min).
   */
  function estimateTravel(meters) {
    const roadMeters = meters * 1.28;
    const walkMin = Math.max(1, Math.round(roadMeters / 75));
    const driveMin = Math.max(1, Math.round(roadMeters / 400));
    return { walkMin, driveMin };
  }

  /**
   * Format decimal hour (e.g. 6.5 -> "06.30", 24.5 -> "00.30") in Indonesian time style.
   */
  function formatDecimalHour(val) {
    const normalized = ((val % 24) + 24) % 24;
    const h = Math.floor(normalized);
    const m = Math.round((normalized - h) * 60);
    return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
  }

  /**
   * Get current local date/time in Medan (Asia/Jakarta, WIB / UTC+7) regardless of viewer timezone.
   */
  function getMedanNow(date = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(date);

      const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      const dayLookup = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
      const hour = Number(map.hour) % 24;
      const minute = Number(map.minute);
      return {
        dow: dayLookup[map.weekday] ?? ((date.getDay() + 6) % 7),
        hour,
        minute,
        decimal: hour + minute / 60,
        clockText: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} WIB`,
      };
    } catch {
      const dow = (date.getDay() + 6) % 7;
      const hour = date.getHours();
      const minute = date.getMinutes();
      return {
        dow,
        hour,
        minute,
        decimal: hour + minute / 60,
        clockText: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      };
    }
  }

  /**
   * Check whether a place is 24/7.
   */
  function is24Hours(hours) {
    return Array.isArray(hours) && hours.length === 7 && hours.every((d) => Array.isArray(d) && d[0] === 0 && d[1] === 24);
  }

  /**
   * Evaluate live open/closed status with human-readable Indonesian detail.
   */
  function getOpenStatus(hours, nowInfo = getMedanNow()) {
    if (!hours) {
      return { open: null, label: "Jam belum tersedia", detail: "" };
    }
    if (is24Hours(hours)) {
      return { open: true, label: "Buka 24 Jam", detail: "Buka setiap hari" };
    }

    const { dow, decimal: t } = nowInfo;
    const today = hours[dow];
    const yest = hours[(dow + 6) % 7];

    // Still open past midnight from yesterday's shift
    if (yest && yest[1] > 24 && t < yest[1] - 24) {
      return {
        open: true,
        label: "Buka",
        detail: `s.d. ${formatDecimalHour(yest[1])} WIB`,
      };
    }

    if (today) {
      const [openH, closeH] = today;
      const isOpen = (t >= openH && t < Math.min(closeH, 24)) || (closeH >= 24 && t >= openH);
      if (isOpen) {
        return {
          open: true,
          label: "Buka",
          detail: `s.d. ${formatDecimalHour(closeH)} WIB`,
        };
      }
      if (t < openH) {
        return {
          open: false,
          label: "Tutup",
          detail: `Buka ${formatDecimalHour(openH)} WIB`,
        };
      }
    }

    // Find next opening day
    for (let offset = 1; offset <= 7; offset++) {
      const nextIdx = (dow + offset) % 7;
      const nextSlot = hours[nextIdx];
      if (nextSlot) {
        const dayStr = offset === 1 ? "besok" : DAY_NAMES[nextIdx];
        return {
          open: false,
          label: "Tutup",
          detail: `Buka ${dayStr} ${formatDecimalHour(nextSlot[0])}`,
        };
      }
    }
    return { open: false, label: "Tutup", detail: "" };
  }

  /**
   * Build Google Maps deep links.
   */
  function buildGoogleMapsPlaceUrl(place) {
    return (
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(place.name + " Medan") +
      "&query_place_id=" +
      encodeURIComponent(place.place_id)
    );
  }

  function buildGoogleMapsRouteUrl(originLat, originLng, place) {
    const mode = place.distance < 1000 ? "walking" : "driving";
    return (
      "https://www.google.com/maps/dir/?api=1&origin=" +
      `${originLat},${originLng}` +
      "&destination=" +
      encodeURIComponent(place.name + " Medan") +
      "&destination_place_id=" +
      encodeURIComponent(place.place_id) +
      "&travelmode=" +
      mode
    );
  }

  /**
   * Convert parsed places array into RFC 4180 CSV string for GIS/spreadsheet export.
   */
  function toCsv(places) {
    const header = [
      "rank",
      "name",
      "category",
      "radius_zone",
      "distance_m",
      "bearing_deg",
      "walk_min",
      "drive_min",
      "rating",
      "reviews",
      "hours_text",
      "note",
      "tags",
      "latitude",
      "longitude",
      "google_place_id",
    ];
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = places.map((p) =>
      [
        p.rank,
        p.name,
        p.category,
        p.zoneLabel,
        Math.round(p.distance),
        Math.round(p.bearing),
        p.travel.walkMin,
        p.travel.driveMin,
        p.rating.toFixed(1),
        p.reviews,
        p.hours_text,
        p.note,
        (p.tags || []).join("; "),
        p.lat,
        p.lng,
        p.place_id,
      ]
        .map(cell)
        .join(",")
    );
    return "\uFEFF" + [header.join(","), ...rows].join("\r\n");
  }

  global.GeoUtils = {
    esc,
    haversineDistance,
    bearingDegrees,
    compassLabel,
    formatDistance,
    estimateTravel,
    formatDecimalHour,
    getMedanNow,
    is24Hours,
    getOpenStatus,
    buildGoogleMapsPlaceUrl,
    buildGoogleMapsRouteUrl,
    toCsv,
  };
})(window);
