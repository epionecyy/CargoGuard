import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsDirectionsUrl,
  buildTrackingUrl,
  calculateDistanceKm,
  canTransitionShipmentStatus,
  evaluateFaceVerification,
  evaluateGateRelease,
  findShipmentForTracking,
  interpolateCoordinates,
  isTrackingLinkAvailable,
  normalizeLuxandSimilarity,
  parseTrackingParams,
  summarizeLuxandFaces,
  validateManifestInput,
  validatePersonnelInput,
  verifyDeliveryTwoFactorDetails,
} from './verification';

test('evaluateFaceVerification requires match=true and confidence >= 85', () => {
  assert.equal(evaluateFaceVerification({ match: true, confidenceScore: 85 }), true);
  assert.equal(evaluateFaceVerification({ match: true, confidenceScore: 94 }), true);
  assert.equal(evaluateFaceVerification({ match: true, confidenceScore: 84 }), false);
  assert.equal(evaluateFaceVerification({ match: false, confidenceScore: 98 }), false);
});

test('verifyDeliveryTwoFactorDetails checks name, ID, seal code, and confirmation checkbox', () => {
  const expected = {
    fullName: 'Claudette Cansanay',
    employeeId: 'RCV-202',
    sealNumber: 'SL-99120',
  };

  assert.equal(
    verifyDeliveryTwoFactorDetails(
      {
        enteredName: '  claudette   cansanay ',
        enteredEmployeeId: 'rcv-202',
        enteredSealNumber: 'sl-99120',
        confirmed: true,
      },
      expected
    ).verified,
    true
  );

  assert.equal(
    verifyDeliveryTwoFactorDetails(
      {
        enteredName: 'Wrong Person',
        enteredEmployeeId: 'RCV-202',
        enteredSealNumber: 'SL-99120',
        confirmed: true,
      },
      expected
    ).verified,
    false
  );

  assert.equal(
    verifyDeliveryTwoFactorDetails(
      {
        enteredName: 'Claudette Cansanay',
        enteredEmployeeId: 'RCV-999',
        enteredSealNumber: 'SL-99120',
        confirmed: true,
      },
      expected
    ).verified,
    false
  );

  assert.equal(
    verifyDeliveryTwoFactorDetails(
      {
        enteredName: 'Claudette Cansanay',
        enteredEmployeeId: 'RCV-202',
        enteredSealNumber: 'SL-00000',
        confirmed: true,
      },
      expected
    ).verified,
    false
  );

  assert.equal(
    verifyDeliveryTwoFactorDetails(
      {
        enteredName: 'Claudette Cansanay',
        enteredEmployeeId: 'RCV-202',
        enteredSealNumber: 'SL-99120',
        confirmed: false,
      },
      expected
    ).verified,
    false
  );
});

test('evaluateGateRelease enforces Active status, Step 2 face check, and Step 3 2FA details', () => {
  assert.equal(
    evaluateGateRelease({
      personnelStatus: 'Suspended',
      faceVerified: true,
      twoFactorVerified: true,
    }).unlocked,
    false
  );

  assert.equal(
    evaluateGateRelease({
      personnelStatus: 'Active',
      faceVerified: false,
      twoFactorVerified: true,
    }).unlocked,
    false
  );

  assert.equal(
    evaluateGateRelease({
      personnelStatus: 'Active',
      faceVerified: true,
      twoFactorVerified: false,
    }).unlocked,
    false
  );

  const passed = evaluateGateRelease({
    personnelStatus: 'Active',
    faceVerified: true,
    twoFactorVerified: true,
  });
  assert.equal(passed.unlocked, true);
  assert.equal(passed.gateLockState, 'VERIFIED RELEASED');
});

test('canTransitionShipmentStatus locks Verified & Completed terminal state', () => {
  assert.equal(canTransitionShipmentStatus('Scheduled', 'In Transit'), true);
  assert.equal(canTransitionShipmentStatus('At Gate - Pending Verification', 'Verified & Completed'), true);
  assert.equal(canTransitionShipmentStatus('Verified & Completed', 'In Transit'), false);
  assert.equal(canTransitionShipmentStatus('Verified & Completed', 'Security Alert'), false);
});

test('GPS coordinate interpolation and distance calculations are accurate', () => {
  const origin = { lat: 37.3382, lng: -121.8863 };
  const dest = { lat: 37.7749, lng: -122.4194 };
  assert.deepEqual(interpolateCoordinates(origin, dest, 0), origin);
  assert.deepEqual(interpolateCoordinates(origin, dest, 1), dest);
  const mid = interpolateCoordinates(origin, dest, 0.5);
  assert.ok(mid.lat > origin.lat && mid.lat < dest.lat);
  const km = calculateDistanceKm(origin, dest);
  assert.ok(km > 60 && km < 80);
});

