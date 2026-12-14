// src/store/playerSlice.ts
import type { StateCreator } from "zustand";
import type { RadioState, PlayerSlice, Station } from "../types/radio.t";
import { Howl } from "howler";
import type HlsType from "hls.js";
import { recordStationClick } from "@/services/radioApi";
import { searchStations as searchStationsApi } from "@/services/radioApi";

const MAX_SEARCH_RESULTS = 50;
const isHlsUrl = (url: string): boolean => /\.m3u8(\?|$|#)/i.test(url);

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
          errorFetchingStations: null,
        });
        recordStationClick(station.stationuuid);

        void (async () => {
          try {
            const { default: Hls } = await import("hls.js");
            if (token !== hlsSetupToken) return;

            if (!Hls.isSupported()) {
              pendingHlsSetup = false;
              set({
                isLoading: false,
                isPlaying: false,
                errorFetchingStations: formatPlaybackError(station.name, 4),
              });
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
              set({
                isLoading: false,
                isPlaying: false,
                errorFetchingStations: formatPlaybackError(station.name, 4),
              });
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
              set({
                isLoading: false,
                isPlaying: false,
                errorFetchingStations: formatPlaybackError(station.name, 4),
              });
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
            set({
              isLoading: false,
              isPlaying: false,
              errorFetchingStations: formatPlaybackError(station.name, 4),
            });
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
      onend: () => {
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
    if (activeHls) {
      activeHls.audio.volume = volume;
    }
  },

  play: async () => {
    if (pendingHlsSetup) {
      pendingHlsAutoPlay = true;
      set({ isLoading: true, errorFetchingStations: null });
      return;
    }
    if (activeHls) {
      set({ isLoading: true, errorFetchingStations: null });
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
      get().selectStation(currentStation, currentStationIndex);
      if (pendingHlsSetup) {
        pendingHlsAutoPlay = true;
        set({ isLoading: true, errorFetchingStations: null });
        return;
      }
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
    pendingHlsAutoPlay = false;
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
});
