import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  handleLuxandDetectFaceRequest,
  handleVerifyFaceRequest,
} from './src/server/faceService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'cargoguard-vault' });
  });

  app.post('/api/luxand-detect-face', async (req, res) => {
    const result = await handleLuxandDetectFaceRequest(req.body);
    res.status(result.status).json(result.payload);
  });

  app.post('/api/verify-face', async (req, res) => {
    const result = await handleVerifyFaceRequest(req.body);
    res.status(result.status).json(result.payload);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CargoGuard Vault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
