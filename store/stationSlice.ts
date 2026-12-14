import type { StateCreator } from "zustand";
import type { Mood, RadioState, Station } from "@/types/radio.t.ts";
import { getCachedStations, setCachedStations } from "@/utils/cache";
import {
  findStationForLocation,
  getApproximateLocation,
  type ApproxLocation,
} from "@/utils/location";
import { stationMatchesMood } from "@/utils/moods";
import { getLastSelectedStation } from "@/store/playerSlice";
import {
  fetchStations,
  fetchGenres as fetchGenresApi,
} from "@/services/radioApi";
import type { StationSlice } from "@/types/radio.t.ts";

type SliceSet = Parameters<
  StateCreator<RadioState, [], [], StationSlice>
>[0];
type SliceGet = Parameters<
  StateCreator<RadioState, [], [], StationSlice>
>[1];

// Single place where stationsOnMap is derived: genre filter first,
// then mood filter. Genre and mood are mutually exclusive (selecting one
// clears the other), so in practice only one applies at a time.
const applyFilters = (get: SliceGet, set: SliceSet) => {
  const { stations, selectedGenre, selectedMood, favoriteStationIds } = get();

  let filtered = stations;
  if (selectedGenre === "Favorites") {
    const favoriteSet = new Set(favoriteStationIds);
    filtered = filtered.filter((station) =>
      favoriteSet.has(station.stationuuid)
    );
  } else if (selectedGenre && selectedGenre !== "All") {
    const genreToFilter = selectedGenre.toLowerCase();
    filtered = filtered.filter((station) =>
      station.tags.some((tag) => tag.toLowerCase() === genreToFilter)
    );
  }
  if (selectedMood) {
    filtered = filtered.filter((station) =>
      stationMatchesMood(station, selectedMood)
    );
  }
  set({ stationsOnMap: filtered });
};

export const createStationSlice: StateCreator<
  RadioState,
  [],
  [],
  StationSlice
