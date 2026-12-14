import { NextResponse } from 'next/server';
import { withRadioApi } from '../client';
import { handleApiError, projectStation } from '../helpers';

const STATIONS_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  try {
    const rawLimit = parseInt(searchParams.get('limit') || '500', 10);
    const rawOffset = parseInt(searchParams.get('offset') || '0', 10);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 500, 1), 5000);
    const offset = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0);

    const stations = await withRadioApi((api, fetchConfig) =>
      api.searchStations(
        {
          limit,
          offset,
          hasGeoInfo: true,
          order: 'clickCount',
          reverse: true,
          hideBroken: true,
        },
        fetchConfig
      )
    );
    return NextResponse.json(stations.map(projectStation), {
      headers: STATIONS_CACHE_HEADERS,
    });
  } catch (error) {
    return handleApiError(error, 'Failed to fetch stations');
  }
}
