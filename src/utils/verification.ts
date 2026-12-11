import type {
  FaceVerificationResult,
  GateLockState,
  PersonnelRole,
  PersonnelStatus,
  ShipmentStatus,
} from '../types';

// Synchronized verbatim with firebase-blueprint.json constraints
export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  employeeIdPattern: /^[a-zA-Z0-9_-]+$/,
  manifestCodePattern: /^[A-Z0-9-]+$/,
  fullNameMin: 2,
  fullNameMax: 100,
  employeeIdMin: 2,
  employeeIdMax: 40,
  companyNameMin: 2,
  companyNameMax: 100,
  facilityMin: 2,
  facilityMax: 120,
  portraitMaxLen: 120000,
  manifestIdMin: 3,
  manifestIdMax: 40,
  cargoDescMin: 3,
  cargoDescMax: 200,
  sealNumberMin: 3,
  sealNumberMax: 40,
  notesMax: 300,
} as const;

export const FACE_PASS_THRESHOLD = 85;

export interface PersonnelFormInput {
  fullName: string;
  employeeId: string;
  companyName: string;
  role: PersonnelRole;
  status: PersonnelStatus;
  portraitDataUrl: string;
}

export interface ManifestFormInput {
  manifestId: string;
  cargoDescription: string;
  sealNumber: string;
  originFactory: string;
  destinationWarehouse: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  driverId: string;
  receiverId: string;
}

export function validatePersonnelInput(input: PersonnelFormInput): string | null {
  const fullName = input.fullName.trim();
  const employeeId = input.employeeId.trim();
  const companyName = input.companyName.trim();

  if (fullName.length < BLUEPRINT_LIMITS.fullNameMin || fullName.length > BLUEPRINT_LIMITS.fullNameMax) {
    return `Full Name must be between ${BLUEPRINT_LIMITS.fullNameMin} and ${BLUEPRINT_LIMITS.fullNameMax} characters.`;
  }
  if (
    employeeId.length < BLUEPRINT_LIMITS.employeeIdMin ||
    employeeId.length > BLUEPRINT_LIMITS.employeeIdMax ||
    !BLUEPRINT_LIMITS.employeeIdPattern.test(employeeId)
  ) {
    return 'ID Number must be 2–40 letters, numbers, underscores, or hyphens.';
  }
  if (companyName.length < BLUEPRINT_LIMITS.companyNameMin || companyName.length > BLUEPRINT_LIMITS.companyNameMax) {
    return `Company Name must be between ${BLUEPRINT_LIMITS.companyNameMin} and ${BLUEPRINT_LIMITS.companyNameMax} characters.`;
  }
  if (!input.portraitDataUrl || !input.portraitDataUrl.startsWith('data:image/')) {
    return 'A saved photo (from your camera or uploaded) is required.';
  }
  if (input.portraitDataUrl.length > BLUEPRINT_LIMITS.portraitMaxLen) {
    return 'Photo is too large (must be under 120 KB).';
  }
  return null;
}

export function validateManifestInput(input: ManifestFormInput): string | null {
  const manifestId = input.manifestId.trim().toUpperCase();
  const cargoDescription = input.cargoDescription.trim();
  const sealNumber = input.sealNumber.trim().toUpperCase();
  const originFactory = input.originFactory.trim();
  const destinationWarehouse = input.destinationWarehouse.trim();

  if (
    manifestId.length < BLUEPRINT_LIMITS.manifestIdMin ||
    manifestId.length > BLUEPRINT_LIMITS.manifestIdMax ||
    !BLUEPRINT_LIMITS.manifestCodePattern.test(manifestId)
  ) {
    return 'Delivery ID must be 3–40 uppercase letters, numbers, or hyphens.';
  }
  if (cargoDescription.length < BLUEPRINT_LIMITS.cargoDescMin || cargoDescription.length > BLUEPRINT_LIMITS.cargoDescMax) {
    return `Item Description must be between ${BLUEPRINT_LIMITS.cargoDescMin} and ${BLUEPRINT_LIMITS.cargoDescMax} characters.`;
  }
  if (
    sealNumber.length < BLUEPRINT_LIMITS.sealNumberMin ||
    sealNumber.length > BLUEPRINT_LIMITS.sealNumberMax ||
    !BLUEPRINT_LIMITS.manifestCodePattern.test(sealNumber)
  ) {
    return 'Package Seal Code must be 3–40 uppercase letters, numbers, or hyphens.';
  }
  if (originFactory.length < BLUEPRINT_LIMITS.facilityMin || originFactory.length > BLUEPRINT_LIMITS.facilityMax) {
    return 'Pickup Location must be 2–120 characters.';
  }
  if (destinationWarehouse.length < BLUEPRINT_LIMITS.facilityMin || destinationWarehouse.length > BLUEPRINT_LIMITS.facilityMax) {
    return 'Drop-off Location must be 2–120 characters.';
  }
  if (!input.driverId || !BLUEPRINT_LIMITS.idPattern.test(input.driverId)) {
    return 'Select a saved Driver.';
  }
  if (!input.receiverId || !BLUEPRINT_LIMITS.idPattern.test(input.receiverId)) {
    return 'Select a saved Receiver.';
  }
  if (
    !Number.isFinite(input.originLat) ||
    input.originLat < -90 ||
    input.originLat > 90 ||
    !Number.isFinite(input.originLng) ||
    input.originLng < -180 ||
    input.originLng > 180
  ) {
    return 'Pickup GPS coordinates are out of range.';
  }
  if (
    !Number.isFinite(input.destLat) ||
    input.destLat < -90 ||
    input.destLat > 90 ||
    !Number.isFinite(input.destLng) ||
    input.destLng < -180 ||
    input.destLng > 180
  ) {
    return 'Drop-off GPS coordinates are out of range.';
  }
  return null;
}

