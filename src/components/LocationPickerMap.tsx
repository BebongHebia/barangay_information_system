import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { Layers, MapPin } from 'lucide-react';
import { LeafletMapView, type MapViewMode } from './LeafletMapView';

export const DEFAULT_MAP_CENTER = { lat: 14.1494, lng: 121.3145 };
export const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __bmisGmAuthFailed?: boolean;
  }
}

/**
 * Tracks whether Google Maps JS API is configured and allowed on the current host.
 * On localhost without VITE_GOOGLE_MAPS_API_KEY (or if referrer/auth/quota fails),
 * components automatically fall back to Leaflet + OpenStreetMap.
 */
export function useGoogleMapsAvailable(): boolean {
  const [failed, setFailed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.__bmisGmAuthFailed) : false
  );

  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) return;

    const markFailed = () => {
      window.__bmisGmAuthFailed = true;
      setFailed(true);
    };

    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      markFailed();
      previousAuthFailure?.();
    };

    window.addEventListener('gmp-quota-exceeded', markFailed);
    window.addEventListener('bmis-gm-auth-failed', markFailed);

    return () => {
      window.removeEventListener('gmp-quota-exceeded', markFailed);
      window.removeEventListener('bmis-gm-auth-failed', markFailed);
      if (previousAuthFailure) {
        window.gm_authFailure = previousAuthFailure;
      }
    };
  }, []);

  return Boolean(GOOGLE_MAPS_API_KEY) && !failed;
}

export function signalGoogleMapsFailed(): void {
  if (typeof window === 'undefined') return;
  window.__bmisGmAuthFailed = true;
  window.dispatchEvent(new Event('bmis-gm-auth-failed'));
}

function PickerCameraSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, lat, lng]);
  return null;
}

export function MapTypeSync({ mode }: { mode: MapViewMode }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mode === 'satellite' ? 'hybrid' : 'roadmap');
  }, [map, mode]);
  return null;
}

interface LocationPickerMapProps {
  lat: string;
  lng: string;
  onChange: (nextLat: string, nextLng: string) => void;
  pinLabel?: string;
  pinColor?: string;
  heightClass?: string;
}

export function LocationPickerMap({
  lat,
  lng,
  onChange,
  pinLabel = 'Location Pin',
  pinColor = '#1D4ED8',
  heightClass = 'h-60',
}: LocationPickerMapProps) {
  const googleAvailable = useGoogleMapsAvailable();
  const [preferOsm, setPreferOsm] = useState(false);
  const [mapViewMode, setMapViewMode] = useState<MapViewMode>('roadmap');

  const parsedLat = lat.trim() === '' ? NaN : Number(lat);
  const parsedLng = lng.trim() === '' ? NaN : Number(lng);
  const hasValidCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const activeCoords = useMemo(
    () => (hasValidCoords ? { lat: parsedLat, lng: parsedLng } : DEFAULT_MAP_CENTER),
    [hasValidCoords, parsedLat, parsedLng]
  );

  const pins = useMemo(
    () =>
      hasValidCoords
        ? [
            {
              id: 'selected-location',
              lat: parsedLat,
              lng: parsedLng,
              title: pinLabel,
              color: pinColor,
              borderColor: '#0F2137',
              selected: true,
              draggable: true,
            },
          ]
        : [],
    [hasValidCoords, parsedLat, parsedLng, pinLabel, pinColor]
  );

  const focusTarget = useMemo(
    () => (hasValidCoords ? { lat: parsedLat, lng: parsedLng } : null),
    [hasValidCoords, parsedLat, parsedLng]
  );

  const useGoogle = googleAvailable && !preferOsm;

  const updatePoint = (nextLat: number, nextLng: number) => {
    onChange(nextLat.toFixed(6), nextLng.toFixed(6));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1 font-medium text-[#0F2137]">
          <MapPin className="w-3.5 h-3.5 text-[#1D4ED8]" />
          Location Preview
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-md">
            <button
              type="button"
              onClick={() => setMapViewMode('roadmap')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                mapViewMode === 'roadmap' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
              }`}
            >
              Map
            </button>
            <button
              type="button"
              onClick={() => setMapViewMode('satellite')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                mapViewMode === 'satellite' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
              }`}
            >
              <Layers className="w-3 h-3" />
              Satellite
            </button>
          </div>
          {googleAvailable && (
            <button
              type="button"
              onClick={() => setPreferOsm((v) => !v)}
              className="text-[11px] text-[#1D4ED8] hover:underline font-medium cursor-pointer whitespace-nowrap"
            >
              {preferOsm ? 'Use Google Maps' : 'Use OpenStreetMap'}
            </button>
          )}
        </div>
      </div>

      <div
        className={`w-full ${heightClass} rounded-md overflow-hidden border border-slate-300 bg-slate-100 relative`}
      >
        {useGoogle ? (
          <APIProvider
            apiKey={GOOGLE_MAPS_API_KEY}
            libraries={['marker']}
            language="en"
            region="PH"
            onError={() => signalGoogleMapsFailed()}
          >
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={activeCoords}
              defaultZoom={16}
              mapTypeId={mapViewMode === 'satellite' ? 'hybrid' : 'roadmap'}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
              onClick={(ev) => {
                const ll = ev.detail.latLng;
                if (ll) updatePoint(ll.lat, ll.lng);
              }}
            >
              {hasValidCoords && <PickerCameraSync lat={parsedLat} lng={parsedLng} />}
              <MapTypeSync mode={mapViewMode} />
              {hasValidCoords && (
                <AdvancedMarker
                  position={activeCoords}
                  title={pinLabel}
                  draggable
                  onDragEnd={(ev) => {
                    const pos = ev.latLng;
                    if (pos) updatePoint(pos.lat(), pos.lng());
                  }}
                >
                  <Pin background={pinColor} borderColor="#0F2137" glyphColor="#FFFFFF" scale={1.15} />
                </AdvancedMarker>
              )}
            </GoogleMap>
          </APIProvider>
        ) : (
          <LeafletMapView
            center={activeCoords}
            zoom={16}
            pins={pins}
            focusTarget={focusTarget}
            mapMode={mapViewMode}
            onMapClick={updatePoint}
            onPinDragEnd={(_id, nextLat, nextLng) => updatePoint(nextLat, nextLng)}
          />
        )}
      </div>

      {hasValidCoords ? (
        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
          Pinned at {parsedLat.toFixed(6)}, {parsedLng.toFixed(6)}
        </p>
      ) : (
        <p className="text-[11px] text-[#B45309]">
          Enter a valid latitude (-90 to 90) and longitude (-180 to 180), or click the map to drop a pin.
        </p>
      )}
    </div>
  );
}
