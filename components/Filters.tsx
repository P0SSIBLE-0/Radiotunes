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
    `relative flex-1 py-1.5 px-3 rounded-lg text-xs font-medium flex items-center justify-center transition-colors duration-150 cursor-pointer ${
      activeTab === tab
        ? "text-primary"
        : "text-secondary hover:text-primary"
    }`;

  const scrollPillIntoView = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  };

  // Subtle tonal indicator instead of a stark solid block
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
          className="absolute inset-0 rounded-lg bg-white dark:bg-white/[0.11] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:shadow-none ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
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
    `px-3 py-1.5 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer flex items-center gap-1.5 active:scale-[0.96] ${
      isSelected
        ? "bg-white text-slate-900 shadow-xs ring-1 ring-black/[0.06] dark:bg-white/[0.15] dark:text-white dark:ring-white/[0.16]"
        : "bg-black/[0.045] dark:bg-white/[0.05] text-secondary hover:text-primary hover:bg-black/[0.08] dark:hover:bg-white/[0.1]"
    }`;

  return (
    <div className="w-full">
      {/* Segmented Control for Genres / Moods */}
      <div className="flex gap-1 mb-2.5 p-1 rounded-[11px] bg-black/[0.045] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.05]">
        {renderTabButton("genres", <Music2 size={13} />, "Genres")}
        {renderTabButton("moods", <Smile size={13} />, "Moods")}
      </div>

      {/* Tab panels */}
      <div className="relative">
        <AnimatePresence mode="wait" initial={false}>
          {activeTab === "genres" ? (
            <motion.div
              key="genres-panel"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
            >
              <div className="scroll-fade-x flex items-center gap-1.5 overflow-x-auto py-0.5 px-0.5 no-scrollbar">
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
                    {genre === "All" && <ListFilter size={11} />}
                    {genre === "Favorites" && <Heart size={11} />}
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
                    className="overflow-hidden text-[11px] text-secondary px-1"
                    aria-live="polite"
                  >
                    <span className="block mt-2">
                      No favorites yet — tap the heart icon on any station.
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
              <div className="scroll-fade-x flex items-center gap-1.5 overflow-x-auto py-0.5 px-0.5 no-scrollbar">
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
                      <Icon size={11} />
                      {mood}
                    </button>
                  );
                })}
              </div>
              <AnimatePresence initial={false}>
                {selectedMood && (
                  <motion.p
                    key="mood-count"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="overflow-hidden text-[11px] text-secondary px-1 tabular-nums"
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
  );
};

export default Filters;
