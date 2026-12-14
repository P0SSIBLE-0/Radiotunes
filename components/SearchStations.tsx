import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Search, X, Radio, Play, Pause, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store';
import type { Station } from '@/types/radio.t';

const StationFavicon: React.FC<{ src?: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <Radio size={16} className="text-primary" />;
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover dark:bg-zinc-800"
      onError={() => setFailed(true)}
    />
  );
};

// Debounce hook
const useDebounce = (value: string, delay: number) => {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
};

const SearchStations: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  const debouncedSearchQuery = useDebounce(searchQuery, 150);
  const searchStations = useAppStore((s) => s.searchStations);
  const filteredStations = useAppStore((s) => s.filteredStations);
  const isSearching = useAppStore((s) => s.isSearching);
  const currentStation = useAppStore((s) => s.currentStation);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const play = useAppStore((s) => s.play);
  const pause = useAppStore((s) => s.pause);
  const selectStation = useAppStore((s) => s.selectStation);

  // Close dropdown only when clicking/tapping outside the search container
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  // Handle search when debounced query changes, and clear stale results when emptied
  useEffect(() => {
    if (debouncedSearchQuery.trim()) {
      searchStations(debouncedSearchQuery);
    } else {
      searchStations('');
    }
  }, [debouncedSearchQuery, searchStations]);

  const effectiveActiveIndex =
    activeIndex >= 0 && activeIndex < filteredStations.length ? activeIndex : -1;

  // Keep active keyboard selection visible inside scrollable dropdown
  useEffect(() => {
    if (effectiveActiveIndex >= 0) {
      itemRefs.current[effectiveActiveIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [effectiveActiveIndex]);

  const handleClear = useCallback(() => {
    setSearchQuery('');
    setActiveIndex(-1);
    searchStations('');
    inputRef.current?.focus();
  }, [searchStations]);

  const handleSelectStation = useCallback((station: Station, index: number) => {
    selectStation(station, index);
    setSearchQuery('');
    setActiveIndex(-1);
    setIsFocused(false);
    inputRef.current?.blur();
    play().catch(console.warn);
  }, [selectStation, play]);

  const handlePlayPause = useCallback((station: Station, index: number, e: React.MouseEvent) => {
    e.stopPropagation();

    if (currentStation?.stationuuid === station.stationuuid) {
      if (isPlaying) {
        pause();
      } else {
        play().catch(console.warn);
      }
    } else {
      selectStation(station, index);
      play().catch(console.warn);
    }
  }, [currentStation, isPlaying, play, pause, selectStation]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsFocused(false);
      setActiveIndex(-1);
      inputRef.current?.blur();
      return;
    }
    if (!searchQuery.trim() || filteredStations.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredStations.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? filteredStations.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const targetIndex = effectiveActiveIndex >= 0 ? effectiveActiveIndex : 0;
      const targetStation = filteredStations[targetIndex];
      if (targetStation) {
        handleSelectStation(targetStation, targetIndex);
      }
    }
  };

  // Animation variants (capped stagger so long result lists appear immediately)
  const containerVariants = {
    hidden: { opacity: 0, y: -8 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.15 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 6 },
    visible: (i: number) => ({
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.14,
        delay: Math.min(i, 8) * 0.02,
      },
    }),
  };

  return (
    <div ref={containerRef} className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md">
      <motion.div 
      initial={{ width: "250px" }}
      animate={{ width: isFocused ? "100%" : "200px" }}
      transition={{ duration: 0.2, ease: "anticipate"}}
      className="relative mx-auto">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none z-10">
          <Search className="text-secondary" size={20} />
        </div>
        <input
          ref={inputRef}
          type="text"
          name="search-stations"
          id="search-stations"
          className="block w-full pl-10 pr-9 py-2.5 bg-white dark:bg-zinc-950 border-2 border-gray-300/50 dark:border-zinc-800 rounded-full shadow-md placeholder-zinc-600 focus:border-gray-300 dark:focus:border-zinc-700 focus:outline-none sm:text-sm peer font-semibold"
          placeholder="Search stations"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setActiveIndex(-1);
          }}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
        />
        
        {searchQuery && (
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            className="absolute inset-y-0 right-2 px-2 flex items-center text-gray-400 hover:text-gray-600 dark:text-zinc-400 cursor-pointer"
            aria-label="Clear search"
          >
            <X size={16} />
          </motion.button>
        )}
      </motion.div>

      {/* Search Results */}
      <AnimatePresence>
        {isFocused && searchQuery && (
          <motion.div 
            className="mt-2 w-full bg-white/30 dark:bg-zinc-950/30 backdrop-blur-md rounded-lg shadow-lg overflow-hidden border border-gray-200/50 dark:border-zinc-800"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {isSearching ? (
              <motion.div 
                className="p-4 text-center text-primary inline-flex items-center justify-center w-full font-sans"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <Loader2 className="animate-spin mr-2" size={18} />
                Searching...
              </motion.div>
            ) : filteredStations.length > 0 ? (
              <motion.ul 
                className="max-h-96 overflow-y-auto no-scrollbar"
                variants={containerVariants}
                initial="hidden"
                animate="visible"
              >
                {filteredStations.map((station, index) => {
                  const isCurrentStation = currentStation?.stationuuid === station.stationuuid;
                  const isPlayingCurrent = isCurrentStation && isPlaying;
                  const isHighlighted = index === effectiveActiveIndex;
                  
                  return (
                    <motion.li
                      key={station.stationuuid}
                      ref={(el) => {
                        itemRefs.current[index] = el;
                      }}
                      className={`px-4 py-3 hover:bg-background/70 cursor-pointer flex items-center gap-3 transition-colors ${
                        isCurrentStation ? 'bg-blue-50/50 dark:bg-white/10' : ''
                      } ${isHighlighted ? 'bg-black/10 dark:bg-white/15' : ''}`}
                      custom={index}
                      variants={itemVariants}
                      onClick={() => handleSelectStation(station, index)}
                    >
                      <div className="relative shrink-0 w-10 h-10 rounded-full bg-gray-200 dark:bg-zinc-800 flex items-center justify-center overflow-hidden">
                        <StationFavicon
                          key={station.favicon || station.stationuuid}
                          src={station.favicon}
                          alt={station.name}
                        />
                        
                        {isCurrentStation && (
                          <motion.div
                            className="absolute inset-0 bg-black/30 rounded-full flex items-center justify-center"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.2 }}
                          >
                            {isPlayingCurrent ? (
                              <Pause size={16} className="text-white" fill="white" />
                            ) : (
                              <Play size={16} className="text-white" fill="white" />
                            )}
                          </motion.div>
                        )}
                      </div>
                      
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-primary truncate">
                          {station.name}
                        </p>  
                        <div className="flex items-center gap-2 text-xs text-primary">
                          {station.country && <span>{station.country}</span>}
                          {station.tags && station.tags.length > 0 && (
                            <span className="truncate">• {station.tags.join(', ')}</span>
                          )}
                        </div>
                      </div>
                      
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => handlePlayPause(station, index, e)}
                        className="p-2 text-primary hover:text-blue-500 transition-colors cursor-pointer"
                        aria-label={isPlayingCurrent ? 'Pause' : 'Play'}
                      >
                        {isPlayingCurrent ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                    </motion.li>
                  );
                })}
              </motion.ul>
            ) : (
              <motion.div 
                className="p-4 text-center text-primary"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                {searchQuery ? 'No stations found' : 'Start typing to search stations'}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SearchStations;