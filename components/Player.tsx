import React, { useState, useEffect } from "react";
import { useAppStore } from "@/store/index";
import { motion, AnimatePresence } from "motion/react";
import {
  Play,
  Pause,
  Heart,
  MapPin,
  Moon,
  Shuffle,
  Maximize2,
  Minimize2,
  Loader2,
  Share2,
} from "lucide-react";
import Filters from "./Filters";
import Volume from "./Volume";
import toast from 'react-hot-toast';

const getCurrentTime = () =>
  new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

const LiveClock: React.FC = React.memo(() => {
  const [time, setTime] = useState(getCurrentTime);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const msUntilNextMinute = (60 - new Date().getSeconds()) * 1000;
    const timeoutId = setTimeout(() => {
      setTime(getCurrentTime());
      intervalId = setInterval(() => setTime(getCurrentTime()), 60_000);
    }, msUntilNextMinute);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId !== undefined) clearInterval(intervalId);
    };
  }, []);

  return <span className="font-mono text-sm">{time}</span>;
});
LiveClock.displayName = "LiveClock";

const Player: React.FC = () => {
  const [isExpanded, setIsExpanded] = useState(false);
  const currentStation = useAppStore((s) => s.currentStation);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const isLoading = useAppStore((s) => s.isLoading);
  const errorFetchingStations = useAppStore((s) => s.errorFetchingStations);
  const favoriteStationIds = useAppStore((s) => s.favoriteStationIds);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const play = useAppStore((s) => s.play);
  const pause = useAppStore((s) => s.pause);
  const playNextStation = useAppStore((s) => s.playNextStation);
  const playRandomStation = useAppStore((s) => s.playRandomStation);
  const locateCurrentStation = useAppStore((s) => s.locateCurrentStation);
  const toggleDarkMode = useAppStore((s) => s.toggleDarkMode);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const setVolume = useAppStore((s) => s.setVolume);
  const volume = useAppStore((s) => s.volume);

  // OS Media Session integration (lock screen / hardware media keys)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;

    if (currentStation && typeof MediaMetadata !== "undefined") {
      mediaSession.metadata = new MediaMetadata({
        title: currentStation.name,
        artist: currentStation.country || "Radiotunes",
        album: "Radiotunes",
        artwork: currentStation.favicon ? [{ src: currentStation.favicon }] : [],
      });
    } else if (!currentStation) {
      mediaSession.metadata = null;
    }

    mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [currentStation, isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    const safeSetActionHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported Media Session actions in older WebViews.
      }
    };

    safeSetActionHandler("play", () => {
      play().catch(console.warn);
    });
    safeSetActionHandler("pause", () => {
      pause();
    });
    safeSetActionHandler("nexttrack", () => {
      playNextStation();
    });

    return () => {
      safeSetActionHandler("play", null);
      safeSetActionHandler("pause", null);
      safeSetActionHandler("nexttrack", null);
    };
  }, [play, pause, playNextStation]);

  // Global Spacebar shortcut for play/pause when not typing or focusing interactive elements
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      togglePlayPause();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePlayPause]);

  // Show error toast when errorFetchingStations changes
  useEffect(() => {

    if (!!errorFetchingStations) {
      toast.error(errorFetchingStations);
    }
  }, [errorFetchingStations]);

  if (!currentStation) {
    // A simple placeholder when no station is selected
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm px-4">
        <div className="h-20 bg-white/70 dark:bg-black/30 backdrop-blur-xl border border-white/20 dark:border-black/20 shadow-lg rounded-2xl flex justify-center items-center">
          <p className="text-slate-500 dark:text-white">No station selected.</p>
        </div>
      </div>
    );
  }



  const isFavorite = favoriteStationIds.includes(currentStation.stationuuid);

  const handleShare = async () => {
    if (!currentStation) return;

    const shareUrl = `${window.location.origin}/?station=${currentStation.stationuuid}`;
    const shareData = {
      title: "Check out this radio station!",
      text: `Listen to ${currentStation.name} on Radiotunes.`,
      url: shareUrl,
    };

    // Use the Web Share API if available (on mobile)
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.warn("Share failed:", err);
      }
    } else {
      // Fallback for desktop: copy URL to clipboard
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast.success("Link copied to clipboard!");
      } catch (err) {
        console.warn("Failed to copy link:", err);
        toast.error("Failed to copy link.");
      }
    }
  };


  return (
    // This container holds both the Filters and the Player, managing their overall layout.
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 flex flex-col items-center gap-3 z-50">
      {/* --- Animated Filters Panel --- */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            className="w-full"
            initial={{ opacity: 0, y: 500, scale: 0.5 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.8 }}
            transition={{ duration: 0.3, ease: "backOut" }}
          >
            <Filters />
          </motion.div>
        )}
      </AnimatePresence>
      {/* --- Main Player Container --- */}
      <motion.div
        layout="position"
        transition={{ type: "spring", damping: 25, stiffness: 550, duration: 0.3 }}
        className="w-full bg-background/60 backdrop-blur-md saturate-180 -border-2 border-background/10 shadow-xl p-4"
        style={{
          borderRadius: isExpanded ? "20px" : "16px",
        }}
      >
        {isExpanded ? (
          // --- EXPANDED LAYOUT ---
          <div className="flex flex-col gap-4 py-2">
            {/* Top Bar: Time and Utility Icons */}
            <div className="flex justify-between items-center text-primary">
              <LiveClock />
              <div className="flex items-center gap-3">
                <button type="button" onClick={handleShare} title="Share" aria-label="Share station">
                  <Share2 size={18} />
                </button>
                <button onClick={toggleDarkMode} title="Theme">
                  <Moon size={18} />
                </button>
                <button onClick={() => setIsExpanded(false)} title="Collapse">
                  <Minimize2 size={18} className="rotate-180 cursor-pointer" />
                </button>
              </div>
            </div>

            {/* Station Info */}
            <div className="text-center">
              <h2
                className="text-2xl font-semibold text-primary truncate"
                title={currentStation.name}
              >
                {currentStation.name}
              </h2>
              <p className="text-sm text-secondary">{currentStation.country}</p>
            </div>

            {/* Main Controls */}
            <div className="flex justify-around items-center text-primary *:cursor-pointer">
              <button
                onClick={togglePlayPause}
                title={isPlaying ? "Pause" : "Play"}
              >
                {isLoading ? (
                  <motion.div key="loader">
                    <Loader2 size={24} className="animate-spin" />
                  </motion.div>
                ) : isPlaying ? (
                  <motion.div key="pause">
                    <Pause size={24} />
                  </motion.div>
                ) : (
                  <motion.div key="play">
                    <Play size={24} />
                  </motion.div>
                )}
              </button>
              <Volume setVolume={setVolume} volume={volume} />
              <button
                title={
                  isFavorite ? "Remove from favorites" : "Add to favorites"
                }
                className={isFavorite ? "text-red-500" : "dark:text-slate-200"}
                onClick={() => toggleFavorite(currentStation.stationuuid)}
              >
                <Heart size={24} fill={isFavorite ? "red" : "none"} />
              </button>
              {/* --- THIS IS THE NEW BUTTON --- */}
              <button onClick={locateCurrentStation} title="Show on Map">
                <MapPin size={24} />
              </button>
              <button onClick={playRandomStation} title="Play Random Station">
                <Shuffle size={24} />
              </button>
            </div>
          </div>
        ) : (
          // --- COLLAPSED LAYOUT ---
          <div className="flex items-center gap-3 px-4 justify-between">
            {/* Station Info */}
            <div className="w-1/2">
              <h3 className="font-semibold text-primary truncate">
                {currentStation.name}
              </h3>
              <p className="text-xs text-secondary truncate">
                {currentStation.country}
              </p>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-3 text-primary">
              <button
                onClick={togglePlayPause}
                title={isPlaying ? "Pause" : "Play"}
              >
                {isLoading ? (
                  <motion.div key="loader_c">
                    <Loader2 size={20} className="animate-spin" />
                  </motion.div>
                ) : isPlaying ? (
                  <motion.div key="pause_c">
                    <Pause size={20} />
                  </motion.div>
                ) : (
                  <motion.div key="play_c">
                    <Play size={20} />
                  </motion.div>
                )}
              </button>
              <Volume setVolume={setVolume} volume={volume} />
              <button
                title={
                  isFavorite ? "Remove from favorites" : "Add to favorites"
                }
                className={isFavorite ? "text-red-500" : "dark:text-slate-200"}
                onClick={() => toggleFavorite(currentStation.stationuuid)}
              >
                <Heart size={20} fill={isFavorite ? "red" : "none"} />
              </button>
              <button onClick={() => setIsExpanded(true)} title="Expand">
                <Maximize2 size={20} />
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default Player;
