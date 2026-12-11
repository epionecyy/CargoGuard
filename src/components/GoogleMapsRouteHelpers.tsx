import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { buildGoogleMapsDirectionsUrl, calculateDistanceKm } from '../utils/verification';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface RouteMetrics {
  distanceKm: number;
  durationMinutes: number | null;
  source: 'routes-api' | 'estimate';
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export function getGoogleMapsApiKey(): string {
  return String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

export function MapsProviderWrapper({ children }: { children: React.ReactNode }) {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={apiKey} language="en" region="US">
      {children}
    </APIProvider>
  );
}

interface PlaceSearchBoxProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onTextChange: (text: string) => void;
  onPlaceSelected: (place: { name: string; lat: number; lng: number }) => void;
}

function PlaceSearchInput({
  id,
  label,
  value,
  placeholder,
  onTextChange,
  onPlaceSelected,
}: PlaceSearchBoxProps) {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onPlaceSelected);
  onSelectRef.current = onPlaceSelected;
  const [placesError, setPlacesError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!placesLib || !container) return;

    let cancelled = false;
    const el = new placesLib.PlaceAutocompleteElement({});
    el.id = `${id}-gmp`;
    el.placeholder = placeholder;
    el.style.width = '100%';
    el.style.display = 'block';

    const handleSelect = async (ev: Event) => {
      try {
        const selectEv = ev as google.maps.places.PlacePredictionSelectEvent;
        const place = selectEv.placePrediction?.toPlace();
        if (!place) return;
        await place.fetchFields({
          fields: ['location', 'viewport', 'displayName', 'formattedAddress'],
        });
        if (cancelled || !place.location) return;
        const lat = Number(place.location.lat().toFixed(5));
        const lng = Number(place.location.lng().toFixed(5));
        const labelText =
          place.displayName || place.formattedAddress || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        setPlacesError(null);
        onSelectRef.current({ name: labelText.slice(0, 120), lat, lng });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setPlacesError('Could not load place coordinates. You can also click the map pin directly.');
      }
    };

    const handleGmpError = () => {
      setPlacesError('Search is temporarily unavailable. Use the map pin or presets below.');
    };

    el.addEventListener('gmp-select', handleSelect);
    el.addEventListener('gmp-error', handleGmpError);
    container.innerHTML = '';
    container.appendChild(el);

    return () => {
      cancelled = true;
      el.removeEventListener('gmp-select', handleSelect);
      el.removeEventListener('gmp-error', handleGmpError);
      if (container.contains(el)) {
        container.removeChild(el);
      }
    };
  }, [placesLib, id, placeholder]);

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        {label}
      </label>
      <input
        id={id}
        type="text"
        required
        value={value}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900"
      />
      {placesLib && (
        <div className="space-y-1">
          <div
            ref={containerRef}
            className="w-full rounded border border-slate-200 bg-slate-50 p-0.5 text-xs"
            aria-label={`Search ${label} on Google Maps`}
          />
          {placesError && <p className="text-[11px] text-amber-700">{placesError}</p>}
        </div>
      )}
    </div>
  );
}

interface RouteOverlayProps {
  origin: GeoPoint;
  destination: GeoPoint;
  current?: GeoPoint;
  onMetrics?: (metrics: RouteMetrics) => void;
  onRouteError?: (message: string | null) => void;
}

