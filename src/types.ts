export type UserRole = 'admin' | 'driver' | 'officer';

export type NavTab =
  | 'overview'
  | 'gate-scanner'
  | 'fleet-tracker'
  | 'manifests'
  | 'personnel'
  | 'fraud-alerts';

export type PersonnelRole = 'Driver' | 'Receiver';
export type PersonnelStatus = 'Active' | 'Suspended' | 'Revoked';
export type WebAuthnType = 'none' | 'platform-passkey' | 'software-token';

export type ShipmentStatus =
  | 'Scheduled'
  | 'In Transit'
  | 'At Gate - Pending Verification'
  | 'Verified & Completed'
  | 'Security Alert';

export type GateLockState = 'LOCKED' | 'HANDOFF BLOCKED' | 'VERIFIED RELEASED';

export type CheckpointEventType =
  | 'Manifest Created'
  | 'Departed Origin'
  | 'GPS Telemetry Ping'
  | 'Arrived at Gate'
  | 'Biometric Verification Passed'
  | 'Biometric Verification Failed'
  | 'Supervisor Override'
  | 'Custody Transferred';

export type FailureStage =
  | 'Status Lockout'
  | 'Facial Biometric Mismatch'
  | 'Passkey Verification Failed'
  | 'Manual Security Hold';

export interface AuthorizedPersonnel {
  id: string;
  ownerId: string;
  fullName: string;
  employeeId: string;
  companyName: string;
  role: PersonnelRole;
  status: PersonnelStatus;
  portraitDataUrl: string;
  webauthnCredentialId: string;
  webauthnType: WebAuthnType;
  createdAt: string;
  updatedAt: string;
}

export interface Shipment {
  id: string;
  ownerId: string;
  manifestId: string;
  cargoDescription: string;
  sealNumber: string;
  originFactory: string;
  destinationWarehouse: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  currentLat: number;
  currentLng: number;
  driverId: string;
  receiverId: string;
  status: ShipmentStatus;
  gateLockState: GateLockState;
  createdAt: string;
  updatedAt: string;
}

export interface Checkpoint {
  id: string;
  ownerId: string;
  shipmentId: string;
  eventType: CheckpointEventType;
  locationLabel: string;
  lat: number;
  lng: number;
  actorName: string;
  notes: string;
  createdAt: string;
}

export interface FraudAlert {
  id: string;
  ownerId: string;
  shipmentId: string;
  manifestId: string;
  expectedPersonName: string;
  failureStage: FailureStage;
  severity: 'HIGH' | 'CRITICAL';
  confidenceScore: number;
  discrepancyNotes: string;
  snapshotDataUrl: string;
  lat: number;
  lng: number;
  officerId: string;
  resolved: boolean;
  resolutionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LuxandFaceSummary {
  faceCount: number;
  confidence: number;
  boundingBox: string;
  age?: number;
  gender?: string;
  qualityPassed: boolean;
  summary: string;
}

export interface FaceVerificationResult {
  match: boolean;
  confidenceScore: number;
  livenessChecks: string;
  discrepancyNotes: string;
  passed: boolean;
  provider?: 'luxand' | 'luxand+gemini' | 'gemini';
  referenceVision?: LuxandFaceSummary;
  liveVision?: LuxandFaceSummary;
  luxandSimilarityScore?: number;
}
