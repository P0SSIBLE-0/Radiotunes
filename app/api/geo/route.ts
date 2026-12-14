import { NextResponse } from 'next/server';

const parseCoord = (value: string | null): number | null => {
  if (!value) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export async function GET(request: Request) {
  const h = request.headers;
  const rawCountry =
    h.get('x-vercel-ip-country') ||
    h.get('cf-ipcountry') ||
    h.get('x-country-code') ||
    h.get('x-geo-country') ||
    h.get('x-nf-country-code') ||
    null;

  const countryCode =
    rawCountry && rawCountry !== 'XX' && rawCountry.length === 2
      ? rawCountry.toUpperCase()
      : null;

  const lat =
    parseCoord(h.get('x-vercel-ip-latitude')) ??
    parseCoord(h.get('cf-iplatitude'));

  const lon =
    parseCoord(h.get('x-vercel-ip-longitude')) ??
    parseCoord(h.get('cf-iplongitude'));

  return NextResponse.json(
    { countryCode, lat, lon },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