function RoutesPolylineLayer({
  origin,
  destination,
  current,
  onMetrics,
  onRouteError,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onMetricsRef = useRef(onMetrics);
  const onRouteErrorRef = useRef(onRouteError);
  onMetricsRef.current = onMetrics;
  onRouteErrorRef.current = onRouteError;

  const oLat = Number(origin.lat.toFixed(4));
  const oLng = Number(origin.lng.toFixed(4));
  const dLat = Number(destination.lat.toFixed(4));
  const dLng = Number(destination.lng.toFixed(4));
  const requestKey = `${oLat},${oLng}|${dLat},${dLng}|DRIVING`;

  // Fit bounds when origin/destination changes cleanly
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.LatLngBounds) return;
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: oLat, lng: oLng });
    bounds.extend({ lat: dLat, lng: dLng });
    if (current) {
      bounds.extend({ lat: current.lat, lng: current.lng });
    }
    map.fitBounds(bounds, 56);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    if (!map || !routesLib) return;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;

    const run = async () => {
      try {
        const result = await routesLib.Route.computeRoutes({
          origin: { lat: oLat, lng: oLng },
          destination: { lat: dLat, lng: dLng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });

        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        onRouteErrorRef.current?.(null);

        for (const oldLine of polylinesRef.current) {
          oldLine.setMap(null);
        }
        polylinesRef.current = [];

        const primaryRoute = result.routes?.[0];
        if (primaryRoute) {
          const lines = primaryRoute.createPolylines({
            polylineOptions: {
              strokeColor: '#0F172A',
              strokeOpacity: 0.85,
              strokeWeight: 5,
            },
          });
          for (const line of lines) {
            line.setMap(map);
          }
          polylinesRef.current = lines;

          const distanceKm =
            typeof primaryRoute.distanceMeters === 'number'
              ? Number((primaryRoute.distanceMeters / 1000).toFixed(1))
              : calculateDistanceKm({ lat: oLat, lng: oLng }, { lat: dLat, lng: dLng });
          const durationMinutes =
            typeof primaryRoute.durationMillis === 'number' &&
            Number.isFinite(primaryRoute.durationMillis)
              ? Math.max(1, Math.round(primaryRoute.durationMillis / 60000))
              : null;

          onMetricsRef.current?.({
            distanceKm,
            durationMinutes,
            source: 'routes-api',
          });
        }
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteErrorRef.current?.(
          'Live driving path preview is temporarily unavailable; showing pin-to-pin distance.'
        );
        onMetricsRef.current?.({
          distanceKm: calculateDistanceKm({ lat: oLat, lng: oLng }, { lat: dLat, lng: dLng }),
          durationMinutes: null,
          source: 'estimate',
        });
      } finally {
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
      }
    };

    if (!inFlightRef.current || inFlightRef.current.key !== requestKey) {
      inFlightRef.current = { key: requestKey, promise: run() };
    } else {
      void inFlightRef.current.promise;
    }

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, requestKey, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    return () => {
      for (const oldLine of polylinesRef.current) {
        oldLine.setMap(null);
      }
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export interface DeliveryLocationPickerProps {
  originName: string;
  originPoint: GeoPoint;
  destName: string;
  destPoint: GeoPoint;
  presets: { name: string; lat: number; lng: number }[];
  onOriginChange: (next: { name: string; lat: number; lng: number }) => void;
  onDestChange: (next: { name: string; lat: number; lng: number }) => void;
}

export function DeliveryLocationPicker({
  originName,
  originPoint,
  destName,
  destPoint,
  presets,
  onOriginChange,
  onDestChange,
}: DeliveryLocationPickerProps) {
  const apiKey = getGoogleMapsApiKey();
  const [pinMode, setPinMode] = useState<'origin' | 'dest'>('origin');
  const [metrics, setMetrics] = useState<RouteMetrics | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const fallbackKm = calculateDistanceKm(originPoint, destPoint);
  const displayDistanceKm = metrics?.distanceKm ?? fallbackKm;
  const directionsUrl = buildGoogleMapsDirectionsUrl(originPoint, destPoint);

  const handleMapClick = (ev: { detail?: { latLng?: { lat: number; lng: number } | null } }) => {
    const clicked = ev.detail?.latLng;
    if (!clicked) return;
    const lat = Number(clicked.lat.toFixed(5));
    const lng = Number(clicked.lng.toFixed(5));
    if (pinMode === 'origin') {
      onOriginChange({
        name: originName.trim() || `Pickup Pin (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        lat,
        lng,
      });
    } else {
      onDestChange({
        name: destName.trim() || `Drop-off Pin (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        lat,
        lng,
      });
    }
  };

  return (
    <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            Pickup &amp; Drop-off Navigation (Google Maps)
          </h3>
          <p className="text-xs text-slate-500">
            Search places or click the Google Map to set the exact pickup and drop-off pins.
          </p>
        </div>
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded hover:bg-slate-100 whitespace-nowrap self-start"
        >
          <Navigation className="w-3.5 h-3.5" />
          Preview Route in Google Maps
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <PlaceSearchInput
            id="man-origin"
            label="Pickup Location *"
            value={originName}
            placeholder="Search pickup address or facility..."
            onTextChange={(text) =>
              onOriginChange({ name: text, lat: originPoint.lat, lng: originPoint.lng })
            }
            onPlaceSelected={(place) => onOriginChange(place)}
          />
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={`pick-${p.name}`}
                type="button"
                onClick={() => onOriginChange({ name: p.name, lat: p.lat, lng: p.lng })}
                className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                  originName === p.name
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.name.replace(/ Semiconductor.*| Assembly.*| Port.*| Gigafactory.*/, '')}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <PlaceSearchInput
            id="man-dest"
            label="Drop-off Location *"
            value={destName}
            placeholder="Search drop-off address or warehouse..."
            onTextChange={(text) =>
              onDestChange({ name: text, lat: destPoint.lat, lng: destPoint.lng })
            }
            onPlaceSelected={(place) => onDestChange(place)}
          />
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={`drop-${p.name}`}
                type="button"
                onClick={() => onDestChange({ name: p.name, lat: p.lat, lng: p.lng })}
                className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                  destName === p.name
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.name.replace(/ Semiconductor.*| Assembly.*| Port.*| Gigafactory.*/, '')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Pin Mode Bar + Google Map */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded">
            <button
              type="button"
              onClick={() => setPinMode('origin')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${
                pinMode === 'origin'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tap map to move Pickup Pin
            </button>
            <button
              type="button"
              onClick={() => setPinMode('dest')}
              className={`px-2.5 py-1 rounded text-xs font-medium ${
                pinMode === 'dest'
                  ? 'bg-amber-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tap map to move Drop-off Pin
            </button>
          </div>

          <div className="font-mono text-xs text-slate-700">
            Route: {displayDistanceKm} km
            {metrics?.durationMinutes ? ` (~${metrics.durationMinutes} min drive)` : ''}
          </div>
        </div>

        {apiKey ? (
          <div className="h-72 w-full rounded border border-slate-300 overflow-hidden bg-slate-100">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={ATTRIBUTION_IDS}
              defaultCenter={originPoint}
              defaultZoom={10}
              gestureHandling="greedy"
              onClick={handleMapClick}
              style={{ width: '100%', height: '100%' }}
            >
              <AdvancedMarker position={originPoint} title={`Pickup: ${originName}`}>
                <Pin background="#0F172A" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
              </AdvancedMarker>
              <AdvancedMarker position={destPoint} title={`Drop-off: ${destName}`}>
                <Pin background="#D97706" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
              </AdvancedMarker>
              <RoutesPolylineLayer
                origin={originPoint}
                destination={destPoint}
                onMetrics={setMetrics}
                onRouteError={setRouteError}
              />
            </GoogleMap>
          </div>
        ) : (
          <div className="p-4 bg-white border border-slate-200 rounded text-xs text-slate-600 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                Google Maps preview key is not active in this session. Preset locations and Google Maps
                directions links remain ready.
              </span>
            </div>
            <span className="font-mono shrink-0">{displayDistanceKm} km</span>
          </div>
        )}

        {routeError && <p className="text-[11px] text-amber-700">{routeError}</p>}
      </div>
    </div>
  );
}

export interface DeliveryRouteGoogleMapProps {
  originName: string;
  originPoint: GeoPoint;
  destName: string;
  destPoint: GeoPoint;
  currentPoint: GeoPoint;
  driverLabel: string;
  heightClassName?: string;
}

export function DeliveryRouteGoogleMap({
  originName,
  originPoint,
  destName,
  destPoint,
  currentPoint,
  driverLabel,
  heightClassName = 'h-80',
}: DeliveryRouteGoogleMapProps) {
  const apiKey = getGoogleMapsApiKey();
  const [metrics, setMetrics] = useState<RouteMetrics | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const fallbackKm = calculateDistanceKm(originPoint, destPoint);

  if (!apiKey) {
    return (
      <div
        className={`${heightClassName} w-full bg-slate-100 border border-slate-200 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-600 space-y-2`}
      >
        <MapPin className="w-6 h-6 text-slate-500" />
        <p className="font-semibold text-slate-800">
          {originName} → {destName}
        </p>
        <p className="font-mono">
          Live Pin: {currentPoint.lat.toFixed(5)}, {currentPoint.lng.toFixed(5)} · Distance:{' '}
          {fallbackKm} km
        </p>
        <a
          href={buildGoogleMapsDirectionsUrl(currentPoint, destPoint)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded text-slate-800 font-medium hover:bg-slate-50"
        >
          <Navigation className="w-3.5 h-3.5" />
          Open Navigation in Google Maps
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className={`${heightClassName} w-full overflow-hidden bg-slate-100 relative`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          defaultCenter={currentPoint}
          defaultZoom={11}
          gestureHandling="greedy"
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker position={originPoint} title={`Pickup: ${originName}`}>
            <Pin background="#0F172A" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
          </AdvancedMarker>

          <AdvancedMarker position={destPoint} title={`Drop-off: ${destName}`}>
            <Pin background="#D97706" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
          </AdvancedMarker>

          <AdvancedMarker
            position={currentPoint}
            title={`Driver (${driverLabel}): ${currentPoint.lat.toFixed(4)}, ${currentPoint.lng.toFixed(4)}`}
            zIndex={10}
          >
            <Pin background="#059669" glyphColor="#FFFFFF" borderColor="#ECFDF5" scale={1.15} />
          </AdvancedMarker>

          <RoutesPolylineLayer
            origin={originPoint}
            destination={destPoint}
            current={currentPoint}
            onMetrics={setMetrics}
            onRouteError={setRouteError}
          />
        </GoogleMap>
      </div>

      <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-900 inline-block" />
            Pickup
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
            Driver ({driverLabel})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" />
            Drop-off
          </span>
        </div>
        <div className="flex items-center gap-3">
          {metrics?.durationMinutes && (
            <span className="font-mono text-slate-700">
              Drive Route: {metrics.distanceKm} km (~{metrics.durationMinutes} min)
            </span>
          )}
          <a
            href={buildGoogleMapsDirectionsUrl(currentPoint, destPoint)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-slate-900 hover:underline"
          >
            <Navigation className="w-3 h-3" />
            Navigate in Google Maps
          </a>
        </div>
      </div>

      {routeError && <p className="px-4 pb-2 text-[11px] text-amber-700">{routeError}</p>}
    </div>
  );
}
