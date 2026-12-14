// src/store/playerSlice.ts
import type { StateCreator } from "zustand";
import type { RadioState, PlayerSlice, Station } from "../types/radio.t";
import { Howl } from "howler";
import type HlsType from "hls.js";
import { recordStationClick } from "@/services/radioApi";
import { searchStations as searchStationsApi } from "@/services/radioApi";

const MAX_SEARCH_RESULTS = 50;
const LAST_STATION_KEY = "last_selected_station";
const isHlsUrl = (url: string): boolean => /\.m3u8(\?|$|#)/i.test(url);

export const getLastSelectedStation = (): Station | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_STATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Station> | null;
    if (
      !parsed ||
      typeof parsed.stationuuid !== "string" ||
      typeof parsed.name !== "string" ||
      (!parsed.url_resolved && !parsed.url)
    ) {
      return null;
    }
    return {
      stationuuid: parsed.stationuuid,
      name: parsed.name,
      url: parsed.url ?? "",
      url_resolved: parsed.url_resolved ?? "",
      favicon: parsed.favicon ?? "",
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      country: parsed.country ?? "",
      geo_lat: parsed.geo_lat ?? null,
      geo_long: parsed.geo_long ?? null,
    };
  } catch {
    return null;
  }
};

const saveLastSelectedStation = (station: Station): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_STATION_KEY, JSON.stringify(station));
  } catch {
    // Ignore storage quota / private browsing errors.
  }
};

