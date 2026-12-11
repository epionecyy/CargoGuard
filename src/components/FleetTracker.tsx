import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  ExternalLink,
  Link2,
  LocateFixed,
  Navigation,
  Play,
  Square,
  Truck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  buildTrackingUrl,
  calculateDistanceKm,
  interpolateCoordinates,
  isTrackingLinkAvailable,
} from '../utils/verification';
import { DeliveryRouteGoogleMap } from './GoogleMapsRouteHelpers';
import { StatusBadge } from './StatusBadge';

export interface FleetTrackerProps {
  onOpenTrackingLink?: (manifestId: string, sealNumber: string) => void;
}

export function FleetTracker({ onOpenTrackingLink }: FleetTrackerProps) {
  const {
    shipments,
    personnel,
    selectedShipmentId,
    setSelectedShipmentId,
    checkpoints,
    updateShipmentProgress,
    setActiveTab,
  } = useVault();

  const activeShipment = useMemo(
    () => shipments.find((s) => s.id === selectedShipmentId) || shipments[0] || null,
    [shipments, selectedShipmentId]
  );

  const [simulating, setSimulating] = useState(false);
  const [simProgress, setSimProgress] = useState(0.25);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const simProgressRef = useRef(simProgress);
  simProgressRef.current = simProgress;

  const driver = useMemo(
    () => personnel.find((p) => p.id === activeShipment?.driverId),
    [personnel, activeShipment]
  );

  // Stop simulation when switching away or completing shipment
  useEffect(() => {
    if (!activeShipment || activeShipment.status === 'Verified & Completed') {
      setSimulating(false);
    }
  }, [activeShipment]);

  useEffect(() => {
    if (!simulating || !activeShipment) return;

    const timer = window.setInterval(() => {
      const nextProgress = Math.min(1, Number((simProgressRef.current + 0.15).toFixed(2)));
      setSimProgress(nextProgress);

      const coords = interpolateCoordinates(
        { lat: activeShipment.originLat, lng: activeShipment.originLng },
        { lat: activeShipment.destLat, lng: activeShipment.destLng },
        nextProgress
      );

      const reachedGate = nextProgress >= 1;
      void updateShipmentProgress({
        shipmentId: activeShipment.id,
        lat: coords.lat,
        lng: coords.lng,
        status: reachedGate ? 'At Gate - Pending Verification' : 'In Transit',
        eventType: reachedGate ? 'Arrived at Gate' : 'GPS Telemetry Ping',
        locationLabel: reachedGate
          ? `${activeShipment.destinationWarehouse} (Arrived)`
          : `On Route (${Math.round(nextProgress * 100)}%)`,
        actorName: driver?.fullName || 'Delivery Driver',
        notes: reachedGate
          ? 'Driver arrived at drop-off location.'
          : `Live location update (${Math.round(nextProgress * 100)}% complete).`,
      });

      if (reachedGate) {
        setSimulating(false);
      }
    }, 2400);

    return () => window.clearInterval(timer);
  }, [simulating, activeShipment, driver, updateShipmentProgress]);

  const handleBrowserGpsPing = () => {
    if (!activeShipment) return;
    setGeoStatus('Checking your device location...');
    if (!navigator.geolocation) {
      setGeoStatus('Location sharing is not available on this device.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setGeoStatus(`Saved device location: ${lat}, ${lng}`);
        void updateShipmentProgress({
          shipmentId: activeShipment.id,
          lat,
          lng,
          status:
            activeShipment.status === 'Scheduled' ? 'In Transit' : activeShipment.status,
          eventType: 'GPS Telemetry Ping',
          locationLabel: 'Device Location Update',
          actorName: driver?.fullName || 'Delivery Driver',
          notes: `Location accuracy ±${Math.round(pos.coords.accuracy)}m`,
        });
      },
      (err) => {
        setGeoStatus(`Could not get location (${err.message}). Use Simulate Movement to test.`);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  if (!activeShipment) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-10 text-center">
        <Navigation className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-900">No active deliveries to track</p>
        <p className="text-xs text-slate-500 mt-1">
          Create a delivery to view live Google Maps tracking updates and share a receiver link.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('manifests')}
          className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800"
        >
          Go to Deliveries
        </button>
      </div>
    );
  }

  const totalDistanceKm = calculateDistanceKm(
    { lat: activeShipment.originLat, lng: activeShipment.originLng },
    { lat: activeShipment.destLat, lng: activeShipment.destLng }
  );
  const remainingKm = calculateDistanceKm(
    { lat: activeShipment.currentLat, lng: activeShipment.currentLng },
    { lat: activeShipment.destLat, lng: activeShipment.destLng }
  );

  const linkReady = isTrackingLinkAvailable(activeShipment.status);
  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const trackingUrl = buildTrackingUrl(
    originUrl,
    activeShipment.manifestId,
    activeShipment.sealNumber
  );

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setGeoStatus(`Receiver tracking link: ${trackingUrl}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">Live Delivery Tracking</h2>
          <p className="text-sm text-slate-600">
            Track delivery location on Google Maps and share a receiver tracking link once in transit.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Select delivery to track"
            value={activeShipment.id}
            onChange={(e) => {
              setSimulating(false);
              setSelectedShipmentId(e.target.value);
            }}
            className="px-3 py-2 text-xs font-mono border border-slate-300 rounded bg-white text-slate-900"
          >
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.manifestId} — {s.status}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleBrowserGpsPing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50 whitespace-nowrap"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            Update My Location
          </button>

          <button
            type="button"
            disabled={activeShipment.status === 'Verified & Completed'}
            onClick={() => setSimulating((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded transition-colors disabled:opacity-50 whitespace-nowrap ${
              simulating
                ? 'bg-red-700 text-white hover:bg-red-800'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {simulating ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {simulating ? 'Stop Simulation' : 'Simulate Movement'}
          </button>
        </div>
      </div>

      {/* Shareable J&T-style Receiver Tracking Link */}
      <div className="bg-white border border-slate-200 rounded-md p-4">
        {linkReady ? (
          <div
            data-testid="shareable-tracking-card"
            className="flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Receiver Package Tracking Link</span>
                <span className="font-mono text-[11px] px-2 py-0.5 bg-slate-100 border border-slate-200 rounded">
                  ID: {activeShipment.manifestId}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 bg-slate-100 border border-slate-200 rounded">
                  Seal: {activeShipment.sealNumber}
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-600 truncate" title={trackingUrl}>
                {trackingUrl}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Tracking Link
                  </>
                )}
              </button>
              {onOpenTrackingLink && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenTrackingLink(activeShipment.manifestId, activeShipment.sealNumber)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Receiver View
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-slate-600">
              <span className="font-semibold text-slate-900">Tracking link pending:</span> Confirm
              this delivery as <span className="font-semibold">In Transit</span> to generate the
              shareable receiver link with Delivery ID &amp; Seal Code.
            </div>
            <button
              type="button"
              onClick={() =>
                void updateShipmentProgress({
                  shipmentId: activeShipment.id,
                  lat: activeShipment.originLat,
                  lng: activeShipment.originLng,
                  status: 'In Transit',
                  eventType: 'Departed Origin',
                  locationLabel: activeShipment.originFactory,
                  actorName: driver?.fullName || 'Delivery Driver',
                  notes: 'Package picked up; live tracking link activated for receiver.',
                })
              }
              className="px-3.5 py-2 bg-amber-600 text-white font-semibold rounded hover:bg-amber-700 whitespace-nowrap self-start"
            >
              Confirm In Transit
            </button>
          </div>
        )}
      </div>

      {geoStatus && (
        <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded text-xs text-slate-700 font-mono">
          {geoStatus}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Google Maps Route Visualizer */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-semibold text-slate-900">
                {activeShipment.manifestId}
              </span>
              <StatusBadge status={activeShipment.status} />
            </div>
            <div className="font-mono text-xs text-slate-600">
              {activeShipment.currentLat.toFixed(5)}, {activeShipment.currentLng.toFixed(5)}
            </div>
          </div>

          <DeliveryRouteGoogleMap
            originName={activeShipment.originFactory}
            originPoint={{ lat: activeShipment.originLat, lng: activeShipment.originLng }}
            destName={activeShipment.destinationWarehouse}
            destPoint={{ lat: activeShipment.destLat, lng: activeShipment.destLng }}
            currentPoint={{ lat: activeShipment.currentLat, lng: activeShipment.currentLng }}
            driverLabel={driver?.employeeId || 'DRIVER'}
            heightClassName="h-80"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-t border-slate-200 text-xs">
            <div className="p-3.5">
              <p className="text-slate-500">Pickup Location</p>
              <p className="font-medium text-slate-900 mt-0.5 truncate">
                {activeShipment.originFactory}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-slate-500">Drop-off Location</p>
              <p className="font-medium text-slate-900 mt-0.5 truncate">
                {activeShipment.destinationWarehouse}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-slate-500">Direct Distance</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">{totalDistanceKm} km</p>
            </div>
            <div className="p-3.5">
              <p className="text-slate-500">Remaining</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">{remainingKm} km</p>
            </div>
          </div>
        </div>

        {/* Driver Location & Timeline */}
        <div className="bg-white border border-slate-200 rounded-md flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">Delivery Updates</h3>
            </div>
            {activeShipment.status === 'At Gate - Pending Verification' && (
              <button
                type="button"
                onClick={() => setActiveTab('gate-scanner')}
                className="text-xs font-semibold text-slate-900 underline underline-offset-4"
              >
                Verify Delivery
              </button>
            )}
          </div>

          {driver && (
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
              <Truck className="w-4 h-4 text-slate-600 shrink-0" />
              <div className="text-xs">
                <p className="font-semibold text-slate-900">
                  {driver.fullName} · <span className="font-mono">{driver.employeeId}</span>
                </p>
                <p className="text-slate-500">
                  {driver.companyName} · Status: {driver.status}
                </p>
              </div>
            </div>
          )}

          <div className="p-4 space-y-3 overflow-y-auto max-h-[380px] flex-1">
            {checkpoints.length === 0 ? (
              <p className="text-xs text-slate-500">No checkpoint logs recorded yet.</p>
            ) : (
              checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{cp.eventType}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(cp.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{cp.locationLabel}</p>
                  <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                    {cp.lat.toFixed(4)}, {cp.lng.toFixed(4)} · {cp.actorName}
                  </p>
                  {cp.notes && <p className="text-xs text-slate-600 mt-1">{cp.notes}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
