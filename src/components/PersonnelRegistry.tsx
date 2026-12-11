import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Pencil,
  ScanFace,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type {
  AuthorizedPersonnel,
  LuxandFaceSummary,
  PersonnelRole,
  PersonnelStatus,
} from '../types';
import { parseApiJsonResponse } from '../utils/api';
import { compressCanvasToDataUrl, compressFileToDataUrl } from '../utils/image';
import { validatePersonnelInput } from '../utils/verification';
import { StatusBadge } from './StatusBadge';

export function PersonnelRegistry() {
  const { personnel, addPersonnel, updatePersonnel, removePersonnel } = useVault();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [role, setRole] = useState<PersonnelRole>('Driver');
  const [status, setStatus] = useState<PersonnelStatus>('Active');
  const [portraitDataUrl, setPortraitDataUrl] = useState('');

  const [visionScanning, setVisionScanning] = useState(false);
  const [visionScanResult, setVisionScanResult] = useState<LuxandFaceSummary | null>(null);
  const [visionScanError, setVisionScanError] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is unavailable here. Upload a photo instead.');
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' }, width: { ideal: 480 }, height: { ideal: 480 } },
          audio: false,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          throw firstErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera access unavailable (${err.message}). Upload a photo instead.`
          : 'Camera access unavailable. Upload a photo instead.'
      );
    }
  };

  const captureFromWebcam = () => {
    if (!videoRef.current) return;
    try {
      const compressed = compressCanvasToDataUrl(videoRef.current, 280, 0.76);
      setPortraitDataUrl(compressed);
      setVisionScanResult(null);
      setVisionScanError(null);
      stopCamera();
      setFormError(null);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to capture webcam frame.');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setVisionScanResult(null);
    setVisionScanError(null);
    try {
      const compressed = await compressFileToDataUrl(file, 280, 0.76);
      setPortraitDataUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not process image file.');
    }
  };

  const handleLuxandPortraitScan = async () => {
    if (!portraitDataUrl) return;
    setVisionScanning(true);
    setVisionScanResult(null);
    setVisionScanError(null);
    try {
      const resp = await fetch('/api/luxand-detect-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: portraitDataUrl }),
      });
      const data = await parseApiJsonResponse<{ face?: LuxandFaceSummary; error?: string }>(resp);
      if (!resp.ok || !data.face) {
        throw new Error(data.error || `Luxand.cloud API returned HTTP ${resp.status}.`);
      }
      setVisionScanResult(data.face);
    } catch (err) {
      setVisionScanError(
        err instanceof Error ? err.message : 'Luxand.cloud face scan could not be completed.'
      );
    } finally {
      setVisionScanning(false);
    }
  };

  const resetForm = () => {
    stopCamera();
    setEditingId(null);
    setFullName('');
    setEmployeeId('');
    setCompanyName('');
    setRole('Driver');
    setStatus('Active');
    setPortraitDataUrl('');
    setVisionScanResult(null);
    setVisionScanError(null);
    setFormError(null);
  };

  const openNewEnrollment = () => {
    resetForm();
    setShowForm(true);
  };

  const startEditingPerson = (person: AuthorizedPersonnel) => {
    stopCamera();
    setEditingId(person.id);
    setFullName(person.fullName);
    setEmployeeId(person.employeeId);
    setCompanyName(person.companyName);
    setRole(person.role);
    setStatus(person.status);
    setPortraitDataUrl(person.portraitDataUrl);
    setVisionScanResult(null);
    setVisionScanError(null);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const input = {
      fullName,
      employeeId,
      companyName,
      role,
      status,
      portraitDataUrl,
    };

    const errMsg = validatePersonnelInput(input);
    if (errMsg) {
      setFormError(errMsg);
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await updatePersonnel(editingId, {
          fullName: input.fullName,
          employeeId: input.employeeId,
          companyName: input.companyName,
          role: input.role,
          status: input.status,
          portraitDataUrl: input.portraitDataUrl,
        });
      } else {
        await addPersonnel(input);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save personnel record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">People &amp; Drivers</h2>
          <p className="text-sm text-slate-600">
            Saved drivers and receivers with their profile photos and Luxand.cloud face check.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              resetForm();
              setShowForm(false);
            } else {
              openNewEnrollment();
            }
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {showForm ? <X className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
          {showForm ? 'Close Form' : 'Add Person'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-5"
        >
          <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {editingId
                  ? `Edit Person: ${fullName || editingId}`
                  : 'Add Driver or Receiver'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                All fields and a clear face photo are required before deliveries can be verified.
              </p>
            </div>
            {editingId && (
              <span className="font-mono text-xs text-slate-500">Record ID: {editingId}</span>
            )}
          </div>

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Photo Capture & Luxand.cloud Check Column */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Saved Photo *
              </label>

              <div className="aspect-square w-full max-w-[240px] bg-slate-100 border border-slate-300 rounded overflow-hidden flex items-center justify-center">
                {cameraActive ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                ) : portraitDataUrl ? (
                  <img
                    src={portraitDataUrl}
                    alt="Enrolled reference portrait"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4">
                    <Camera className="w-8 h-8 text-slate-400 mx-auto mb-1.5" />
                    <p className="text-xs text-slate-500">No portrait captured</p>
                  </div>
                )}
              </div>

              {cameraError && <p className="text-xs text-amber-700">{cameraError}</p>}

              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Use Webcam
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={captureFromWebcam}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800 transition-colors"
                    >
                      Capture Portrait
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </>
                )}

                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>

                {portraitDataUrl && (
                  <button
                    type="button"
                    disabled={visionScanning}
                    onClick={() => void handleLuxandPortraitScan()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 bg-slate-50 rounded hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    {visionScanning ? 'Scanning Face...' : 'Scan Face (Luxand.cloud)'}
                  </button>
                )}
              </div>

              {visionScanError && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                  {visionScanError}
                </p>
              )}

              {visionScanResult && (
                <div
                  className={`p-2.5 rounded border text-xs space-y-1 ${
                    visionScanResult.qualityPassed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <p className="font-semibold">{visionScanResult.summary}</p>
                  <p className="font-mono text-[11px]">
                    Box: {visionScanResult.boundingBox} · Confidence: {visionScanResult.confidence}%
                    {visionScanResult.age !== undefined ? ` · Age ~${visionScanResult.age}` : ''}
                    {visionScanResult.gender ? ` · ${visionScanResult.gender}` : ''}
                  </p>
                </div>
              )}
            </div>

            {/* Metadata Fields (Vehicle Plate & Assigned Facility removed) */}
            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
              <div>
                <label htmlFor="pers-fullname" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="pers-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Juan Dela Cruz"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label htmlFor="pers-empid" className="block text-xs font-semibold text-slate-700 mb-1">
                  ID Number *
                </label>
                <input
                  id="pers-empid"
                  type="text"
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="e.g. DRV-101"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label htmlFor="pers-company" className="block text-xs font-semibold text-slate-700 mb-1">
                  Company Name *
                </label>
                <input
                  id="pers-company"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Manila Rapid Freight Corp."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label htmlFor="pers-role" className="block text-xs font-semibold text-slate-700 mb-1">
                  Role *
                </label>
                <select
                  id="pers-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as PersonnelRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="Driver">Driver</option>
                  <option value="Receiver">Receiver</option>
                </select>
              </div>

              <div>
                <label htmlFor="pers-status" className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Status *
                </label>
                <select
                  id="pers-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PersonnelStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="Active">Active</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Revoked">Revoked</option>
                </select>
              </div>

            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : editingId
                  ? 'Save Changes'
                  : 'Save Person'}
            </button>
          </div>
        </form>
      )}

      {/* People List */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {personnel.length === 0 ? (
          <div className="p-10 text-center">
            <UserPlus className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">
              No people added yet
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add drivers and receivers with their photos so they can be assigned to deliveries.
            </p>
            {!showForm && (
              <button
                type="button"
                onClick={openNewEnrollment}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                Add First Person
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Person</th>
                  <th className="py-2.5 px-4">ID Number</th>
                  <th className="py-2.5 px-4">Company</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {personnel.map((person) => (
                  <tr key={person.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={person.portraitDataUrl}
                          alt={`Portrait of ${person.fullName}`}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
                        />
                        <div>
                          <p className="text-xs font-semibold text-slate-900">{person.fullName}</p>
                          <p className="text-xs text-slate-500">{person.role}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-800">
                      {person.employeeId}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 font-medium">
                      {person.companyName}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={person.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Edit ${person.fullName}`}
                          onClick={() => startEditingPerson(person)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 text-slate-700 rounded hover:bg-slate-100"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <select
                          aria-label={`Change clearance status for ${person.fullName}`}
                          value={person.status}
                          onChange={(e) =>
                            void updatePersonnel(person.id, {
                              status: e.target.value as PersonnelStatus,
                            })
                          }
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800"
                        >
                          <option value="Active">Active</option>
                          <option value="Suspended">Suspended</option>
                          <option value="Revoked">Revoked</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`Remove ${person.fullName}`}
                          onClick={() => void removePersonnel(person.id)}
                          className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded hover:border-red-200"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