export function evaluateFaceVerification(result: Pick<FaceVerificationResult, 'match' | 'confidenceScore'>): boolean {
  return result.match === true && Number(result.confidenceScore) >= FACE_PASS_THRESHOLD;
}

export interface TwoFactorDetailsInput {
  enteredName: string;
  enteredEmployeeId: string;
  enteredSealNumber: string;
  confirmed: boolean;
}

export interface TwoFactorExpectedDetails {
  fullName: string;
  employeeId: string;
  sealNumber: string;
}

export interface TwoFactorVerificationResult {
  verified: boolean;
  error: string | null;
}

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function verifyDeliveryTwoFactorDetails(
  input: TwoFactorDetailsInput,
  expected: TwoFactorExpectedDetails
): TwoFactorVerificationResult {
  const name = normalizeText(input.enteredName);
  const empId = normalizeText(input.enteredEmployeeId);
  const seal = normalizeText(input.enteredSealNumber);

  if (!name) {
    return { verified: false, error: "Enter the person's full name." };
  }
  if (name !== normalizeText(expected.fullName)) {
    return { verified: false, error: 'Full name does not match the delivery record.' };
  }
  if (!empId) {
    return { verified: false, error: "Enter the person's ID number." };
  }
  if (empId !== normalizeText(expected.employeeId)) {
    return { verified: false, error: 'ID number does not match the delivery record.' };
  }
  if (!seal) {
    return { verified: false, error: 'Enter the package seal code.' };
  }
  if (seal !== normalizeText(expected.sealNumber)) {
    return { verified: false, error: 'Package seal code does not match the delivery record.' };
  }
  if (!input.confirmed) {
    return {
      verified: false,
      error: 'Check the box to confirm you checked their ID and package details.',
    };
  }
  return { verified: true, error: null };
}

export interface GateEvaluationInput {
  personnelStatus: PersonnelStatus;
  faceVerified: boolean;
  twoFactorVerified: boolean;
}

export interface GateEvaluationResult {
  unlocked: boolean;
  gateLockState: GateLockState;
  reason: string;
}

export function evaluateGateRelease(input: GateEvaluationInput): GateEvaluationResult {
  if (input.personnelStatus !== 'Active') {
    return {
      unlocked: false,
      gateLockState: 'HANDOFF BLOCKED',
      reason: `This person's account is ${input.personnelStatus}. Delivery cannot be completed.`,
    };
  }
  if (!input.faceVerified) {
    return {
      unlocked: false,
      gateLockState: 'HANDOFF BLOCKED',
      reason: `Face check must pass with a match score of ${FACE_PASS_THRESHOLD}% or higher.`,
    };
  }
  if (!input.twoFactorVerified) {
    return {
      unlocked: false,
      gateLockState: 'HANDOFF BLOCKED',
      reason: 'Fill in and confirm the 2-step delivery details to finish.',
    };
  }
  return {
    unlocked: true,
    gateLockState: 'VERIFIED RELEASED',
    reason: 'Face check and 2-step delivery details confirmed.',
  };
}

export function canTransitionShipmentStatus(from: ShipmentStatus, to: ShipmentStatus): boolean {
  if (from === 'Verified & Completed') {
    return false;
  }
  if (from === to) return true;
  const allowed: Record<ShipmentStatus, ShipmentStatus[]> = {
    Scheduled: ['In Transit', 'At Gate - Pending Verification', 'Security Alert'],
    'In Transit': ['At Gate - Pending Verification', 'Security Alert'],
    'At Gate - Pending Verification': ['Verified & Completed', 'Security Alert'],
    'Verified & Completed': [],
    'Security Alert': ['At Gate - Pending Verification', 'In Transit'],
  };
  return allowed[from].includes(to);
}

export function interpolateCoordinates(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  progress: number
): { lat: number; lng: number } {
  const t = Math.max(0, Math.min(1, progress));
  const lat = Number((origin.lat + (dest.lat - origin.lat) * t).toFixed(5));
  const lng = Number((origin.lng + (dest.lng - origin.lng) * t).toFixed(5));
  return { lat, lng };
}

