import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore } from "@/store";
import { MOODS, type Mood } from "@/types/radio.t";
import {
  Music2,
  Smile,
  ListFilter,
  Heart,
  Coffee,
  Zap,
  Crosshair,
  Waves,
  Sun,
  Dumbbell,
  PartyPopper,
  Moon,
  BookOpen,
  Plane,
  type LucideIcon,
} from "lucide-react";

const GENRES = [
  "All",
  "Favorites",
  "Pop",
  "Rock",
  "Hip Hop",
  "Jazz",
  "Classical",
  "Country",
  "R&B",
  "Electronic",
  "News",
  "World"
];

const MOOD_ICONS: Record<Mood, LucideIcon> = {
  Chill: Coffee,
  Energetic: Zap,
  Focus: Crosshair,
  Relaxing: Waves,
  Happy: Sun,
  Romantic: Heart,
  Workout: Dumbbell,
  Party: PartyPopper,
  Sleep: Moon,
  Study: BookOpen,
  Travel: Plane,
};

const Filters: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"genres" | "moods">("genres");
  const selectedGenre = useAppStore((s) => s.selectedGenre);
  const setSelectedGenre = useAppStore((s) => s.setSelectedGenre);
  const selectedMood = useAppStore((s) => s.selectedMood);
  const setSelectedMood = useAppStore((s) => s.setSelectedMood);
  const matchCount = useAppStore((s) => s.stationsOnMap.length);

  const tabClass = (tab: "genres" | "moods") =>
    `relative flex-1 py-2 px-4 rounded-lg text-[13px] font-medium flex items-center justify-center transition-colors duration-150 cursor-pointer ${
      activeTab === tab
        ? "text-white dark:text-slate-900"
        : "text-secondary hover:text-primary"
    }`;

  const scrollPillIntoView = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  };

  // The active tab background is a shared layout element: it slides
  // between the buttons instead of fading each button in/out.
  const renderTabButton = (
    tab: "genres" | "moods",
    icon: React.ReactNode,
    label: string
  ) => (
    <button
      key={tab}
      type="button"
      onClick={() => setActiveTab(tab)}
      className={tabClass(tab)}
    >
      {activeTab === tab && (
        <motion.span
          layoutId="filter-tab-pill"
          className="absolute inset-0 bg-primary rounded-lg shadow-sm"
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
        />
      )}
      <span className="relative z-10 flex items-center gap-1.5">
        {icon}
        {label}
      </span>
    </button>
  );

  const pillClass = (isSelected: boolean) =>
    `px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-150 cursor-pointer flex items-center gap-1.5 border active:scale-[0.95] ${
      isSelected
        ? "bg-primary text-white dark:text-slate-900 border-transparent shadow-sm"
        : "bg-black/[0.04] dark:bg-white/[0.07] text-primary border-black/[0.06] dark:border-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13]"
    }`;

  return (
    <div className="w-full">
      <div className="glass-surface relative rounded-[20px] p-3 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-linear-to-b from-white/25 via-transparent to-transparent dark:from-white/[0.06] dark:via-transparent dark:to-black/15"
        />

        {/* Segmented Control for Genres / Moods */}
        <div className="relative z-10 flex gap-1 mb-2.5 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06]">
          {renderTabButton("genres", <Music2 size={15} />, "Genres")}
          {renderTabButton("moods", <Smile size={15} />, "Moods")}
        </div>

        {/* Tab panels */}
        <div className="relative z-10">
          <AnimatePresence mode="wait" initial={false}>
            {activeTab === "genres" ? (
              <motion.div
                key="genres-panel"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
                <div className="scroll-fade-x flex items-center gap-1.5 overflow-x-auto py-1 px-1 no-scrollbar">
                  {GENRES.map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      onClick={(e) => {
                        scrollPillIntoView(e);
                        setSelectedGenre(genre);
                      }}
                      className={pillClass(selectedGenre === genre && !selectedMood)}
                    >
                      {genre === "All" && <ListFilter size={12} />}
                      {genre === "Favorites" && <Heart size={12} />}
                      {genre}
                    </button>
                  ))}
                </div>
                <AnimatePresence initial={false}>
                  {selectedGenre === "Favorites" && matchCount === 0 && (
                    <motion.p
                      key="favorites-empty"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="overflow-hidden text-xs text-secondary px-1.5"
                      aria-live="polite"
                    >
                      <span className="block mt-2">
                        No favorite stations yet — tap the heart icon on any station.
                      </span>
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.div>
            ) : (
              <motion.div
                key="moods-panel"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
                <div className="scroll-fade-x flex items-center gap-1.5 overflow-x-auto py-1 px-1 no-scrollbar">
                  {MOODS.map((mood) => {
                    const Icon = MOOD_ICONS[mood];
                    const isSelected = selectedMood === mood;
                    return (
                      <button
                        key={mood}
                        type="button"
                        title={`Show ${mood.toLowerCase()} stations`}
                        onClick={(e) => {
                          scrollPillIntoView(e);
                          setSelectedMood(isSelected ? null : mood);
                        }}
                        className={pillClass(isSelected)}
                      >
                        <Icon size={12} />
                        {mood}
                      </button>
                    );
                  })}
                </div>
                {/* Expands/collapses smoothly — no reserved empty space,
                    no sudden jump when the count appears or disappears. */}
                <AnimatePresence initial={false}>
                  {selectedMood && (
                    <motion.p
                      key="mood-count"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="overflow-hidden text-xs text-secondary px-1.5 tabular-nums"
                      aria-live="polite"
                    >
                      <span className="block mt-2">
                        {matchCount.toLocaleString()}{" "}
                        {matchCount === 1 ? "station matches" : "stations match"}{" "}
                        “{selectedMood}”
                      </span>
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default Filters;
