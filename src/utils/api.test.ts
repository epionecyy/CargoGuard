import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApiJsonResponse } from './api';

test('parseApiJsonResponse parses valid JSON payloads cleanly', async () => {
  const resp = new Response(JSON.stringify({ face: { qualityPassed: true } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const parsed = await parseApiJsonResponse<{ face?: { qualityPassed: boolean }; error?: string }>(resp);
  assert.equal(parsed.face?.qualityPassed, true);
});

test('parseApiJsonResponse reports helpful error when host returns plain-text 404', async () => {
  const resp = new Response('The page could not be found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain' },
  });
  await assert.rejects(
    () => parseApiJsonResponse(resp),
    /API route not found \(404: "The page could not be found"\)/
  );
});

test('parseApiJsonResponse reports helpful error on HTML fallback response', async () => {
  const resp = new Response('<!doctype html><html><body>Not Found</body></html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    () => parseApiJsonResponse(resp),
    /API endpoint returned non-JSON response \(HTTP 502/
  );
});
