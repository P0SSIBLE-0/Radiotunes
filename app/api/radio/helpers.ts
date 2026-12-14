import { NextResponse } from 'next/server';
import type { Station as RadioApiStation } from 'radio-browser-api';
import type { Station } from '@/types/radio.t';

export interface RawRadioStation {
  stationuuid: string;
  name: string;
  url: string;
  url_resolved: string;
  favicon: string;
  tags: string;
  country: string;
  geo_lat?: number | null;
  geo_long?: number | null;
}

const toTagList = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  return list
    .map((t) => String(t).trim().toLowerCase())
    .filter(Boolean);
};

// Project raw Radio Browser JSON directly to only the fields the app uses,
// avoiding radio-browser-api's expensive per-station Date parsing.
export const projectRawStation = (s: RawRadioStation): Station => ({
  stationuuid: s.stationuuid,
  name: s.name,
  url: s.url,
  url_resolved: s.url_resolved,
  favicon: s.favicon,
  tags: toTagList(s.tags),
  country: s.country,
  geo_lat: s.geo_lat,
  geo_long: s.geo_long,
});

// Project upstream Radio Browser station records down to only the fields the app uses,
// shrinking network payloads and IndexedDB storage across 13k+ stations.
export const projectStation = (s: RadioApiStation): Station => ({
  stationuuid: s.id,
  name: s.name,
  url: s.url,
  url_resolved: s.urlResolved,
  favicon: s.favicon,
  tags: toTagList(s.tags),
  country: s.country,
  geo_lat: s.geoLat,
  geo_long: s.geoLong,
});

// Shared error handler for radio API routes.
export const handleApiError = (error: unknown, message: string) => {
  console.error(message, error);
  return NextResponse.json({ error: message }, { status: 500 });
};
