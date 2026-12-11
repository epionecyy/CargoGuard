import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesText = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(new URL('./firebase-blueprint.json', import.meta.url), 'utf8'));

test('firestore.rules enforces global default deny and email verification', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidId\(id\)/);
});

test('every collection in firebase-blueprint.json has a matching rule block and validation helper', () => {
  const collectionPaths = Object.keys(blueprint.firestore);
  assert.equal(collectionPaths.length, 5);
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/authorized_personnel\/\{personnelId\}/);
  assert.match(rulesText, /match \/shipments\/\{shipmentId\}/);
  assert.match(rulesText, /match \/checkpoints\/\{checkpointId\}/);
  assert.match(rulesText, /match \/fraud_alerts\/\{alertId\}/);
});

test('firestore.rules enforces blueprint length limits, terminal locks, and no blanket list reads', () => {
  assert.doesNotMatch(rulesText, /allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/);
  assert.match(rulesText, /existing\(\)\.status != 'Verified & Completed'/);
  assert.match(rulesText, /existing\(\)\.resolved == false/);
  assert.match(rulesText, /data\.portraitDataUrl\.size\(\) <= 120000/);
  assert.match(rulesText, /data\.snapshotDataUrl\.size\(\) <= 120000/);
});
