
import { get, set, del } from 'idb-keyval';
import type { Station } from '../types/radio.t';

const CACHE_KEY = 'stations-cache-v2';
const LEGACY_STATIONS_KEY = 'stations-data';
const LEGACY_TIMESTAMP_KEY = 'stations-timestamp';
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 1 day

interface CachedStationsPayload {
  timestamp: number;
  stations: Station[];
}

export const setCachedStations = async (stations: Station[]): Promise<void> => {
  if (stations.length === 0) return;
  try {
    await set(CACHE_KEY, { timestamp: Date.now(), stations } satisfies CachedStationsPayload);
    // Clean up legacy two-key entries if present so storage stays lean.
    void Promise.all([del(LEGACY_STATIONS_KEY), del(LEGACY_TIMESTAMP_KEY)]).catch(() => {});
    console.log(`Successfully cached ${stations.length} stations in IndexedDB.`);
  } catch (error) {
    console.warn("Error writing to IndexedDB cache:", error);
  }
};

export const getCachedStations = async (): Promise<Station[] | null> => {
  try {
    const cached = await get<CachedStationsPayload>(CACHE_KEY);
    if (
      !cached ||
      !cached.timestamp ||
      !Array.isArray(cached.stations) ||
      cached.stations.length === 0
    ) {
      return null;
    }
    if (Date.now() - cached.timestamp > CACHE_DURATION) {
      console.log("IndexedDB cache has expired. Clearing stale data.");
      await del(CACHE_KEY);
      return null;
    }
    console.log("Found valid cache in IndexedDB.");
    return cached.stations;
  } catch (error) {
    console.warn("Error reading from IndexedDB cache:", error);
    return null;
  }
};