import type { Station } from "@/types/radio.t";

export interface ApproxLocation {
  countryCode: string | null;
  countryName: string | null;
  lat: number | null;
  lon: number | null;
}

// Approximate centers for common IANA timezones so local dev (where CDN geo
// headers are absent) still picks a relevant nearby station without permissions.
const TIMEZONE_FALLBACKS: Record<
  string,
  { countryCode: string; lat: number; lon: number }
> = {
  "Asia/Kolkata": { countryCode: "IN", lat: 20.59, lon: 78.96 },
  "Asia/Calcutta": { countryCode: "IN", lat: 20.59, lon: 78.96 },
  "Asia/Tokyo": { countryCode: "JP", lat: 35.68, lon: 139.69 },
  "Asia/Seoul": { countryCode: "KR", lat: 37.57, lon: 126.98 },
  "Asia/Singapore": { countryCode: "SG", lat: 1.35, lon: 103.82 },
  "Asia/Dubai": { countryCode: "AE", lat: 25.2, lon: 55.27 },
  "Asia/Shanghai": { countryCode: "CN", lat: 31.23, lon: 121.47 },
  "Asia/Bangkok": { countryCode: "TH", lat: 13.76, lon: 100.5 },
  "Asia/Jakarta": { countryCode: "ID", lat: -6.2, lon: 106.85 },
  "Asia/Karachi": { countryCode: "PK", lat: 24.86, lon: 67.01 },
  "Asia/Dhaka": { countryCode: "BD", lat: 23.81, lon: 90.41 },
  "Europe/London": { countryCode: "GB", lat: 51.51, lon: -0.13 },
  "Europe/Berlin": { countryCode: "DE", lat: 52.52, lon: 13.4 },
  "Europe/Paris": { countryCode: "FR", lat: 48.86, lon: 2.35 },
  "Europe/Madrid": { countryCode: "ES", lat: 40.42, lon: -3.7 },
  "Europe/Rome": { countryCode: "IT", lat: 41.9, lon: 12.5 },
  "Europe/Amsterdam": { countryCode: "NL", lat: 52.37, lon: 4.9 },
  "Europe/Warsaw": { countryCode: "PL", lat: 52.23, lon: 21.01 },
  "Europe/Moscow": { countryCode: "RU", lat: 55.76, lon: 37.62 },
  "America/New_York": { countryCode: "US", lat: 40.71, lon: -74.01 },
  "America/Chicago": { countryCode: "US", lat: 41.88, lon: -87.63 },
  "America/Denver": { countryCode: "US", lat: 39.74, lon: -104.99 },
  "America/Los_Angeles": { countryCode: "US", lat: 34.05, lon: -118.24 },
  "America/Toronto": { countryCode: "CA", lat: 43.65, lon: -79.38 },
  "America/Sao_Paulo": { countryCode: "BR", lat: -23.55, lon: -46.63 },
  "America/Mexico_City": { countryCode: "MX", lat: 19.43, lon: -99.13 },
  "Australia/Sydney": { countryCode: "AU", lat: -33.87, lon: 151.21 },
  "Australia/Melbourne": { countryCode: "AU", lat: -37.81, lon: 144.96 },
  "Pacific/Auckland": { countryCode: "NZ", lat: -36.85, lon: 174.76 },
  "Africa/Johannesburg": { countryCode: "ZA", lat: -26.2, lon: 28.05 },
  "Africa/Cairo": { countryCode: "EG", lat: 30.04, lon: 31.24 },
};

const getCountryName = (countryCode: string | null): string | null => {
  if (!countryCode || typeof Intl === "undefined" || !("DisplayNames" in Intl)) {
    return null;
  }
  try {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(countryCode)?.toLowerCase() ?? null;
  } catch {
    return null;
  }
};

const getLocaleCountryCode = (): string | null => {
  if (typeof navigator === "undefined" || !navigator.language) return null;
  const parts = navigator.language.split(/[-_]/);
  if (parts.length >= 2 && parts[1].length === 2) {
    return parts[1].toUpperCase();
  }
  return null;
};

const haversineKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export async function getApproximateLocation(): Promise<ApproxLocation> {
  let countryCode: string | null = null;
  let lat: number | null = null;
  let lon: number | null = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch("/api/geo", { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        countryCode?: string | null;
        lat?: number | null;
        lon?: number | null;
      };
      countryCode = data.countryCode ?? null;
      lat = typeof data.lat === "number" ? data.lat : null;
      lon = typeof data.lon === "number" ? data.lon : null;
    }
  } catch {
    // Ignore geo endpoint errors and fall back to timezone/locale.
  }

  if (lat === null || lon === null || !countryCode) {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const tzMatch = tz ? TIMEZONE_FALLBACKS[tz] : undefined;
      if (tzMatch) {
        countryCode ??= tzMatch.countryCode;
        lat ??= tzMatch.lat;
        lon ??= tzMatch.lon;
      }
    } catch {
      // Ignore Intl errors.
    }
  }

  countryCode ??= getLocaleCountryCode();

  return {
    countryCode,
    countryName: getCountryName(countryCode),
    lat,
    lon,
  };
}

export function findStationForLocation(
  stations: Station[],
  loc: ApproxLocation,
  allowDistantFallback: boolean
): { station: Station; index: number } | null {
  if (stations.length === 0) return null;

  const NEARBY_RADIUS_KM = 300;
  let countryMatch: { station: Station; index: number } | null = null;
  let closest: { station: Station; index: number; distKm: number } | null = null;

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const hasCoords = s.geo_lat != null && s.geo_long != null;

    if (loc.lat !== null && loc.lon !== null && hasCoords) {
      const distKm = haversineKm(
        loc.lat,
        loc.lon,
        Number(s.geo_lat),
        Number(s.geo_long)
      );
      if (distKm <= NEARBY_RADIUS_KM) {
        // `stations` is sorted by clickCount desc, so the first nearby hit is also popular.
        return { station: s, index: i };
      }
      if (!closest || distKm < closest.distKm) {
        closest = { station: s, index: i, distKm };
      }
    }

    if (
      !countryMatch &&
      loc.countryName &&
      s.country &&
      (s.country.toLowerCase() === loc.countryName ||
        s.country.toLowerCase().includes(loc.countryName))
    ) {
      countryMatch = { station: s, index: i };
      if (loc.lat === null || loc.lon === null) {
        return countryMatch;
      }
    }
  }

  if (countryMatch) return countryMatch;
  if (allowDistantFallback && closest) {
    return { station: closest.station, index: closest.index };
  }
  return null;
}
