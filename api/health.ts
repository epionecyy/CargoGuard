import { sendJson, type ServerlessRequest, type ServerlessResponse } from '../src/server/serverlessHttp.ts';

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  sendJson(res, 200, { status: 'ok', service: 'cargoguard-vault' });
}
