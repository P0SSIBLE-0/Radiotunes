import React, { useState, useEffect, useRef } from "react";
import { useAppStore } from "@/store/index";
import { motion, AnimatePresence } from "motion/react";
import {
  Play,
  Pause,
  Heart,
  MapPin,
  Moon,
  Sun,
  Shuffle,
  Maximize2,
  Minimize2,
  Loader2,
  Share2,
  Check,
  Radio,
} from "lucide-react";
import Filters from "./Filters";
import Volume from "./Volume";
import toast from "react-hot-toast";

const EXPAND_EASE = [0.22, 1, 0.36, 1] as const;
const COLLAPSE_EASE = [0.32, 0.72, 0, 1] as const;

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

  return (
    <span className="font-mono text-xs tracking-wide text-secondary tabular-nums">
      {time}
    </span>
  );
});
LiveClock.displayName = "LiveClock";

const EqualizerBars: React.FC = () => (
  <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
    <span className="w-[2px] h-full rounded-full bg-emerald-500 eq-bar-1" />
    <span className="w-[2px] h-full rounded-full bg-emerald-500 eq-bar-2" />
    <span className="w-[2px] h-full rounded-full bg-emerald-500 eq-bar-3" />
  </span>
);

const StationArtwork: React.FC<{
  src?: string;
  name: string;
  isPlaying: boolean;
  size: "sm" | "lg";
}> = ({ src, name, isPlaying, size }) => {
  const [failed, setFailed] = useState(false);
  const dimClass = size === "lg" ? "size-11 rounded-xl" : "size-9 rounded-xl";
  const iconSize = size === "lg" ? 20 : 16;

  return (
    <div
      className={`relative shrink-0 ${dimClass} bg-black/[0.06] dark:bg-white/[0.08] ring-1 ring-black/[0.08] dark:ring-white/[0.12] flex items-center justify-center overflow-hidden`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Radio size={iconSize} className="text-secondary" />
      )}
      {isPlaying && (
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 size-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
        />
      )}
    </div>
  );
};

