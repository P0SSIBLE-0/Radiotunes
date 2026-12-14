import { motion, AnimatePresence } from "motion/react";
import { VolumeX, Volume1, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface VolumeProps {
  setVolume: (volume: number) => void;
  /** Store volume in the 0–1 range. Used to initialize the slider. */
  volume: number;
  size?: number;
  buttonClassName?: string;
}
const Volume = ({
  setVolume,
  volume,
  size = 24,
  buttonClassName = "p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center",
}: VolumeProps) => {
  const [showVolumeControl, setShowVolumeControl] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  // Slider scale is 0–10; store scale is 0–1.
  const [currentVolume, setCurrentVolume] = useState(() => Math.round(volume * 10));

  useEffect(() => {
    if (!showVolumeControl) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowVolumeControl(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowVolumeControl(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showVolumeControl]);

  const handleVolumeChange = (newVolume: number) => {
    const sliderValue = Math.max(0, Math.min(10, newVolume));
    setCurrentVolume(sliderValue);
    setVolume(sliderValue / 10);
  };

  return (
    <div ref={containerRef} className="relative flex items-center justify-center">
      <motion.button
        type="button"
        onClick={() => setShowVolumeControl((prev) => !prev)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        transition={{ type: "spring", stiffness: 500, damping: 28 }}
        title="Volume"
        aria-label="Volume"
        aria-expanded={showVolumeControl}
        className={buttonClassName}
      >
        {currentVolume === 0 ? (
          <VolumeX size={size} />
        ) : currentVolume <= 5 ? (
          <Volume1 size={size} />
        ) : (
          <Volume2 size={size} />
        )}
      </motion.button>

      {/* Volume Slider */}
      <AnimatePresence>
        {showVolumeControl && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 460, damping: 28 }}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 bg-background/85 backdrop-blur-md border border-black/10 dark:border-white/10 px-3 py-2 rounded-xl shadow-lg flex items-center gap-2.5"
          >
            <input
              type="range"
              min="0"
              max="10"
              step="1"
              value={currentVolume}
              onChange={(e) => handleVolumeChange(parseInt(e.target.value, 10))}
              aria-label="Volume slider"
              className="h-1.5 w-28 cursor-pointer accent-accent rounded-full"
            />
            <span className="text-[11px] font-mono text-secondary w-7 text-right tabular-nums">
              {currentVolume * 10}%
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Volume;
