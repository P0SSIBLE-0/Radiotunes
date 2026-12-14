// src/store/playerSlice.ts
import type { StateCreator } from "zustand";
import type { RadioState, PlayerSlice } from "../types/radio.t";
import { Howl } from "howler";
import { recordStationClick } from "@/services/radioApi";
import { searchStations as searchStationsApi } from "@/services/radioApi";

const formatPlaybackError = (stationName: string, err: unknown): string => {
  const code = typeof err === "number" ? err : undefined;
  switch (code) {
    case 1:
      return `Playback aborted for "${stationName}".`;
    case 2:
      return `Network error while loading "${stationName}".`;
    case 3:
      return `Audio format unsupported for "${stationName}".`;
    case 4:
      return `"${stationName}" stream is currently unavailable.`;
    default:
      return `Couldn't play "${stationName}".`;
  }
};

export const createPlayerSlice: StateCreator<
  RadioState,
  [],
  [],
  PlayerSlice
> = (set, get) => ({
  currentStation: null,
  currentStationIndex: null,
  isPlaying: false,
  isLoading: false,
  isSearching: false,
  errorFetchingStations: null,
  filteredStations: [],
  initialStationId: null,
  setInitialStationId: (stationId: string | null) => {
    set({ initialStationId: stationId });
  },
  searchStations: async (query: string) => {
    set({ isSearching: true });
    try {
      const stations = await searchStationsApi(query);
      set({ filteredStations: stations, isSearching: false });
    } catch (error) {
      console.warn("Error searching stations:", error);
      set({
        isSearching: false,
      });
    }
  },
  currentSound: null,
  volume: 0.5,

  cleanupCurrentSound: () => {
    get().currentSound?.unload();
    set({
      currentSound: null,
      isPlaying: false,
      isLoading: false,
      errorFetchingStations: null,
    });
  },

  selectStation: (station, index) => {
    get().cleanupCurrentSound();
    const sources = Array.from(
      new Set(
        [station.url_resolved, station.url].filter(
          (u): u is string => Boolean(u && u.trim())
        )
      )
    );

    if (sources.length === 0) {
      set({
        currentStation: station,
        currentStationIndex: index,
        currentSound: null,
        isLoading: false,
        isPlaying: false,
        errorFetchingStations: `"${station.name}" has no playable stream URL.`,
      });
      return;
    }

    const newSound = new Howl({
      src: sources,
      html5: true,
      format: ["mp3", "aac", "ogg", "mpeg"],
      volume: get().volume,
      onload: () => {
        if (get().currentSound !== newSound) return;
        set({ isLoading: false });
      },
      onplay: () => {
        if (get().currentSound !== newSound) return;
        set({ isPlaying: true, isLoading: false, errorFetchingStations: null });
      },
      onpause: () => {
        if (get().currentSound !== newSound) return;
        set({ isPlaying: false });
      },
      onstop: () => {
        if (get().currentSound !== newSound) return;
        set({ isPlaying: false, isLoading: false });
      },
      onloaderror: (_, err) => {
        if (get().currentSound !== newSound) return;
        console.warn(`Howler load error for station "${station.name}":`, err);
        newSound.unload();
        set({
          currentSound: null,
          isLoading: false,
          isPlaying: false,
          errorFetchingStations: formatPlaybackError(station.name, err),
        });
      },
      onplayerror: (_, err) => {
        if (get().currentSound !== newSound) return;
        console.warn(`Howler play error for station "${station.name}":`, err);
        newSound.unload();
        set({
          currentSound: null,
          isLoading: false,
          isPlaying: false,
          errorFetchingStations: formatPlaybackError(station.name, err),
        });
      },
    });
    set({
      currentStation: station,
      currentStationIndex: index,
      currentSound: newSound,
      errorFetchingStations: null,
    });
    recordStationClick(station.stationuuid);
  },
  setVolume: (volume: number) => {
    set({ volume });
    get().currentSound?.volume(volume);
  },

  play: async () => {
    let sound = get().currentSound;
    if (!sound) {
      const { currentStation, currentStationIndex } = get();
      if (!currentStation || currentStationIndex === null) return;
      get().selectStation(currentStation, currentStationIndex);
      sound = get().currentSound;
      if (!sound) return;
    }
    set({ isLoading: true, errorFetchingStations: null });
    try {
      sound.play();
    } catch (err) {
      console.warn("Unable to start playback:", err);
      set({ isLoading: false, isPlaying: false });
    }
  },

  pause: () => {
    get().currentSound?.pause();
    set({isPlaying:false})
  },

  togglePlayPause: () => {
    if (get().isPlaying) {
      get().pause();
    } else {
      get().play();
    }
  },

  playNextStation: () => {
    const { stations, currentStationIndex } = get();
    if (stations.length > 0 && currentStationIndex !== null) {
      const nextIndex = (currentStationIndex + 1) % stations.length;
      get().selectStation(stations[nextIndex], nextIndex);
      get().play().catch(console.warn);
    }
  },

  playRandomStation: () => {
    const { stationsOnMap, currentStation } = get();
    if (stationsOnMap.length === 0) return;
    let randomIndex;
    do {
      randomIndex = Math.floor(Math.random() * stationsOnMap.length);
    } while (
      stationsOnMap.length > 1 &&
      stationsOnMap[randomIndex].stationuuid === currentStation?.stationuuid
    );
    get().selectStation(stationsOnMap[randomIndex], randomIndex);
    get().play().catch(console.warn);
  },
});
