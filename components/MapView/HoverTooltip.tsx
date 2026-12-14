// src/components/MapView/HoverTooltip.tsx

import React, { useState } from 'react';
import { motion, AnimatePresence, Variants } from 'motion/react';
import { Radio } from 'lucide-react';
import type { StationPreview } from '@/types/radio.t.ts';

interface HoverTooltipProps {
  info: {
    station: StationPreview;
    x: number;
    y: number;
  } | null;
}

const StationImage: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <Radio className="size-6 m-auto" />;
  }
  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover rounded-xl"
      onError={() => setFailed(true)}
    />
  );
};

const TOOLTIP_OFFSET = 14;
const VIEWPORT_PADDING = 12;
const EST_MAX_WIDTH = 280;
const EST_MAX_HEIGHT = 76;

const HoverTooltip: React.FC<HoverTooltipProps> = ({ info }) => {

  const tooltipVariants: Variants = {
    hidden: { opacity: 0, y: 10, scale: 0.95 },
    visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 400, damping: 25 } },
    exit: { opacity: 0, y: 5, scale: 0.9, transition: { duration: 0.1 } },
  };

  const clampedPosition = info && typeof window !== 'undefined'
    ? {
        x: Math.max(
          VIEWPORT_PADDING,
          Math.min(info.x + TOOLTIP_OFFSET, window.innerWidth - EST_MAX_WIDTH - VIEWPORT_PADDING)
        ),
        y:
          info.y + TOOLTIP_OFFSET + EST_MAX_HEIGHT > window.innerHeight - VIEWPORT_PADDING
            ? Math.max(VIEWPORT_PADDING, info.y - EST_MAX_HEIGHT - 8)
            : Math.max(VIEWPORT_PADDING, info.y + TOOLTIP_OFFSET),
      }
    : null;

  return (
    <AnimatePresence>
      {info && clampedPosition && (
        <div
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            transform: `translate3d(${clampedPosition.x}px, ${clampedPosition.y}px, 0)`,
            pointerEvents: 'none', // Allow mouse events to pass through to the map
            zIndex: 10000,
          }}
        >
          <motion.div
            className="bg-white dark:bg-zinc-900 text-primary flex max-w-xs gap-2 px-3 py-2.5 rounded-lg items-center justify-center font-sans shadow-lg"
            variants={tooltipVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <div className="size-10 shrink-0 overflow-hidden rounded-xl flex items-center justify-center">
              {info.station.favicon ? (
                <StationImage
                  key={info.station.favicon}
                  src={info.station.favicon}
                  alt={info.station.name}
                />
              ) : (
                <Radio className="size-6 m-auto" />
              )}
            </div>
            <div className="tooltip-text-container flex-1 min-w-0">
              <div className="tooltip-name text-wrap font-semibold">{info.station.name}</div>
              <div className="tooltip-country text-wrap text-xs opacity-80">{info.station.country}</div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default HoverTooltip;