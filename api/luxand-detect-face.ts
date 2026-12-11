import 'dotenv/config';
import { handleLuxandDetectFaceRequest } from '../src/server/faceService.ts';
import {
  readJsonBody,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../src/server/serverlessHttp.ts';

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await handleLuxandDetectFaceRequest(body);
    sendJson(res, result.status, result.payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON request body.';
    sendJson(res, 400, { error: message });
  }
}
