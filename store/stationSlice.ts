import type { StateCreator } from "zustand";
import type { Mood, RadioState, Station } from "@/types/radio.t.ts";
import { getCachedStations, setCachedStations } from "@/utils/cache";
import { stationMatchesMood } from "@/utils/moods";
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
    filtered = filtered.filter((station) =>
      favoriteStationIds.includes(station.stationuuid)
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
      get().selectStation(stationToSelect, stationIndex);
      // Clear the initial ID so it doesn't get re-selected on a filter change
      get().setInitialStationId(null);
      return true;
    };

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
      if (
        !selectInitialStation(cachedStations) &&
        autoSelectFirst &&
        cachedStations.length > 0 &&
        !get().currentStation
      ) {
        get().selectStation(cachedStations[0], 0);
      }
      return;
    }

    // Only show the main "Loading..." overlay if it's the very first fetch.
    if (get().stations.length === 0) {
      set({ isLoadingStations: true, errorFetchingStations: null });
    }

    const FIRST_CHUNK_SIZE = 1000;
    const BATCH_CHUNK_SIZE = 2500;
    const CONCURRENCY = 3;
    set({ selectedGenre: "All", selectedMood: null });

    const appendStations = (newStations: Station[]) => {
      const { selectedGenre, selectedMood } = get();
      const hasActiveFilter =
        (selectedGenre !== null && selectedGenre !== "All") ||
        selectedMood !== null;

      set((state) => ({
        stations: [...state.stations, ...newStations],
        ...(hasActiveFilter
          ? {}
          : { stationsOnMap: [...state.stationsOnMap, ...newStations] }),
      }));

      if (hasActiveFilter) {
        applyFilters(get, set);
      }
    };

    const resolveInitialSelection = (allLoaded: Station[], isComplete: boolean) => {
      const matched = selectInitialStation(allLoaded);
      if (matched || !autoSelectFirst || get().currentStation || allLoaded.length === 0) {
        return;
      }
      // If a shared ?station= URL was requested, wait for remaining chunks before
      // falling back to the first station so playback doesn't abruptly switch mid-load.
      if (!get().initialStationId || isComplete) {
        get().selectStation(allLoaded[0], 0);
      }
    };

    try {
      // 1. Fetch the top 1,000 stations first for fast initial render and interaction.
      const firstChunk = await fetchStations(FIRST_CHUNK_SIZE, 0);
      const accumulated = [...firstChunk];
      const singleChunkDone = firstChunk.length < FIRST_CHUNK_SIZE;

      set({
        stations: firstChunk,
        stationsOnMap: firstChunk,
        isLoadingStations: false,
        allStationsLoaded: singleChunkDone,
      });
      resolveInitialSelection(accumulated, singleChunkDone);

      if (singleChunkDone) {
        console.log(`All stations loaded. Total: ${accumulated.length}`);
        await setCachedStations(accumulated);
        return;
      }

      // 2. Fetch remaining stations in bounded concurrent batches so MapLibre
      //    only re-tiles a few times instead of once per 1,000-station chunk.
      let nextOffset = firstChunk.length;
      let done = false;

      while (!done) {
        const offsets = Array.from(
          { length: CONCURRENCY },
          (_, i) => nextOffset + i * BATCH_CHUNK_SIZE
        );
        const chunks = await Promise.all(
          offsets.map((offset) => fetchStations(BATCH_CHUNK_SIZE, offset))
        );

        const batchStations: Station[] = [];
        for (const chunk of chunks) {
          batchStations.push(...chunk);
          if (chunk.length < BATCH_CHUNK_SIZE) {
            done = true;
            break;
          }
        }

        if (batchStations.length > 0) {
          accumulated.push(...batchStations);
          appendStations(batchStations);
        }

        if (done) {
          set({ allStationsLoaded: true });
          resolveInitialSelection(accumulated, true);
          console.log(`All stations loaded. Total: ${accumulated.length}`);
          await setCachedStations(accumulated);
        } else {
          resolveInitialSelection(accumulated, false);
          nextOffset += CONCURRENCY * BATCH_CHUNK_SIZE;
        }
      }
    } catch (error) {
      console.error("Error during incremental fetch:", error);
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
    // Genre and mood are mutually exclusive filters.
    set({ selectedGenre: genre, selectedMood: null });
    get().filterStationsByGenre();
  },

  setSelectedMood: (mood: Mood | null) => {
    // Genre and mood are mutually exclusive filters.
    set({ selectedMood: mood, selectedGenre: "All" });
    get().filterStationsByGenre();
  },

  filterStationsByGenre: () => {
    applyFilters(get, set);
  },
});
