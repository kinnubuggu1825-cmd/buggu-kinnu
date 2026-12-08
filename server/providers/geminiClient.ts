import { GoogleGenAI } from '@google/genai';

export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return undefined;
  return key;
}

let cachedKey: string | undefined;
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

export function getAiClient(): GoogleGenAI {
  const key = getGeminiApiKey();
  if (!key) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
      401,
      'API_KEY_MISSING',
      true
    );
  }
  if (!cachedAi || cachedKey !== key) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

export function getTtsAiClient(): GoogleGenAI {
  getAiClient();
  return cachedTtsAi!;
}

export class GeminiServiceError extends Error {
  status: number;
  code: string;
  requiresPaidKey: boolean;

  constructor(message: string, status = 500, code = 'AI_PROVIDER_ERROR', requiresPaidKey = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.requiresPaidKey = requiresPaidKey;
  }
}

export function normalizeGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (raw.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return new GeminiServiceError(
      'Quota exceeded or this model requires a billing-enabled Gemini API key. Select a paid-tier key in Settings > Secrets and try again.',
      429,
      'RESOURCE_EXHAUSTED',
      true
    );
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || status === 403 || status === 401) {
    return new GeminiServiceError(
      'API key rejected or lacking permissions for this model. Verify your Gemini API key in Settings > Secrets.',
      403,
      'PERMISSION_DENIED',
      true
    );
  }
  if (raw.includes('NOT_FOUND') || status === 404) {
    return new GeminiServiceError(
      `Requested AI model or resource was not found: ${raw}`,
      404,
      'NOT_FOUND',
      false
    );
  }
  return new GeminiServiceError(raw || 'Upstream AI generation failed.', status >= 400 ? status : 500, 'UPSTREAM_ERROR', false);
}
