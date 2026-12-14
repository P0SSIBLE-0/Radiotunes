import { NextResponse } from 'next/server';
import { withRadioApi } from '../client';
import { handleApiError } from '../helpers';

const GENRES_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
};

export async function GET() {
  try {
    const tags = await withRadioApi((api, fetchConfig) =>
      api.getTags(undefined, undefined, fetchConfig)
    );
    return NextResponse.json(tags, { headers: GENRES_CACHE_HEADERS });
  } catch (error) {
    return handleApiError(error, 'Failed to fetch genres');
  }
}