test('validatePersonnelInput and validateManifestInput enforce updated blueprint constraints', () => {
  assert.equal(
    validatePersonnelInput({
      fullName: 'Juan Dela Cruz',
      employeeId: 'DRV-101',
      companyName: 'Apex Freight',
      role: 'Driver',
      status: 'Active',
      portraitDataUrl: 'data:image/jpeg;base64,AAAA',
    }),
    null
  );

  assert.notEqual(
    validatePersonnelInput({
      fullName: 'A',
      employeeId: 'DRV-101',
      companyName: 'Apex Freight',
      role: 'Driver',
      status: 'Active',
      portraitDataUrl: '',
    }),
    null
  );

  assert.equal(
    validateManifestInput({
      manifestId: 'CGV-2026-01',
      cargoDescription: 'Wafer Fab Lithography Modules',
      sealNumber: 'SEAL-9910',
      originFactory: 'Fremont Fab 1',
      destinationWarehouse: 'Oakland Port Vault',
      originLat: 37.5485,
      originLng: -121.9886,
      destLat: 37.7955,
      destLng: -122.2792,
      driverId: 'pers_123',
      receiverId: 'pers_456',
    }),
    null
  );
});

test('summarizeLuxandFaces validates single face detection bounding box and quality', () => {
  assert.equal(summarizeLuxandFaces({ status: 'success', faces: [] }).qualityPassed, false);
  assert.equal(summarizeLuxandFaces([]).qualityPassed, false);

  const single = summarizeLuxandFaces({
    status: 'success',
    faces: [
      {
        rectangle: { left: 40, top: 30, right: 200, bottom: 210 },
        probability: 0.96,
        age: 29,
        gender: 'female',
      },
    ],
  });
  assert.equal(single.qualityPassed, true);
  assert.equal(single.confidence, 96);
  assert.equal(single.age, 29);
  assert.equal(single.gender, 'female');

  assert.equal(
    summarizeLuxandFaces([
      { rectangle: { left: 10, top: 10, right: 90, bottom: 90 } },
      { rectangle: { left: 100, top: 10, right: 180, bottom: 90 } },
    ]).qualityPassed,
    false
  );
});

test('normalizeLuxandSimilarity normalizes 0-1 floats and percentages against 85% gate threshold', () => {
  assert.deepEqual(normalizeLuxandSimilarity({ score: 0.92, similar: true }), {
    score: 92,
    matched: true,
  });
  assert.deepEqual(normalizeLuxandSimilarity({ similarity: 88 }), {
    score: 88,
    matched: true,
  });
  assert.deepEqual(normalizeLuxandSimilarity({ score: 0.72, similar: false }), {
    score: 72,
    matched: false,
  });
});

test('J&T-style tracking links activate once In Transit and match Delivery ID + Seal Code', () => {
  assert.equal(isTrackingLinkAvailable('Scheduled'), false);
  assert.equal(isTrackingLinkAvailable('In Transit'), true);
  assert.equal(isTrackingLinkAvailable('At Gate - Pending Verification'), true);
  assert.equal(isTrackingLinkAvailable('Verified & Completed'), true);
  assert.equal(isTrackingLinkAvailable('Security Alert'), true);

  const url = buildTrackingUrl('https://example.com/', 'cgv-8841-a', 'sl-99120');
  assert.equal(url, 'https://example.com/?track=CGV-8841-A&seal=SL-99120');

  assert.deepEqual(parseTrackingParams('?track=cgv-8841-a&seal=sl-99120'), {
    manifestId: 'CGV-8841-A',
    sealNumber: 'SL-99120',
  });
  assert.equal(parseTrackingParams('?track=CGV-8841-A'), null);

  const list = [
    { manifestId: 'CGV-8841-A', sealNumber: 'SL-99120', status: 'In Transit' as const },
  ];
  assert.ok(findShipmentForTracking(list, 'cgv-8841-a', 'sl-99120'));
  assert.equal(findShipmentForTracking(list, 'CGV-8841-A', 'SL-WRONG'), null);

  const navUrl = buildGoogleMapsDirectionsUrl(
    { lat: 37.5485, lng: -121.9886 },
    { lat: 37.7955, lng: -122.2792 }
  );
  assert.ok(navUrl.startsWith('https://www.google.com/maps/dir/?'));
  assert.ok(navUrl.includes('travelmode=driving'));
});
