import { NextResponse } from 'next/server';
import { withRadioApi } from '../client';
import { handleApiError, projectStation } from '../helpers';

const SEARCH_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  try {
    const query = searchParams.get('query') || '';
    const searchResults = await withRadioApi((api, fetchConfig) =>
      api.searchStations(
        { name: query, limit: 50, hideBroken: true, hasGeoInfo: true },
        fetchConfig
      )
    );
    return NextResponse.json(searchResults.map(projectStation), {
      headers: SEARCH_CACHE_HEADERS,
    });
  } catch (error) {
    return handleApiError(error, 'Failed to search stations');
  }
}
