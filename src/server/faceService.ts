import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import {
  normalizeLuxandSimilarity,
  summarizeLuxandFaces,
  type RawLuxandDetectPayload,
  type RawLuxandFaceItem,
  type RawLuxandSimilarityPayload,
} from '../utils/verification.ts';

export interface ServiceResult {
  status: number;
  payload: Record<string, unknown>;
}

const PLACEHOLDER_SECRETS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_LUXAND_API_KEY',
  'YOUR_API_KEY',
]);

let cachedDotenv: Record<string, string> | null = null;

function readLocalDotenv(): Record<string, string> {
  if (cachedDotenv !== null) return cachedDotenv;
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      cachedDotenv = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      return cachedDotenv;
    }
  } catch {
    // Ignore filesystem read errors in read-only serverless runtimes
  }
  cachedDotenv = {};
  return cachedDotenv;
}

export function resolveServerSecret(keyName: string): string {
  const fromEnv = (process.env[keyName] || '').trim();
  if (fromEnv && !PLACEHOLDER_SECRETS.has(fromEnv)) {
    return fromEnv;
  }
  const fromFile = (readLocalDotenv()[keyName] || '').trim();
  if (fromFile && !PLACEHOLDER_SECRETS.has(fromFile)) {
    return fromFile;
  }
  return '';
}

export function parseDataUrl(dataUrl: unknown): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const data = match[2];
  if (data.length < 32 || data.length > 6_000_000) return null;
  return { mimeType, data };
}

function dataUrlToBlob(parsed: { mimeType: string; data: string }): Blob {
  const bytes = Buffer.from(parsed.data, 'base64');
  return new Blob([bytes], { type: parsed.mimeType });
}

function fileExtForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export async function detectFaceWithLuxand(
  image: { mimeType: string; data: string },
  luxandToken: string
) {
  const form = new FormData();
  form.append('photo', dataUrlToBlob(image), `face.${fileExtForMime(image.mimeType)}`);

  const resp = await fetch('https://api.luxand.cloud/photo/detect', {
    method: 'POST',
    headers: {
      token: luxandToken,
    },
    body: form,
  });

  const rawText = await resp.text();
  let payload: RawLuxandDetectPayload | RawLuxandFaceItem[];
  try {
    payload = JSON.parse(rawText) as RawLuxandDetectPayload | RawLuxandFaceItem[];
  } catch {
    throw new Error(`Luxand.cloud returned non-JSON response (HTTP ${resp.status}).`);
  }

  if (!resp.ok) {
    const errMsg =
      !Array.isArray(payload) && payload.message
        ? payload.message
        : `Luxand.cloud /photo/detect returned HTTP ${resp.status}.`;
    throw new Error(errMsg);
  }

  return summarizeLuxandFaces(payload);
}

export async function compareFacesWithLuxand(
  refImage: { mimeType: string; data: string },
  liveImage: { mimeType: string; data: string },
  luxandToken: string
) {
  const form = new FormData();
  form.append('photo1', dataUrlToBlob(refImage), `ref.${fileExtForMime(refImage.mimeType)}`);
  form.append('photo2', dataUrlToBlob(liveImage), `live.${fileExtForMime(liveImage.mimeType)}`);

  const resp = await fetch('https://api.luxand.cloud/photo/similarity', {
    method: 'POST',
    headers: {
      token: luxandToken,
    },
    body: form,
  });

  const rawText = await resp.text();
  let payload: RawLuxandSimilarityPayload;
  try {
    payload = JSON.parse(rawText) as RawLuxandSimilarityPayload;
  } catch {
    throw new Error(`Luxand.cloud similarity returned non-JSON response (HTTP ${resp.status}).`);
  }

  if (!resp.ok || (payload.status && payload.status !== 'success' && payload.message)) {
    throw new Error(
      payload.message || `Luxand.cloud /photo/similarity returned HTTP ${resp.status}.`
    );
  }

  return normalizeLuxandSimilarity(payload);
}

