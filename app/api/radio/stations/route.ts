import { NextResponse } from 'next/server';
import type { Station } from '@/types/radio.t';
import { fetchRadioJson } from '../client';
import { handleApiError, projectRawStation, type RawRadioStation } from '../helpers';

const STATIONS_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
};
const PAGE_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHED_PAGES = 100;

const pageCache = new Map<string, { stations: Station[]; expiresAt: number }>();
const inFlightPages = new Map<string, Promise<Station[]>>();

async function getStationsPage(limit: number, offset: number): Promise<Station[]> {
  const cacheKey = `${limit}:${offset}`;
  const now = Date.now();
  const cached = pageCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.stations;
  }

  const existing = inFlightPages.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    const query = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      has_geo_info: 'true',
      order: 'clickcount',
      reverse: 'true',
      hidebroken: 'true',
    });
    const rawStations = await fetchRadioJson<RawRadioStation[]>(
      `stations/search?${query.toString()}`
    );
    const projected = rawStations.map(projectRawStation);

    if (pageCache.size >= MAX_CACHED_PAGES) {
      const oldestKey = pageCache.keys().next().value;
      if (oldestKey !== undefined) pageCache.delete(oldestKey);
    }
    pageCache.set(cacheKey, {
      stations: projected,
      expiresAt: Date.now() + PAGE_CACHE_TTL_MS,
    });
    return projected;
  })().finally(() => {
    inFlightPages.delete(cacheKey);
  });

  inFlightPages.set(cacheKey, promise);
  return promise;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  try {
    const rawLimit = parseInt(searchParams.get('limit') || '500', 10);
    const rawOffset = parseInt(searchParams.get('offset') || '0', 10);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 500, 1), 5000);
    const offset = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0);

    const stations = await getStationsPage(limit, offset);
    return NextResponse.json(stations, {
      headers: STATIONS_CACHE_HEADERS,
    });
  } catch (error) {
    return handleApiError(error, 'Failed to fetch stations');
  }
}
