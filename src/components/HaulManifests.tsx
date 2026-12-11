import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FilePlus2, FileText, Link2, MapPin, ScanFace } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  buildTrackingUrl,
  isTrackingLinkAvailable,
  validateManifestInput,
} from '../utils/verification';
import { DeliveryLocationPicker } from './GoogleMapsRouteHelpers';
import { StatusBadge } from './StatusBadge';

const FACILITY_PRESETS = [
  { name: 'Fremont Semiconductor Fab 1', lat: 37.5485, lng: -121.9886 },
  { name: 'San Jose Assembly Annex', lat: 37.3382, lng: -121.8863 },
  { name: 'Oakland Port Vault B', lat: 37.7955, lng: -122.2792 },
  { name: 'Reno Gigafactory Depot', lat: 39.5376, lng: -119.4404 },
];

export interface HaulManifestsProps {
  onOpenTrackingLink?: (manifestId: string, sealNumber: string) => void;
}

export function HaulManifests({ onOpenTrackingLink }: HaulManifestsProps) {
  const {
    personnel,
    shipments,
    createManifest,
    updateShipmentProgress,
    setSelectedShipmentId,
    setActiveTab,
  } = useVault();

  const drivers = useMemo(() => personnel.filter((p) => p.role === 'Driver'), [personnel]);
  const receivers = useMemo(() => personnel.filter((p) => p.role === 'Receiver'), [personnel]);
  const allCandidates = personnel;

  const [showCreate, setShowCreate] = useState(false);
  const [manifestId, setManifestId] = useState(`CGV-${Math.floor(1000 + Math.random() * 8999)}-X`);
  const [cargoDescription, setCargoDescription] = useState('');
  const [sealNumber, setSealNumber] = useState(`SL-${Math.floor(10000 + Math.random() * 89999)}`);
  const [originFactory, setOriginFactory] = useState(FACILITY_PRESETS[0].name);
  const [originPoint, setOriginPoint] = useState({
    lat: FACILITY_PRESETS[0].lat,
    lng: FACILITY_PRESETS[0].lng,
  });
  const [destinationWarehouse, setDestinationWarehouse] = useState(FACILITY_PRESETS[2].name);
  const [destPoint, setDestPoint] = useState({
    lat: FACILITY_PRESETS[2].lat,
    lng: FACILITY_PRESETS[2].lng,
  });
  const [driverId, setDriverId] = useState('');
  const [receiverId, setReceiverId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [trackingBanner, setTrackingBanner] = useState<{
    manifestId: string;
    sealNumber: string;
    url: string;
  } | null>(null);

  const effectiveDriverId = driverId || drivers[0]?.id || allCandidates[0]?.id || '';
  const effectiveReceiverId =
    receiverId || receivers[0]?.id || allCandidates[1]?.id || allCandidates[0]?.id || '';

  const personnelLookup = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of personnel) {
      map[p.id] = `${p.fullName} (${p.employeeId})`;
    }
    return map;
  }, [personnel]);

  const handleCopyTrackingLink = async (id: string, mId: string, seal: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = buildTrackingUrl(origin, mId, seal);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2200);
    } catch {
      setTrackingBanner({ manifestId: mId, sealNumber: seal, url });
    }
  };

  const handleConfirmInTransit = async (s: (typeof shipments)[number]) => {
    await updateShipmentProgress({
      shipmentId: s.id,
      lat: s.originLat,
      lng: s.originLng,
      status: 'In Transit',
      eventType: 'Departed Origin',
      locationLabel: s.originFactory,
      actorName: personnelLookup[s.driverId] || 'Assigned Driver',
      notes: 'Package checked at pickup; delivery confirmed In Transit.',
    });
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = buildTrackingUrl(origin, s.manifestId, s.sealNumber);
    setTrackingBanner({ manifestId: s.manifestId, sealNumber: s.sealNumber, url });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const input = {
      manifestId,
      cargoDescription,
      sealNumber,
      originFactory,
      destinationWarehouse,
      originLat: originPoint.lat,
      originLng: originPoint.lng,
      destLat: destPoint.lat,
      destLng: destPoint.lng,
      driverId: effectiveDriverId,
      receiverId: effectiveReceiverId,
    };

    const err = validateManifestInput(input);
    if (err) {
      setFormError(err);
      return;
    }

    setSubmitting(true);
    try {
      await createManifest(input);
      setManifestId(`CGV-${Math.floor(1000 + Math.random() * 8999)}-X`);
      setCargoDescription('');
      setSealNumber(`SL-${Math.floor(10000 + Math.random() * 89999)}`);
      setShowCreate(false);
    } catch (e2) {
      setFormError(e2 instanceof Error ? e2.message : 'Failed to save delivery.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Deliveries</h2>
          <p className="text-sm text-slate-600">
            Create deliveries with a seal code, Google Maps pickup and drop-off pins, and assigned driver and receiver.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          {showCreate ? 'Close Form' : 'New Delivery'}
        </button>
      </div>

      {trackingBanner && (
        <div
          data-testid="tracking-link-banner"
          className="p-4 bg-emerald-50 border border-emerald-300 rounded-md flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-emerald-950"
        >
          <div className="space-y-1 min-w-0">
            <p className="font-semibold flex items-center gap-1.5">
              <Link2 className="w-4 h-4 shrink-0" />
              Tracking link ready for {trackingBanner.manifestId} (Seal {trackingBanner.sealNumber})
            </p>
            <p className="font-mono text-[11px] truncate text-emerald-900">{trackingBanner.url}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                void handleCopyTrackingLink(
                  trackingBanner.manifestId,
                  trackingBanner.manifestId,
                  trackingBanner.sealNumber
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-400 rounded font-semibold hover:bg-emerald-100"
            >
              {copiedId === trackingBanner.manifestId ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </>
              )}
            </button>
            {onOpenTrackingLink && (
              <button
                type="button"
                onClick={() =>
                  onOpenTrackingLink(trackingBanner.manifestId, trackingBanner.sealNumber)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-800 text-white rounded font-semibold hover:bg-emerald-900"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Tracker
              </button>
            )}
          </div>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-5"
        >
          {personnel.length === 0 ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                Add at least one Driver or Receiver first before creating a delivery.
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('personnel')}
                className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded whitespace-nowrap"
              >
                Add Person First
              </button>
            </div>
          ) : (
            <>
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="man-id" className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery ID *
                  </label>
                  <input
                    id="man-id"
                    type="text"
                    required
                    value={manifestId}
                    onChange={(e) => setManifestId(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label htmlFor="man-seal" className="block text-xs font-semibold text-slate-700 mb-1">
                    Package Seal Code *
                  </label>
                  <input
                    id="man-seal"
                    type="text"
                    required
                    value={sealNumber}
                    onChange={(e) => setSealNumber(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor="man-cargo" className="block text-xs font-semibold text-slate-700 mb-1">
                    Item Description *
                  </label>
                  <input
                    id="man-cargo"
                    type="text"
                    required
                    value={cargoDescription}
                    onChange={(e) => setCargoDescription(e.target.value)}
                    placeholder="e.g. Electronics Box #12"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                  />
                </div>
              </div>

              <DeliveryLocationPicker
                originName={originFactory}
                originPoint={originPoint}
                destName={destinationWarehouse}
                destPoint={destPoint}
                presets={FACILITY_PRESETS}
                onOriginChange={(next) => {
                  setOriginFactory(next.name);
                  setOriginPoint({ lat: next.lat, lng: next.lng });
                }}
                onDestChange={(next) => {
                  setDestinationWarehouse(next.name);
                  setDestPoint({ lat: next.lat, lng: next.lng });
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="man-driver" className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Driver *
                  </label>
                  <select
                    id="man-driver"
                    value={effectiveDriverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  >
                    {(drivers.length > 0 ? drivers : allCandidates).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.employeeId} · {p.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="man-receiver" className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Receiver *
                  </label>
                  <select
                    id="man-receiver"
                    value={effectiveReceiverId}
                    onChange={(e) => setReceiverId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  >
                    {(receivers.length > 0 ? receivers : allCandidates).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.employeeId} · {p.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Delivery'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* Deliveries Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {shipments.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">No deliveries yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Create a delivery to assign a driver, receiver, seal code, and Google Maps route.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Delivery &amp; Seal Code</th>
                  <th className="py-2.5 px-4">Item &amp; Route</th>
                  <th className="py-2.5 px-4">Driver &amp; Receiver</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {shipments.map((s) => {
                  const linkReady = isTrackingLinkAvailable(s.status);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs">
                        <p className="font-semibold text-slate-900">{s.manifestId}</p>
                        <p className="text-slate-500">{s.sealNumber}</p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-slate-900">{s.cargoDescription}</p>
                        <p className="text-slate-500">
                          {s.originFactory} → {s.destinationWarehouse}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <p>Driver: {personnelLookup[s.driverId] || s.driverId}</p>
                        <p className="text-slate-500">
                          Receiver: {personnelLookup[s.receiverId] || s.receiverId}
                        </p>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {s.status === 'Scheduled' && (
                            <button
                              type="button"
                              onClick={() => void handleConfirmInTransit(s)}
                              className="px-2.5 py-1.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100"
                            >
                              Start Delivery
                            </button>
                          )}
                          {s.status === 'In Transit' && (
                            <button
                              type="button"
                              onClick={() =>
                                void updateShipmentProgress({
                                  shipmentId: s.id,
                                  lat: s.destLat,
                                  lng: s.destLng,
                                  status: 'At Gate - Pending Verification',
                                  eventType: 'Arrived at Gate',
                                  locationLabel: s.destinationWarehouse,
                                  actorName: personnelLookup[s.driverId] || 'Assigned Driver',
                                  notes:
                                    'Arrived at drop-off; ready for face check and 2-step confirmation.',
                                })
                              }
                              className="px-2.5 py-1.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100"
                            >
                              Mark Arrived
                            </button>
                          )}
                          {linkReady && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyTrackingLink(s.id, s.manifestId, s.sealNumber)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-emerald-300 bg-emerald-50 text-emerald-900 rounded hover:bg-emerald-100"
                            >
                              {copiedId === s.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Link2 className="w-3.5 h-3.5" />
                                  Copy Link
                                </>
                              )}
                            </button>
                          )}
                          {linkReady && onOpenTrackingLink && (
                            <button
                              type="button"
                              onClick={() => onOpenTrackingLink(s.manifestId, s.sealNumber)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-100"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Receiver View
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShipmentId(s.id);
                              setActiveTab('fleet-tracker');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-100"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            Track
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShipmentId(s.id);
                              setActiveTab('gate-scanner');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                          >
                            <ScanFace className="w-3.5 h-3.5" />
                            Verify
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