export function calculateDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Number((2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(1));
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export interface RawLuxandFaceItem {
  rectangle?: {
    top?: number;
    left?: number;
    bottom?: number;
    right?: number;
  };
  probability?: number;
  confidence?: number;
  age?: number;
  gender?: string | { value?: string; probability?: number };
}

export interface RawLuxandDetectPayload {
  status?: string;
  message?: string;
  faces?: RawLuxandFaceItem[];
}

export function summarizeLuxandFaces(
  payload: RawLuxandDetectPayload | RawLuxandFaceItem[] | undefined
) {
  if (
    payload &&
    !Array.isArray(payload) &&
    payload.status &&
    payload.status !== 'success' &&
    payload.message
  ) {
    return {
      faceCount: 0,
      confidence: 0,
      boundingBox: 'none',
      qualityPassed: false,
      summary: `Luxand.cloud detection error: ${payload.message}`,
    };
  }

  const list: RawLuxandFaceItem[] = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.faces)
      ? payload.faces
      : [];

  if (list.length === 0) {
    return {
      faceCount: 0,
      confidence: 0,
      boundingBox: 'none',
      qualityPassed: false,
      summary: 'No human face detected by Luxand.cloud in frame.',
    };
  }

  const primary = list[0];
  const rect = primary.rectangle;
  const hasValidRect =
    rect !== undefined &&
    typeof rect.left === 'number' &&
    typeof rect.top === 'number' &&
    typeof rect.right === 'number' &&
    typeof rect.bottom === 'number' &&
    rect.right > rect.left &&
    rect.bottom > rect.top;

  const rawProb = primary.probability ?? primary.confidence;
  const confidence =
    typeof rawProb === 'number'
      ? Math.round(rawProb <= 1 ? rawProb * 100 : rawProb)
      : hasValidRect
        ? 95
        : 0;

  const boundingBox = hasValidRect
    ? `[${Math.round(rect.left!)}, ${Math.round(rect.top!)}, ${Math.round(rect.right!)}, ${Math.round(rect.bottom!)}]`
    : 'none';

  const age = typeof primary.age === 'number' ? Math.round(primary.age) : undefined;
  const gender =
    typeof primary.gender === 'string'
      ? primary.gender
      : typeof primary.gender?.value === 'string'
        ? primary.gender.value
        : undefined;

  const singleFace = list.length === 1;
  const qualityPassed = singleFace && hasValidRect && confidence >= 70;

  let summary = `1 face detected via Luxand.cloud (${confidence}% confidence, box ${boundingBox}).`;
  if (!singleFace) {
    summary = `Multiple faces (${list.length}) detected in frame; exactly 1 person allowed.`;
  } else if (!hasValidRect) {
    summary = 'Luxand.cloud could not isolate a clear face bounding box.';
  } else if (confidence < 70) {
    summary = `Low Luxand.cloud face detection confidence (${confidence}%; requires >= 70%).`;
  }

  return {
    faceCount: list.length,
    confidence,
    boundingBox,
    age,
    gender,
    qualityPassed,
    summary,
  };
}

export interface RawLuxandSimilarityPayload {
  status?: string;
  message?: string;
  score?: number;
  confidence?: number;
  similarity?: number;
  similar?: boolean;
  is_same_person?: boolean;
}

export function normalizeLuxandSimilarity(payload: RawLuxandSimilarityPayload | undefined) {
  const rawScore = Number(
    payload?.score ?? payload?.similarity ?? payload?.confidence ?? 0
  );
  const scorePct = Math.max(
    0,
    Math.min(100, Math.round(rawScore <= 1 && rawScore > 0 ? rawScore * 100 : rawScore))
  );
  const explicitMatch =
    typeof payload?.similar === 'boolean'
      ? payload.similar
      : typeof payload?.is_same_person === 'boolean'
        ? payload.is_same_person
        : scorePct >= FACE_PASS_THRESHOLD;

  return {
    score: scorePct,
    matched: explicitMatch && scorePct >= FACE_PASS_THRESHOLD,
  };
}

export function isTrackingLinkAvailable(status: ShipmentStatus): boolean {
  return (
    status === 'In Transit' ||
    status === 'At Gate - Pending Verification' ||
    status === 'Verified & Completed' ||
    status === 'Security Alert'
  );
}

export function buildTrackingUrl(origin: string, manifestId: string, sealNumber: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    track: manifestId.trim().toUpperCase(),
    seal: sealNumber.trim().toUpperCase(),
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

export function parseTrackingParams(
  search: string
): { manifestId: string; sealNumber: string } | null {
  const params = new URLSearchParams(search);
  const manifestId = (params.get('track') || '').trim().toUpperCase();
  const sealNumber = (params.get('seal') || '').trim().toUpperCase();
  if (!manifestId || !sealNumber) {
    return null;
  }
  return { manifestId, sealNumber };
}

export function findShipmentForTracking<
  T extends { manifestId: string; sealNumber: string; status: ShipmentStatus },
>(shipments: T[], manifestId: string, sealNumber: string): T | null {
  const targetManifest = manifestId.trim().toUpperCase();
  const targetSeal = sealNumber.trim().toUpperCase();
  if (!targetManifest || !targetSeal) return null;

  return (
    shipments.find(
      (s) =>
        s.manifestId.trim().toUpperCase() === targetManifest &&
        s.sealNumber.trim().toUpperCase() === targetSeal
    ) || null
  );
}

export function buildGoogleMapsDirectionsUrl(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