const Player: React.FC = () => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMorphing, setIsMorphing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const hasStation = Boolean(currentStation);

  // Measure inner card height so the glass card morphs without text distortion
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      setContentHeight(el.offsetHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasStation]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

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
    if (errorFetchingStations) {
      toast.error(errorFetchingStations);
    }
  }, [errorFetchingStations]);

  if (!currentStation) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 z-50">
        <div className="glass-surface h-16 rounded-[20px] flex justify-center items-center gap-2.5">
          <Radio size={16} className="text-secondary animate-pulse" />
          <p className="text-sm font-medium text-secondary">
            Select a station on the map
          </p>
        </div>
      </div>
    );
  }

  const isFavorite = favoriteStationIds.includes(currentStation.stationuuid);

  const handleExpand = () => {
    setIsMorphing(true);
    setIsExpanded(true);
  };

  const handleCollapse = () => {
    setIsMorphing(true);
    setIsExpanded(false);
  };

  const handleShare = async () => {
    if (!currentStation) return;

    const shareUrl = `${window.location.origin}/?station=${currentStation.stationuuid}`;
    const shareData = {
      title: "Check out this radio station!",
      text: `Listen to ${currentStation.name} on Radiotunes.`,
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.warn("Share failed:", err);
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopied(false), 1800);
        toast.success("Link copied to clipboard!");
      } catch (err) {
        console.warn("Failed to copy link:", err);
        toast.error("Failed to copy link.");
      }
    }
  };

  const activeEase = isExpanded ? EXPAND_EASE : COLLAPSE_EASE;
  const morphDuration = isExpanded ? 0.36 : 0.26;
  const iconBtnClass =
    "p-2 rounded-full text-secondary hover:text-primary hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-[0.92] transition-all cursor-pointer flex items-center justify-center";
  const utilityBtnClass =
    "p-1.5 rounded-full text-secondary hover:text-primary hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-[0.92] transition-all cursor-pointer flex items-center justify-center";

  const renderTransportIcon = (iconSize: number) => (
    <AnimatePresence mode="wait" initial={false}>
      {isLoading ? (
        <motion.span
          key="loader"
          initial={{ opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center"
        >
          <Loader2 size={iconSize} className="animate-spin" />
        </motion.span>
      ) : isPlaying ? (
        <motion.span
          key="pause"
          initial={{ opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center"
        >
          <Pause size={iconSize} fill="currentColor" />
        </motion.span>
      ) : (
        <motion.span
          key="play"
          initial={{ opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-center translate-x-[1px]"
        >
          <Play size={iconSize} fill="currentColor" />
        </motion.span>
      )}
    </AnimatePresence>
  );

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-full max-w-sm flex flex-col items-center z-50">
      {/* --- Animated Filters Panel --- */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="filters-panel"
            className="w-full overflow-hidden"
            initial={{ opacity: 0, y: 12, scale: 0.97, height: 0 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              height: "auto",
              transition: {
                height: { duration: 0.36, ease: EXPAND_EASE },
                y: { duration: 0.36, ease: EXPAND_EASE },
                scale: { duration: 0.36, ease: EXPAND_EASE },
                opacity: { duration: 0.24, delay: 0.04, ease: "easeOut" },
              },
            }}
            exit={{
              opacity: 0,
              y: 8,
              scale: 0.97,
              height: 0,
              transition: {
                height: { duration: 0.26, ease: COLLAPSE_EASE },
                y: { duration: 0.26, ease: COLLAPSE_EASE },
                scale: { duration: 0.26, ease: COLLAPSE_EASE },
                opacity: { duration: 0.14, ease: "easeIn" },
              },
            }}
          >
            <div className="px-4 pt-2 pb-2.5">
              <Filters />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- Main Player Container --- */}
      <div className="w-full px-4">
        <motion.div
          initial={false}
          animate={{
            height: contentHeight ?? "auto",
            borderRadius: isExpanded ? 24 : 20,
          }}
          transition={{
            height: { duration: morphDuration, ease: activeEase },
            borderRadius: { duration: morphDuration, ease: activeEase },
          }}
          onAnimationComplete={() => setIsMorphing(false)}
          style={{ overflow: isMorphing ? "hidden" : "visible" }}
          className="glass-surface relative w-full"
        >
          {/* Specular top rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] bg-linear-to-b from-white/25 via-transparent to-transparent dark:from-white/[0.07] dark:via-transparent dark:to-black/15"
          />

          <div ref={contentRef} className="relative z-10">
            <AnimatePresence mode="popLayout" initial={false}>
              {isExpanded ? (
                // --- EXPANDED LAYOUT ---
                <motion.div
                  key="expanded"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.28, delay: 0.04, ease: EXPAND_EASE },
                  }}
                  exit={{
                    opacity: 0,
                    y: 6,
                    transition: { duration: 0.14, ease: COLLAPSE_EASE },
                  }}
                  className="flex flex-col gap-4 p-4"
                >
                  {/* Top Bar: Time + Live Status + Utility Icons */}
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2.5">
                      <LiveClock />
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-black/[0.05] dark:bg-white/[0.07] text-secondary">
                        {isLoading ? (
                          <>
                            <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Tuning
                          </>
                        ) : isPlaying ? (
                          <>
                            <EqualizerBars />
                            <span className="text-emerald-600 dark:text-emerald-400">Live</span>
                          </>
                        ) : (
                          <>
                            <span className="size-1.5 rounded-full bg-secondary/60" />
                            Ready
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleShare}
                        title="Share station"
                        aria-label="Share station"
                        className={utilityBtnClass}
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          {copied ? (
                            <motion.span
                              key="copied"
                              initial={{ opacity: 0, scale: 0.7 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.7 }}
                              transition={{ duration: 0.15 }}
                              className="text-emerald-500"
                            >
                              <Check size={16} />
                            </motion.span>
                          ) : (
                            <motion.span
                              key="share"
                              initial={{ opacity: 0, scale: 0.7 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.7 }}
                              transition={{ duration: 0.15 }}
                            >
                              <Share2 size={16} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </button>

                      <button
                        type="button"
                        onClick={toggleDarkMode}
                        title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
                        aria-label="Toggle theme"
                        className={utilityBtnClass}
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={isDarkMode ? "sun" : "moon"}
                            initial={{ opacity: 0, rotate: -25, scale: 0.75 }}
                            animate={{ opacity: 1, rotate: 0, scale: 1 }}
                            exit={{ opacity: 0, rotate: 25, scale: 0.75 }}
                            transition={{ duration: 0.18 }}
                          >
                            {isDarkMode ? <Sun size={16} /> : <Moon size={16} />}
                          </motion.span>
                        </AnimatePresence>
                      </button>

                      <button
                        type="button"
                        onClick={handleCollapse}
                        title="Collapse"
                        aria-label="Collapse player"
                        className={utilityBtnClass}
                      >
                        <Minimize2 size={16} className="rotate-180" />
                      </button>
                    </div>
                  </div>

                  {/* Station Identity */}
                  <div className="flex items-center gap-3 px-0.5">
                    <StationArtwork
                      key={currentStation.favicon || currentStation.stationuuid}
                      src={currentStation.favicon}
                      name={currentStation.name}
                      isPlaying={isPlaying}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <h2
                        className="text-lg font-semibold tracking-tight text-primary truncate leading-snug"
                        title={currentStation.name}
                      >
                        {currentStation.name}
                      </h2>
                      <p className="text-xs text-secondary truncate mt-0.5">
                        {currentStation.country || "Worldwide"}
                      </p>
                    </div>
                  </div>

                  {/* Transport Bar: Balanced Secondary Actions + Prominent Play/Pause */}
                  <div className="flex items-center justify-between px-1 pt-0.5">
                    <Volume
                      setVolume={setVolume}
                      volume={volume}
                      size={19}
                      buttonClassName={iconBtnClass}
                    />

                    <motion.button
                      type="button"
                      title={isFavorite ? "Remove from favorites" : "Add to favorites"}
                      aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
                      whileTap={{ scale: 0.85 }}
                      animate={isFavorite ? { scale: [1, 1.24, 1] } : { scale: 1 }}
                      transition={{ duration: 0.25 }}
                      className={`${iconBtnClass} ${
                        isFavorite ? "!text-red-500" : ""
                      }`}
                      onClick={() => toggleFavorite(currentStation.stationuuid)}
                    >
                      <Heart size={19} fill={isFavorite ? "currentColor" : "none"} />
                    </motion.button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                      aria-label={isPlaying ? "Pause" : "Play"}
                      className="size-12 rounded-full bg-primary text-background shadow-md hover:scale-[1.05] active:scale-[0.94] transition-transform cursor-pointer flex items-center justify-center shrink-0"
                    >
                      {renderTransportIcon(20)}
                    </button>

                    <button
                      type="button"
                      onClick={locateCurrentStation}
                      title="Show on Map"
                      aria-label="Show station on map"
                      className={iconBtnClass}
                    >
                      <MapPin size={19} />
                    </button>

                    <button
                      type="button"
                      onClick={playRandomStation}
                      title="Play Random Station"
                      aria-label="Play random station"
                      className={iconBtnClass}
                    >
                      <Shuffle size={19} />
                    </button>
                  </div>
                </motion.div>
              ) : (
                // --- COLLAPSED LAYOUT ---
                <motion.div
                  key="collapsed"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.22, delay: 0.04, ease: COLLAPSE_EASE },
                  }}
                  exit={{
                    opacity: 0,
                    y: -6,
                    transition: { duration: 0.12, ease: EXPAND_EASE },
                  }}
                  className="flex items-center gap-3 px-3.5 py-2.5 justify-between"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <StationArtwork
                      key={currentStation.favicon || currentStation.stationuuid}
                      src={currentStation.favicon}
                      name={currentStation.name}
                      isPlaying={isPlaying}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold tracking-tight text-primary truncate">
                        {currentStation.name}
                      </h3>
                      <p className="text-[11px] text-secondary truncate">
                        {currentStation.country || "Worldwide"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                      aria-label={isPlaying ? "Pause" : "Play"}
                      className="size-9 rounded-full bg-primary text-background shadow-sm hover:scale-[1.05] active:scale-[0.94] transition-transform cursor-pointer flex items-center justify-center mr-0.5"
                    >
                      {renderTransportIcon(16)}
                    </button>
                    <Volume
                      setVolume={setVolume}
                      volume={volume}
                      size={18}
                      buttonClassName={utilityBtnClass}
                    />
                    <motion.button
                      type="button"
                      title={isFavorite ? "Remove from favorites" : "Add to favorites"}
                      aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
                      whileTap={{ scale: 0.85 }}
                      className={`${utilityBtnClass} ${
                        isFavorite ? "!text-red-500" : ""
                      }`}
                      onClick={() => toggleFavorite(currentStation.stationuuid)}
                    >
                      <Heart size={18} fill={isFavorite ? "currentColor" : "none"} />
                    </motion.button>
                    <button
                      type="button"
                      onClick={handleExpand}
                      title="Expand"
                      aria-label="Expand player"
                      className={utilityBtnClass}
                    >
                      <Maximize2 size={17} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default Player;
