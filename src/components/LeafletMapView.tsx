import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface LeafletPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  color: string;
  borderColor?: string;
  selected?: boolean;
  scale?: number;
  draggable?: boolean;
}

export type MapViewMode = 'roadmap' | 'satellite';

interface LeafletMapViewProps {
  center: { lat: number; lng: number };
  zoom?: number;
  pins: LeafletPin[];
  focusTarget?: { lat: number; lng: number; zoom?: number } | null;
  onSelectPin?: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onPinDragEnd?: (id: string, lat: number, lng: number) => void;
  crosshair?: boolean;
  mapMode?: MapViewMode;
  className?: string;
}

function createPinIcon(pin: LeafletPin): L.DivIcon {
  const scale = pin.scale ?? (pin.selected ? 1.25 : 1);
  const size = Math.round(28 * scale);
  const height = Math.round(36 * scale);
  const safeColor = /^#[0-9A-Fa-f]{3,8}$/.test(pin.color) ? pin.color : '#1D4ED8';
  const safeBorder =
    pin.borderColor && /^#[0-9A-Fa-f]{3,8}$/.test(pin.borderColor) ? pin.borderColor : '#0F2137';

  // Pure static SVG template with validated hex colors (no user text injected)
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${height}" viewBox="0 0 28 36" style="display:block;filter:drop-shadow(0 2px 3px rgba(15,33,55,0.35));">
      <path d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9.2 12.5 20.5 12.5 20.5S26.5 23.2 26.5 14C26.5 7.1 20.9 1.5 14 1.5z" fill="${safeColor}" stroke="${safeBorder}" stroke-width="2"/>
      <circle cx="14" cy="13.5" r="4.5" fill="#FFFFFF"/>
    </svg>
  `.trim();

  return L.divIcon({
    html: svg,
    className: 'bmis-leaflet-pin',
    iconSize: [size, height],
    iconAnchor: [Math.round(size / 2), height],
  });
}

export function LeafletMapView({
  center,
  zoom = 16,
  pins,
  focusTarget,
  onSelectPin,
  onMapClick,
  onPinDragEnd,
  crosshair = false,
  mapMode = 'roadmap',
  className = 'w-full h-full',
}: LeafletMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);

  const onSelectRef = useRef(onSelectPin);
  const onClickRef = useRef(onMapClick);
  const onDragRef = useRef(onPinDragEnd);

  onSelectRef.current = onSelectPin;
  onClickRef.current = onMapClick;
  onDragRef.current = onPinDragEnd;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const tileGroup = L.layerGroup().addTo(map);
    const markerLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    layerRef.current = markerLayer;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onClickRef.current?.(ev.latlng.lat, ev.latlng.lng);
    });

    // Ensure tiles size correctly inside modals and flex/tab containers
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);

    const initTimer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 100);

    return () => {
      window.clearTimeout(initTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      layerRef.current = null;
    };
    // Intentionally mounted once; camera moves are driven by focusTarget
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Street (OpenStreetMap) and Satellite (Esri World Imagery + Labels)
  useEffect(() => {
    const tileGroup = tileGroupRef.current;
    if (!tileGroup) return;
    tileGroup.clearLayers();

    if (mapMode === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics',
          maxZoom: 19,
        }
      ).addTo(tileGroup);
      L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          opacity: 0.85,
        }
      ).addTo(tileGroup);
    } else {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(tileGroup);
    }
  }, [mapMode]);

  // Update crosshair cursor when repinning
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = crosshair ? 'crosshair' : '';
  }, [crosshair]);

  // Move camera when focusTarget updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    if (!Number.isFinite(focusTarget.lat) || !Number.isFinite(focusTarget.lng)) return;
    map.setView([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? map.getZoom(), {
      animate: true,
    });
  }, [focusTarget]);

  // Sync markers safely
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const pin of pins) {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) continue;
      const marker = L.marker([pin.lat, pin.lng], {
        icon: createPinIcon(pin),
        title: pin.title,
        draggable: Boolean(pin.draggable),
        zIndexOffset: pin.selected ? 500 : 100,
      });

      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectRef.current?.(pin.id);
      });

      if (pin.draggable) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onDragRef.current?.(pin.id, pos.lat, pos.lng);
        });
      }

      marker.addTo(layer);
    }
  }, [pins]);

  return <div ref={containerRef} className={className} />;
}