const clearLastSelectedStationIfMatch = (stationUuid: string): void => {
  if (typeof window === "undefined") return;
  try {
    const saved = getLastSelectedStation();
    if (saved?.stationuuid === stationUuid) {
      window.localStorage.removeItem(LAST_STATION_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
};

let latestSearchToken = 0;

interface HlsController {
  audio: HTMLAudioElement;
  hls: HlsType | null;
  destroy: () => void;
}

let activeHls: HlsController | null = null;
let hlsSetupToken = 0;
let pendingHlsSetup = false;
let pendingHlsAutoPlay = false;
let lastWorkingStation: { station: Station; index: number } | null = null;
let currentStationFailed = false;
let playbackRequestedForCurrent = false;
let revertedDuringSelect = false;

const searchStationsLocally = (stations: Station[], rawQuery: string): Station[] => {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const prefixMatches: Station[] = [];
  const otherMatches: Station[] = [];

  for (const station of stations) {
    const name = station.name.toLowerCase();
    if (name.startsWith(q)) {
      prefixMatches.push(station);
    } else if (
      name.includes(q) ||
      station.country.toLowerCase().includes(q) ||
      station.tags.some((t) => t.includes(q))
    ) {
      otherMatches.push(station);
    }

    if (prefixMatches.length >= MAX_SEARCH_RESULTS) break;
  }

  return [...prefixMatches, ...otherMatches].slice(0, MAX_SEARCH_RESULTS);
};

const truncateName = (name: string, max = 16): string =>
  name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;

const formatPlaybackError = (stationName: string, err: unknown): string => {
  const shortName = truncateName(stationName, 24);
  const code = typeof err === "number" ? err : undefined;
  switch (code) {
    case 1:
      return `Playback aborted: ${shortName}`;
    case 2:
      return `Network error: ${shortName}`;
    case 3:
      return `Unsupported audio: ${shortName}`;
    case 4:
      return `${shortName} unavailable`;
    default:
      return `Couldn't play ${shortName}`;
  }
};

export const createPlayerSlice: StateCreator<
  RadioState,
  [],
  [],
  PlayerSlice
> = (set, get) => {
  const cleanupAudioInternal = (preserveError = false) => {
    hlsSetupToken++;
    pendingHlsSetup = false;
    pendingHlsAutoPlay = false;
    activeHls?.destroy();
    activeHls = null;

    get().currentSound?.unload();
    set({
      currentSound: null,
      isPlaying: false,
      isLoading: false,
      ...(preserveError ? {} : { errorFetchingStations: null }),
    });
  };

  const playInternal = async (preserveError = false) => {
    playbackRequestedForCurrent = true;
    if (pendingHlsSetup) {
      pendingHlsAutoPlay = true;
      set({
        isLoading: true,
        ...(preserveError ? {} : { errorFetchingStations: null }),
      });
      return;
    }
    if (activeHls) {
      set({
        isLoading: true,
        ...(preserveError ? {} : { errorFetchingStations: null }),
      });
      try {
        await activeHls.audio.play();
      } catch (err) {
        console.warn("Unable to start HLS playback:", err);
        set({ isLoading: false, isPlaying: false });
      }
      return;
    }

    let sound = get().currentSound;
    if (!sound) {
      const { currentStation, currentStationIndex } = get();
      if (!currentStation || currentStationIndex === null) return;
      selectStationInternal(currentStation, currentStationIndex, {
        preserveError,
      });
      if (pendingHlsSetup) {
        pendingHlsAutoPlay = true;
        set({
          isLoading: true,
          ...(preserveError ? {} : { errorFetchingStations: null }),
        });
        return;
      }
      sound = get().currentSound;
      if (!sound) return;
    }
    set({
      isLoading: true,
      ...(preserveError ? {} : { errorFetchingStations: null }),
    });
    try {
      sound.play();
    } catch (err) {
      console.warn("Unable to start playback:", err);
      set({ isLoading: false, isPlaying: false });
    }
  };

  const handleStationUnavailable = (
    failedStation: Station,
    err: unknown,
    fallbackShouldPlay: boolean
  ) => {
    currentStationFailed = true;
    const baseMessage = formatPlaybackError(failedStation.name, err);
    const fallback = lastWorkingStation;

    if (fallback && fallback.station.stationuuid !== failedStation.stationuuid) {
      // Clear before falling back so if the fallback station also fails, we don't loop.
      lastWorkingStation = null;
      revertedDuringSelect = true;
      saveLastSelectedStation(fallback.station);
      selectStationInternal(fallback.station, fallback.index, {
        isFallback: true,
        preserveError: true,
        skipRecordClick: true,
        persist: false,
      });
      set({
        errorFetchingStations: `${truncateName(failedStation.name)} unavailable · back to ${truncateName(fallback.station.name)}`,
      });
      if (fallbackShouldPlay) {
        void playInternal(true);
      }
      return;
    }

    clearLastSelectedStationIfMatch(failedStation.stationuuid);

    set({
      currentSound: null,
      isLoading: false,
      isPlaying: false,
      errorFetchingStations: baseMessage,
    });
  };

  const selectStationInternal = (
    station: Station,
    index: number,
    options?: {
      isFallback?: boolean;
      preserveError?: boolean;
      skipRecordClick?: boolean;
      persist?: boolean;
    }
  ) => {
    const prevStation = get().currentStation;
    const prevIndex = get().currentStationIndex;
    const prevWasActive = get().isPlaying || get().isLoading;

    if (
      !options?.isFallback &&
      prevStation &&
      prevIndex !== null &&
      !currentStationFailed &&
      prevStation.stationuuid !== station.stationuuid
    ) {
      lastWorkingStation = { station: prevStation, index: prevIndex };
    }

    currentStationFailed = false;
    playbackRequestedForCurrent = false;
    if (!options?.isFallback) {
      revertedDuringSelect = false;
    }
    if (options?.persist !== false) {
      saveLastSelectedStation(station);
    }
    cleanupAudioInternal(options?.preserveError);

    const sources = Array.from(
      new Set(
        [station.url_resolved, station.url].filter(
          (u): u is string => Boolean(u && u.trim())
        )
      )
    );

    if (sources.length === 0) {
      handleStationUnavailable(station, undefined, prevWasActive);
      return;
    }

    if (isHlsUrl(sources[0]) && typeof window !== "undefined") {
      const hlsSource = sources[0];
      const probe = document.createElement("audio");
      const canPlayNatively = Boolean(
        probe.canPlayType("application/vnd.apple.mpegurl")
      );

      if (!canPlayNatively) {
        const token = ++hlsSetupToken;
        pendingHlsSetup = true;
        pendingHlsAutoPlay = false;

        set({
          currentStation: station,
          currentStationIndex: index,
          currentSound: null,
          ...(options?.preserveError ? {} : { errorFetchingStations: null }),
        });
        if (!options?.skipRecordClick) {
          recordStationClick(station.stationuuid);
        }

        void (async () => {
          try {
            const { default: Hls } = await import("hls.js");
            if (token !== hlsSetupToken) return;

            if (!Hls.isSupported()) {
              pendingHlsSetup = false;
              handleStationUnavailable(
                station,
                4,
                playbackRequestedForCurrent || prevWasActive
              );
              return;
            }

            const audio = new Audio();
            audio.volume = get().volume;
            const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
            let recoveredMedia = false;

            const destroy = () => {
              audio.pause();
              audio.removeAttribute("src");
              audio.load();
              hls.destroy();
            };

            const onPlaying = () => {
              if (token !== hlsSetupToken) return;
              lastWorkingStation = { station, index };
              currentStationFailed = false;
              set({ isPlaying: true, isLoading: false, errorFetchingStations: null });
            };
            const onPause = () => {
              if (token !== hlsSetupToken) return;
              set({ isPlaying: false });
            };
            const onEnded = () => {
              if (token !== hlsSetupToken) return;
              set({ isPlaying: false, isLoading: false });
            };
            const onAudioError = () => {
              if (token !== hlsSetupToken) return;
              console.warn(`HLS audio error for station "${station.name}"`);
              destroy();
              activeHls = null;
              handleStationUnavailable(
                station,
                4,
                playbackRequestedForCurrent || prevWasActive
              );
            };

            audio.addEventListener("playing", onPlaying);
            audio.addEventListener("pause", onPause);
            audio.addEventListener("ended", onEnded);
            audio.addEventListener("error", onAudioError);

            hls.on(Hls.Events.ERROR, (_, data) => {
              if (token !== hlsSetupToken || !data.fatal) return;
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
                recoveredMedia = true;
                hls.recoverMediaError();
                return;
              }
              console.warn(`HLS fatal error for station "${station.name}":`, data.details);
              destroy();
              activeHls = null;
              handleStationUnavailable(
                station,
                4,
                playbackRequestedForCurrent || prevWasActive
              );
            });

            hls.loadSource(hlsSource);
            hls.attachMedia(audio);

            activeHls = {
              audio,
              hls,
              destroy: () => {
                audio.removeEventListener("playing", onPlaying);
                audio.removeEventListener("pause", onPause);
                audio.removeEventListener("ended", onEnded);
                audio.removeEventListener("error", onAudioError);
                destroy();
              },
            };
            pendingHlsSetup = false;

            if (pendingHlsAutoPlay) {
              pendingHlsAutoPlay = false;
              try {
                await audio.play();
              } catch (playErr) {
                if (token !== hlsSetupToken) return;
                if (playErr instanceof DOMException && playErr.name === "NotAllowedError") {
                  set({ isLoading: false, isPlaying: false });
                  return;
                }
                throw playErr;
              }
            }
          } catch (err) {
            if (token !== hlsSetupToken) return;
            pendingHlsSetup = false;
            pendingHlsAutoPlay = false;
            console.warn(`Failed to start HLS stream for "${station.name}":`, err);
            handleStationUnavailable(
              station,
              4,
              playbackRequestedForCurrent || prevWasActive
            );
          }
        })();
        return;
      }
    }

    const newSound = new Howl({
      src: sources,
      html5: true,
      format: ["mp3", "aac", "ogg", "mpeg", "m3u8"],
      volume: get().volume,
      onload: () => {
        if (get().currentSound !== newSound) return;
        lastWorkingStation = { station, index };
        set({ isLoading: false });
      },
      onplay: () => {
        if (get().currentSound !== newSound) return;
        lastWorkingStation = { station, index };
        currentStationFailed = false;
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
      onend: () => {
        if (get().currentSound !== newSound) return;
        set({ isPlaying: false, isLoading: false });
      },
      onloaderror: (_, err) => {
        if (get().currentSound !== newSound) return;
        console.warn(`Howler load error for station "${station.name}":`, err);
        newSound.unload();
        handleStationUnavailable(
          station,
          err,
          playbackRequestedForCurrent || prevWasActive
        );
      },
      onplayerror: (_, err) => {
        if (get().currentSound !== newSound) return;
        console.warn(`Howler play error for station "${station.name}":`, err);
        newSound.unload();
        handleStationUnavailable(
          station,
          err,
          playbackRequestedForCurrent || prevWasActive
        );
      },
    });
    set({
      currentStation: station,
      currentStationIndex: index,
      currentSound: newSound,
      ...(options?.preserveError ? {} : { errorFetchingStations: null }),
    });
    if (!options?.skipRecordClick) {
      recordStationClick(station.stationuuid);
    }
  };

  return {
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
    const searchToken = ++latestSearchToken;
    const trimmed = query.trim();
    if (!trimmed) {
      set({ filteredStations: [], isSearching: false });
      return;
    }

    const { stations, allStationsLoaded } = get();
    if (stations.length > 0) {
      const localResults = searchStationsLocally(stations, trimmed);
      if (allStationsLoaded || localResults.length >= 10) {
        set({ filteredStations: localResults, isSearching: false });
        return;
      }
      // Show instant local matches immediately while augmenting from the API if still loading.
      set({ filteredStations: localResults, isSearching: localResults.length === 0 });
    } else {
      set({ isSearching: true });
    }

    try {
      const remoteResults = await searchStationsApi(trimmed);
      if (searchToken !== latestSearchToken) return;
      set({ filteredStations: remoteResults, isSearching: false });
    } catch (error) {
      if (searchToken !== latestSearchToken) return;
      console.warn("Error searching stations:", error);
      set({ isSearching: false });
    }
  },
  currentSound: null,
  volume: 0.5,

  cleanupCurrentSound: () => {
    cleanupAudioInternal(false);
  },

  selectStation: (station, index, options) => {
    selectStationInternal(station, index, { persist: options?.persist });
  },
  setVolume: (volume: number) => {
    set({ volume });
    get().currentSound?.volume(volume);
    if (activeHls) {
      activeHls.audio.volume = volume;
    }
  },

  play: async () => {
    if (revertedDuringSelect) {
      revertedDuringSelect = false;
      if (!get().isLoading && !get().isPlaying) {
        await playInternal(true);
      }
      return;
    }
    await playInternal(false);
  },

  pause: () => {
    pendingHlsAutoPlay = false;
    playbackRequestedForCurrent = false;
    if (activeHls) {
      activeHls.audio.pause();
    }
    get().currentSound?.pause();
    set({ isPlaying: false, isLoading: false });
  },

  togglePlayPause: () => {
    if (get().isPlaying) {
      get().pause();
    } else {
      get().play();
    }
  },

  playNextStation: () => {
    const { stationsOnMap, stations, currentStation } = get();
    const list = stationsOnMap.length > 0 ? stationsOnMap : stations;
    if (list.length === 0) return;
    const currentIndex = currentStation
      ? list.findIndex((s) => s.stationuuid === currentStation.stationuuid)
      : -1;
    const nextIndex = (currentIndex + 1) % list.length;
    get().selectStation(list[nextIndex], nextIndex);
    get().play().catch(console.warn);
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
};
};
