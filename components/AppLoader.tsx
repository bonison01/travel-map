// travel-map-video/components/AppLoader.tsx
'use client';
import dynamic from 'next/dynamic';

// The editor needs canvas, WebCodecs and saved browser data, so it only runs in the browser.
const TravelMapApp = dynamic(() => import('./TravelMapApp'), {
  ssr: false,
  loading: () => <p className="boot">Loading the map</p>,
});

export default function AppLoader() {
  return <TravelMapApp />;
}