> = (set, get) => ({
  stations: [],
  stationsOnMap: [],
  isLoadingStations: false,
  errorFetchingStations: null,
  genres: [],
  selectedGenre: "All",
  selectedMood: null,
  allStationsLoaded: false,

  fetchAndSetStations: async (autoSelectFirst = false) => {
    // If we're already fetching in the background or have loaded everything, don't start again.
    if (get().isLoadingStations || get().allStationsLoaded) return;

    const selectInitialStation = (stations: Station[]): boolean => {
      const initialId = get().initialStationId;
      if (!initialId) return false;
      const stationIndex = stations.findIndex((s) => s.stationuuid === initialId);
      if (stationIndex === -1) return false;

      const stationToSelect = stations[stationIndex];
      console.log(`Auto-selecting shared station: ${stationToSelect.name}`);
      get().selectStation(stationToSelect, stationIndex, { persist: false });
      // Clear the initial ID so it doesn't get re-selected on a filter change
      get().setInitialStationId(null);
      return true;
    };

    const syncSavedStationIndex = (stations: Station[]) => {
      const current = get().currentStation;
      if (!current) return;
      const idx = stations.findIndex((s) => s.stationuuid === current.stationuuid);
      if (idx !== -1 && get().currentStationIndex !== idx) {
        set({ currentStationIndex: idx });
      }
    };

    // Priority 2 (when no ?station= URL param): immediately restore previously selected station.
    const savedStation =
      autoSelectFirst && !get().initialStationId && !get().currentStation
        ? getLastSelectedStation()
        : null;
    if (savedStation) {
      get().selectStation(savedStation, 0, { persist: false });
    }

    // Priority 3 (first-time visitor): detect approximate location via headers/timezone/locale.
    const locationPromise: Promise<ApproxLocation> | null =
      autoSelectFirst && !get().initialStationId && !savedStation
        ? getApproximateLocation()
        : null;

    const cachedStations = await getCachedStations();
    if (cachedStations) {
      console.log(
        `Loading ${cachedStations.length} stations directly from cache.`
      );
      set({
        stations: cachedStations,
        stationsOnMap: cachedStations,
        isLoadingStations: false,
        allStationsLoaded: true,
      });
      if (selectInitialStation(cachedStations)) {
        return;
      }
      if (savedStation) {
        syncSavedStationIndex(cachedStations);
        return;
      }
      if (autoSelectFirst && cachedStations.length > 0 && !get().currentStation) {
        const loc = locationPromise ? await locationPromise : null;
        const match = loc
          ? findStationForLocation(cachedStations, loc, true)
          : null;
        if (!get().currentStation) {
          if (match) {
            get().selectStation(match.station, match.index, { persist: false });
          } else {
            get().selectStation(cachedStations[0], 0, { persist: false });
          }
        }
      }
      return;
    }

    // Only show the main "Loading..." overlay if it's the very first fetch.
    if (get().stations.length === 0) {
      set({ isLoadingStations: true, errorFetchingStations: null });
    }

    const FIRST_CHUNK_SIZE = 500;
    const CHUNK_SIZE = 1000;
    const CONCURRENCY = 6;
    const MAP_SYNC_INTERVAL = 5000;
    set({ selectedGenre: "All", selectedMood: null });

    const hasActiveFilter = () => {
      const { selectedGenre, selectedMood } = get();
      return (
        (selectedGenre !== null && selectedGenre !== "All") ||
        selectedMood !== null
      );
    };

    let resolvedLocation: ApproxLocation | null = null;
    if (locationPromise) {
      void locationPromise.then((loc) => {
        resolvedLocation = loc;
      });
    }

    const resolveInitialSelection = async (
      candidates: Station[],
      isComplete: boolean
    ) => {
      const matchedShared = selectInitialStation(candidates);
      if (matchedShared) return;

      if (savedStation) {
        syncSavedStationIndex(candidates);
        return;
      }

      if (!autoSelectFirst || get().currentStation || candidates.length === 0) {
        return;
      }
      // If a shared ?station= URL was requested, wait for remaining chunks before
      // falling back so playback doesn't abruptly switch mid-load.
      if (get().initialStationId && !isComplete) {
        return;
      }

      if (locationPromise && !resolvedLocation) {
        resolvedLocation = await locationPromise;
      }
      if (get().currentStation) return;

      const locMatch = resolvedLocation
        ? findStationForLocation(candidates, resolvedLocation, isComplete)
        : null;
      if (locMatch) {
        get().selectStation(locMatch.station, locMatch.index, { persist: false });
      } else if (isComplete || !resolvedLocation) {
        get().selectStation(candidates[0], 0, { persist: false });
      }
    };

    try {
      // 1. Fetch the top 500 stations first so the loading overlay clears faster.
      const firstChunk = await fetchStations(FIRST_CHUNK_SIZE, 0);
      if (firstChunk.length === 0) {
        set({
          isLoadingStations: false,
          errorFetchingStations: "No stations available right now. Please try again.",
        });
        return;
      }
      const singleChunkDone = firstChunk.length < FIRST_CHUNK_SIZE;

      set({
        stations: firstChunk,
        stationsOnMap: firstChunk,
        isLoadingStations: false,
        allStationsLoaded: singleChunkDone,
      });
      await resolveInitialSelection(firstChunk, singleChunkDone);

      if (singleChunkDone) {
        console.log(`All stations loaded. Total: ${firstChunk.length}`);
        await setCachedStations(firstChunk);
        return;
      }

      // 2. Fetch remaining 1,000-station chunks with a sliding concurrency pool.
      //    Update `stations` as each chunk finishes so LoadingCounter increments
      //    smoothly, while batching `stationsOnMap` updates every ~5,000 stations.
      const chunksByIndex = new Map<number, Station[]>([[0, firstChunk]]);
      let nextChunkIndex = 1;
      let endChunkIndex = Infinity;
      let lastMapSyncCount = firstChunk.length;

      const buildOrderedStations = (maxIndex: number): Station[] => {
        const ordered: Station[] = [];
        const indices = Array.from(chunksByIndex.keys())
          .filter((idx) => idx <= maxIndex)
          .sort((a, b) => a - b);
        for (const idx of indices) {
          const chunk = chunksByIndex.get(idx);
          if (chunk) ordered.push(...chunk);
        }
        return ordered;
      };

      const worker = async () => {
        while (true) {
          const chunkIndex = nextChunkIndex++;
          if (chunkIndex > endChunkIndex) break;

          const offset = FIRST_CHUNK_SIZE + (chunkIndex - 1) * CHUNK_SIZE;
          const chunk = await fetchStations(CHUNK_SIZE, offset);
          if (chunkIndex > endChunkIndex) break;

          if (chunk.length < CHUNK_SIZE) {
            endChunkIndex = Math.min(endChunkIndex, chunkIndex);
          }

          if (chunk.length > 0) {
            chunksByIndex.set(chunkIndex, chunk);
            const updatedStations = buildOrderedStations(endChunkIndex);
            const filtered = hasActiveFilter();
            const shouldSyncMap =
              !filtered &&
              updatedStations.length - lastMapSyncCount >= MAP_SYNC_INTERVAL;

            if (shouldSyncMap) {
              lastMapSyncCount = updatedStations.length;
            }

            set({
              stations: updatedStations,
              ...(shouldSyncMap ? { stationsOnMap: updatedStations } : {}),
            });

            if (filtered) {
              applyFilters(get, set);
            }

            // Check shared station / location match against all loaded stations.
            void resolveInitialSelection(updatedStations, false);
          }

          if (chunk.length < CHUNK_SIZE) break;
        }
      };

      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

      const finalStations = buildOrderedStations(endChunkIndex);
      const filtered = hasActiveFilter();
      set({
        stations: finalStations,
        allStationsLoaded: true,
        ...(filtered ? {} : { stationsOnMap: finalStations }),
      });
      if (filtered) {
        applyFilters(get, set);
      }

      await resolveInitialSelection(finalStations, true);
      console.log(`All stations loaded. Total: ${finalStations.length}`);
      await setCachedStations(finalStations);
    } catch (error) {
      console.warn("Error during incremental fetch:", error);
      set({
        errorFetchingStations: "Failed to fetch stations",
        isLoadingStations: false,
        allStationsLoaded: true, // Stop trying on error
      });
    }
  },

  fetchGenres: async () => {
    const genres = await fetchGenresApi();
    set({ genres: ["All", "Favorites", ...genres] });
  },

  setSelectedGenre: (genre: string | null) => {
    if (get().selectedGenre === genre && get().selectedMood === null) return;
    // Genre and mood are mutually exclusive filters.
    set({ selectedGenre: genre, selectedMood: null });
    get().filterStationsByGenre();
  },

  setSelectedMood: (mood: Mood | null) => {
    if (get().selectedMood === mood) return;
    // Genre and mood are mutually exclusive filters.
    set({ selectedMood: mood, selectedGenre: "All" });
    get().filterStationsByGenre();
  },

  filterStationsByGenre: () => {
    applyFilters(get, set);
  },
});
