import React from 'react';
import { useAppStore } from '@/store';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2 } from 'lucide-react';

const LoadingCounter: React.FC = () => {
  const stationCount = useAppStore((s) => s.stations.length);
  const allStationsLoaded = useAppStore((s) => s.allStationsLoaded);
  const isLoadingStations = useAppStore((s) => s.isLoadingStations);

  if (isLoadingStations && stationCount === 0) {
    return null;
  }

  return (
    <AnimatePresence>
      {!allStationsLoaded && stationCount > 0 && (
        <motion.div
          className="glass-surface fixed top-4 right-4 z-50 rounded-full px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-primary tabular-nums"
          initial={{ opacity: 0, y: -16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.94 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        >
          <Loader2 className="animate-spin size-3.5 text-accent" />
          <p className="flex items-center">
            <span className="hidden md:inline mr-1 text-secondary">Stations:</span>
            {stationCount.toLocaleString()}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default LoadingCounter;