export async function handleLuxandDetectFaceRequest(body: unknown): Promise<ServiceResult> {
  try {
    const record = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const parsed = parseDataUrl(record.image);
    if (!parsed) {
      return {
        status: 400,
        payload: { error: 'A valid JPEG, PNG, or WebP image data URL is required.' },
      };
    }

    const luxandKey = resolveServerSecret('LUXAND_API_KEY');
    if (!luxandKey) {
      return {
        status: 503,
        payload: {
          error:
            'LUXAND_API_KEY is not configured. Add your Luxand.cloud API token in Settings > Secrets (for shared/published apps) or in your local .env file.',
        },
      };
    }

    const summary = await detectFaceWithLuxand(parsed, luxandKey);
    return { status: 200, payload: { face: summary } };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Luxand.cloud face detection failed.';
    console.error('Luxand detect-face error:', error);
    return { status: 502, payload: { error: message } };
  }
}

export async function handleVerifyFaceRequest(body: unknown): Promise<ServiceResult> {
  try {
    const record = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const { referenceImage, liveImage, expectedName, expectedRole, useLuxand } = record;
    const refParsed = parseDataUrl(referenceImage);
    const liveParsed = parseDataUrl(liveImage);

    if (!refParsed || !liveParsed) {
      return {
        status: 400,
        payload: {
          error:
            'Both a valid enrolled reference portrait and a live gate camera image (JPEG/PNG/WebP data URL) are required.',
        },
      };
    }

    const shouldRunLuxand = Boolean(useLuxand) || expectedRole === 'Receiver';
    let referenceVision = undefined;
    let liveVision = undefined;
    let luxandSimilarity: { score: number; matched: boolean } | undefined = undefined;

    if (shouldRunLuxand) {
      const luxandKey = resolveServerSecret('LUXAND_API_KEY');
      if (!luxandKey) {
        return {
          status: 503,
          payload: {
            error:
              'Luxand.cloud API token is missing. If you are testing a shared/deployed link, add LUXAND_API_KEY in Settings > Secrets; locally, add it to .env and restart.',
          },
        };
      }

      const [refScan, liveScan] = await Promise.all([
        detectFaceWithLuxand(refParsed, luxandKey),
        detectFaceWithLuxand(liveParsed, luxandKey),
      ]);
      referenceVision = refScan;
      liveVision = liveScan;

      if (!refScan.qualityPassed || !liveScan.qualityPassed) {
        const issues: string[] = [];
        if (!refScan.qualityPassed) {
          issues.push(
            `Saved profile photo: ${refScan.summary} (Upload or capture a real face photo under People & Drivers if this profile still uses a sample icon.)`
          );
        }
        if (!liveScan.qualityPassed) {
          issues.push(`Live camera photo: ${liveScan.summary}`);
        }
        return {
          status: 200,
          payload: {
            match: false,
            confidenceScore: 0,
            livenessChecks: `Live photo scan: ${liveScan.summary} | Saved photo scan: ${refScan.summary}`,
            discrepancyNotes: issues.join(' '),
            passed: false,
            provider: 'luxand',
            referenceVision,
            liveVision,
            luxandSimilarityScore: 0,
          },
        };
      }

      luxandSimilarity = await compareFacesWithLuxand(refParsed, liveParsed, luxandKey);
    }

    const apiKey = resolveServerSecret('GEMINI_API_KEY');
    const hasGeminiKey = Boolean(apiKey);

    if (shouldRunLuxand && luxandSimilarity && !hasGeminiKey) {
      return {
        status: 200,
        payload: {
          match: luxandSimilarity.matched,
          confidenceScore: luxandSimilarity.score,
          livenessChecks: `Luxand.cloud detected single live face (${liveVision?.confidence ?? 0}% detection, box ${liveVision?.boundingBox ?? 'none'}).`,
          discrepancyNotes: luxandSimilarity.matched
            ? 'None'
            : `Luxand.cloud face similarity scored ${luxandSimilarity.score}% (requires >= 85%).`,
          passed: luxandSimilarity.matched,
          provider: 'luxand',
          referenceVision,
          liveVision,
          luxandSimilarityScore: luxandSimilarity.score,
        },
      };
    }

    if (!hasGeminiKey || !apiKey) {
      return {
        status: 503,
        payload: {
          error:
            'GEMINI_API_KEY is not configured in Settings > Secrets. Configure a valid key to run multimodal facial verification.',
        },
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const subjectLabel =
      typeof expectedName === 'string' && expectedName.trim().length > 0
        ? `${expectedName.trim()} (${typeof expectedRole === 'string' ? expectedRole : 'Personnel'})`
        : 'authorized personnel';

    const luxandContext =
      referenceVision && liveVision && luxandSimilarity
        ? [
            `Luxand.cloud face detection & similarity telemetry:`,
            `- Reference portrait: ${referenceVision.confidence}% detection confidence, bounding box ${referenceVision.boundingBox}.`,
            `- Live gate photo: ${liveVision.confidence}% detection confidence, bounding box ${liveVision.boundingBox}.`,
            `- Luxand.cloud similarity score: ${luxandSimilarity.score}% (matched=${luxandSimilarity.matched}).`,
          ].join('\n')
        : '';

    const prompt = [
      `You are an industrial loading-dock biometric security verifier comparing two images for ${subjectLabel}.`,
      'Image 1 is the enrolled reference portrait on file.',
      'Image 2 is the live gate camera capture of the person attempting to claim or drop off cargo.',
      luxandContext,
      'Evaluate:',
      '1. Whether Image 2 depicts the exact same human individual as Image 1 based on facial structure, eye spacing, nose bridge, jawline, and distinguishing features.',
      '2. Liveness and anti-spoofing indicators (check for phone/tablet screen borders, moire patterns, glare, printed photo edges, static framing artifacts, or lighting mismatches).',
      '3. Provide an integer confidenceScore from 0 to 100 reflecting certainty that the live person is the enrolled individual and physically present.',
      '4. Be strict: if the faces appear to be different people, occluded, too blurry to verify, or show signs of a spoofing attack, set match=false and confidenceScore below 60.',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: refParsed },
          { inlineData: liveParsed },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            match: {
              type: Type.BOOLEAN,
              description: 'True only if both images depict the same live individual without spoofing indicators.',
            },
            confidenceScore: {
              type: Type.NUMBER,
              description: 'Confidence percentage from 0 to 100.',
            },
            livenessChecks: {
              type: Type.STRING,
              description: 'Concise assessment of physical presence, lighting, and spoofing indicators.',
            },
            discrepancyNotes: {
              type: Type.STRING,
              description: 'Specific facial differences, occlusions, or security warnings observed; empty or "None" if clean match.',
            },
          },
          required: ['match', 'confidenceScore', 'livenessChecks', 'discrepancyNotes'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return { status: 502, payload: { error: 'Verification model returned an empty response.' } };
    }

    const parsed = JSON.parse(rawText) as {
      match: boolean;
      confidenceScore: number;
      livenessChecks: string;
      discrepancyNotes: string;
    };

    const geminiScore = Math.max(0, Math.min(100, Math.round(Number(parsed.confidenceScore) || 0)));
    const normalizedScore =
      shouldRunLuxand && luxandSimilarity
        ? Math.min(luxandSimilarity.score, geminiScore)
        : geminiScore;
    const match =
      shouldRunLuxand && luxandSimilarity
        ? luxandSimilarity.matched && Boolean(parsed.match)
        : Boolean(parsed.match);
    const passed = match && normalizedScore >= 85;

    return {
      status: 200,
      payload: {
        match,
        confidenceScore: normalizedScore,
        livenessChecks: String(parsed.livenessChecks || 'Liveness evaluation completed.'),
        discrepancyNotes: String(parsed.discrepancyNotes || 'None'),
        passed,
        provider: shouldRunLuxand ? 'luxand+gemini' : 'gemini',
        referenceVision,
        liveVision,
        luxandSimilarityScore: luxandSimilarity?.score,
      },
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unexpected server error during facial verification.';
    console.error('Face verification error:', error);
    return { status: 500, payload: { error: message } };
  }
}
