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
  Check,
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
  const [copied, setCopied] = useState(false);
  const [shuffleClicks, setShuffleClicks] = useState(0);
  const currentStation = useAppStore((s) => s.currentStation);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const isLoading = useAppStore((s) => s.isLoading);
  const isDarkMode = useAppStore((s) => s.isDarkMode);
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

    if (currentStation) {
      mediaSession.metadata = new MediaMetadata({
        title: currentStation.name,
        artist: currentStation.country || "Radiotunes",
        album: "Radiotunes",
        artwork: currentStation.favicon ? [{ src: currentStation.favicon }] : [],
      });
    } else {
      mediaSession.metadata = null;
    }

    mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [currentStation, isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;

    mediaSession.setActionHandler("play", () => {
      play().catch(console.warn);
    });
    mediaSession.setActionHandler("pause", () => {
      pause();
    });
    mediaSession.setActionHandler("nexttrack", () => {
      playNextStation();
    });

    return () => {
      mediaSession.setActionHandler("play", null);
      mediaSession.setActionHandler("pause", null);
      mediaSession.setActionHandler("nexttrack", null);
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
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
        toast.success("Link copied to clipboard!");
      } catch (err) {
        console.warn("Failed to copy link:", err);
        toast.error("Failed to copy link.");
      }
    }
  };

  const handleShuffle = () => {
    setShuffleClicks((c) => c + 1);
    playRandomStation();
  };

  const iconButtonClass =
    "p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center";
  const utilityButtonClass =
    "p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center";
  const buttonSpring = { type: "spring" as const, stiffness: 500, damping: 28 };

  const renderPlayStateIcon = (size: number, keyPrefix: string) => (
    <AnimatePresence mode="wait" initial={false}>
      {isLoading ? (
        <motion.span
          key={`${keyPrefix}-loader`}
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.65, opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center"
        >
          <Loader2 size={size} className="animate-spin" />
        </motion.span>
      ) : isPlaying ? (
        <motion.span
          key={`${keyPrefix}-pause`}
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.65, opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center"
        >
          <Pause size={size} />
        </motion.span>
      ) : (
        <motion.span
          key={`${keyPrefix}-play`}
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.65, opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center"
        >
          <Play size={size} />
        </motion.span>
      )}
    </AnimatePresence>
  );


  return (
    // This container holds both the Filters and the Player, managing their overall layout.
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 flex flex-col items-center gap-3 z-50">
      {/* --- Animated Filters Panel --- */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            key="filters-panel"
            className="w-full"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
          >
            <Filters />
          </motion.div>
        )}
      </AnimatePresence>
      {/* --- Main Player Container --- */}
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.85 }}
        className="w-full bg-background/60 backdrop-blur-md saturate-180 border border-black/5 dark:border-white/10 shadow-xl p-4"
        style={{
          borderRadius: isExpanded ? 20 : 16,
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isExpanded ? (
            // --- EXPANDED LAYOUT ---
            <motion.div
              key="expanded"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col gap-4 py-1"
            >
              {/* Top Bar: Time and Utility Icons */}
              <div className="flex justify-between items-center text-primary">
                <div className="flex items-center gap-2">
                  <LiveClock />
                  <AnimatePresence>
                    {isPlaying && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.6 }}
                        transition={{ duration: 0.2 }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-500"
                      >
                        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <div className="flex items-center gap-1.5">
                  <motion.button
                    type="button"
                    onClick={handleShare}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.88 }}
                    transition={buttonSpring}
                    className={utilityButtonClass}
                    title="Share"
                    aria-label="Share station"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {copied ? (
                        <motion.span
                          key="copied"
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.5, opacity: 0 }}
                          transition={{ duration: 0.14 }}
                          className="text-emerald-500"
                        >
                          <Check size={18} />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="share"
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.5, opacity: 0 }}
                          transition={{ duration: 0.14 }}
                        >
                          <Share2 size={18} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={toggleDarkMode}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.88 }}
                    animate={{ rotate: isDarkMode ? 180 : 0 }}
                    transition={{ type: "spring", stiffness: 320, damping: 22 }}
                    className={utilityButtonClass}
                    title="Theme"
                    aria-label="Toggle theme"
                  >
                    <Moon size={18} />
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={() => setIsExpanded(false)}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.88 }}
                    transition={buttonSpring}
                    className={utilityButtonClass}
                    title="Collapse"
                    aria-label="Collapse player"
                  >
                    <Minimize2 size={18} className="rotate-180" />
                  </motion.button>
                </div>
              </div>

              {/* Station Info */}
              <div className="text-center overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={currentStation.stationuuid}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h2
                      className="text-2xl font-semibold text-primary truncate"
                      title={currentStation.name}
                    >
                      {currentStation.name}
                    </h2>
                    <p className="text-sm text-secondary truncate">{currentStation.country}</p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Main Controls */}
              <div className="flex justify-around items-center text-primary">
                <motion.button
                  type="button"
                  onClick={togglePlayPause}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.88 }}
                  transition={buttonSpring}
                  className={`relative ${iconButtonClass}`}
                  title={isPlaying ? "Pause" : "Play"}
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {renderPlayStateIcon(24, "expanded")}
                </motion.button>
                <Volume setVolume={setVolume} volume={volume} size={24} buttonClassName={iconButtonClass} />
                <motion.button
                  type="button"
                  title={
                    isFavorite ? "Remove from favorites" : "Add to favorites"
                  }
                  aria-label={
                    isFavorite ? "Remove from favorites" : "Add to favorites"
                  }
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.85 }}
                  animate={isFavorite ? { scale: [1, 1.3, 0.94, 1] } : { scale: 1 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className={`${iconButtonClass} ${isFavorite ? "text-red-500" : "dark:text-slate-200"}`}
                  onClick={() => toggleFavorite(currentStation.stationuuid)}
                >
                  <Heart size={24} fill={isFavorite ? "currentColor" : "none"} />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={locateCurrentStation}
                  whileHover={{ scale: 1.1, y: -2 }}
                  whileTap={{ scale: 0.88, y: 1 }}
                  transition={buttonSpring}
                  className={iconButtonClass}
                  title="Show on Map"
                  aria-label="Show station on map"
                >
                  <MapPin size={24} />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={handleShuffle}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.88 }}
                  animate={{ rotate: shuffleClicks * 180 }}
                  transition={{ type: "spring", stiffness: 360, damping: 22 }}
                  className={iconButtonClass}
                  title="Play Random Station"
                  aria-label="Play random station"
                >
                  <Shuffle size={24} />
                </motion.button>
              </div>
            </motion.div>
          ) : (
            // --- COLLAPSED LAYOUT ---
            <motion.div
              key="collapsed"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center gap-3 px-2 justify-between"
            >
              {/* Station Info */}
              <div className="min-w-0 flex-1 overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={currentStation.stationuuid}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h3 className="font-semibold text-primary truncate flex items-center gap-1.5">
                      {isPlaying && (
                        <span className="size-1.5 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                      )}
                      <span className="truncate">{currentStation.name}</span>
                    </h3>
                    <p className="text-xs text-secondary truncate">
                      {currentStation.country}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Controls */}
              <div className="flex items-center gap-1 text-primary shrink-0">
                <motion.button
                  type="button"
                  onClick={togglePlayPause}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.88 }}
                  transition={buttonSpring}
                  className={utilityButtonClass}
                  title={isPlaying ? "Pause" : "Play"}
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {renderPlayStateIcon(20, "collapsed")}
                </motion.button>
                <Volume setVolume={setVolume} volume={volume} size={20} buttonClassName={utilityButtonClass} />
                <motion.button
                  type="button"
                  title={
                    isFavorite ? "Remove from favorites" : "Add to favorites"
                  }
                  aria-label={
                    isFavorite ? "Remove from favorites" : "Add to favorites"
                  }
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.85 }}
                  animate={isFavorite ? { scale: [1, 1.3, 0.94, 1] } : { scale: 1 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className={`${utilityButtonClass} ${isFavorite ? "text-red-500" : "dark:text-slate-200"}`}
                  onClick={() => toggleFavorite(currentStation.stationuuid)}
                >
                  <Heart size={20} fill={isFavorite ? "currentColor" : "none"} />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => setIsExpanded(true)}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.88 }}
                  transition={buttonSpring}
                  className={utilityButtonClass}
                  title="Expand"
                  aria-label="Expand player"
                >
                  <Maximize2 size={20} />
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};

export default Player;
