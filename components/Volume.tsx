import { motion, AnimatePresence } from "motion/react";
import { VolumeX, Volume1, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface VolumeProps {
  setVolume: (volume: number) => void;
  /** Store volume in the 0–1 range. */
  volume: number;
  size?: number;
  buttonClassName?: string;
}

const Volume = ({
  setVolume,
  volume,
  size = 20,
  buttonClassName = "p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-[0.92] transition-all cursor-pointer flex items-center justify-center",
}: VolumeProps) => {
  const [showVolumeControl, setShowVolumeControl] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastNonZeroRef = useRef(volume > 0 ? volume : 0.5);

  const percent = Math.round(Math.max(0, Math.min(1, volume)) * 100);

  useEffect(() => {
    if (volume > 0) {
      lastNonZeroRef.current = volume;
    }
  }, [volume]);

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

  const handleSliderChange = (nextPercent: number) => {
    const clamped = Math.max(0, Math.min(100, nextPercent));
    setVolume(clamped / 100);
  };

  const toggleMute = () => {
    if (percent === 0) {
      setVolume(lastNonZeroRef.current || 0.5);
    } else {
      setVolume(0);
    }
  };

  const VolumeIcon = percent === 0 ? VolumeX : percent <= 50 ? Volume1 : Volume2;

  return (
    <div ref={containerRef} className="relative flex items-center justify-center">
      <button
        type="button"
        onClick={() => setShowVolumeControl((prev) => !prev)}
        title={`Volume (${percent}%)`}
        aria-label="Volume"
        aria-expanded={showVolumeControl}
        className={buttonClassName}
      >
        <VolumeIcon size={size} />
      </button>

      <AnimatePresence>
        {showVolumeControl && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            className="glass-surface absolute bottom-full left-1/2 -translate-x-1/2 mb-3 px-3 py-2.5 rounded-2xl flex items-center gap-2.5 z-50"
          >
            <button
              type="button"
              onClick={toggleMute}
              title={percent === 0 ? "Unmute" : "Mute"}
              aria-label={percent === 0 ? "Unmute" : "Mute"}
              className="text-secondary hover:text-primary transition-colors cursor-pointer shrink-0"
            >
              <VolumeIcon size={15} />
            </button>

            <div className="relative w-24 h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-[width] duration-75"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-3 rounded-full bg-primary shadow-sm ring-2 ring-background transition-[left] duration-75"
                style={{ left: `${percent}%` }}
              />
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={percent}
                aria-label="Volume slider"
                onChange={(e) => handleSliderChange(parseInt(e.target.value, 10))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <span className="text-[11px] font-mono tabular-nums text-secondary w-8 text-right select-none">
              {percent}%
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Volume;
