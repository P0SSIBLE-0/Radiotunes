'use client';
import { useEffect } from 'react';
import Player from '@/components/Player';
import SearchStations from '@/components/SearchStations';
import { useAppStore } from '@/store/index';
import dynamic from 'next/dynamic';

const MapLibreMap = dynamic(() => import('@/components/MapView/MapLibreMap'), {
  ssr: false,
});
import LoadingCounter from '@/components/LoadingCounter';
import { Toaster } from 'react-hot-toast';

function App() {
  const fetchAndSetStations = useAppStore((s) => s.fetchAndSetStations);
  const setInitialStationId = useAppStore((s) => s.setInitialStationId);
  const isDarkMode = useAppStore((s) => s.isDarkMode);
  const currentStation = useAppStore((s) => s.currentStation);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const stationIdFromUrl = urlParams.get('station');
    const DEFAULT_STATION_ID = "0e5dfcc8-99e2-4fed-a232-7f4bf23ba3c3";
    if (stationIdFromUrl) {
      console.log(`Found station ID in URL: ${stationIdFromUrl}`);
      setInitialStationId(stationIdFromUrl);
      // Optional: Clean the URL after reading the parameter
      // window.history.replaceState({}, document.title, window.location.pathname);
    }
    else{
      setInitialStationId(DEFAULT_STATION_ID);
    }
  }, [setInitialStationId]);

  useEffect(() => {
    fetchAndSetStations(true); // Fetch stations and auto-select the first one
  }, [fetchAndSetStations]);

  useEffect(() => {
    if (currentStation?.name) {
      document.title = `${currentStation.name} - Radiotunes`;
    } else {
      document.title = 'Radiotunes - Listen to Radio Stations Worldwide';
    }
  }, [currentStation]);

  useEffect(() => {
    const html = document.documentElement;
    if (isDarkMode) {
      html.classList.add('dark');
      window.localStorage.setItem('theme', 'dark');
    } else {
      html.classList.remove('dark');
      window.localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);


  return (
    <div className="relative w-screen h-screen overflow-hidden bg-background">
      <Toaster
        toastOptions={{
          className: "text-xs font-medium",
          style: { maxWidth: "420px", padding: "8px 12px" },
        }}
      />
      <MapLibreMap />
      <LoadingCounter />
      <SearchStations />
      {/* <Filters /> */}
      <Player />
    </div>
  );
}

export default App;