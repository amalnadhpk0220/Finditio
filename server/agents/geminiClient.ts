import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export class GeminiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
  }
}

export const PRIMARY_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getClient(): GoogleGenAI {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!key) {
    throw new GeminiError('GEMINI_API_KEY is not configured in the server environment.', 500);
  }
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

export function parseJsonObject(text: string | undefined): Record<string, unknown> {
  if (!text || !text.trim()) {
    throw new GeminiError('Gemini returned an empty response.');
  }
  const cleaned = text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new GeminiError('Gemini returned JSON that is not an object.');
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new GeminiError('Gemini did not return valid JSON.');
    }
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      throw new GeminiError('Gemini returned JSON that is not an object.');
    } catch (err) {
      throw new GeminiError(`Gemini returned malformed JSON: ${(err as Error).message}`);
    }
  }
}

export async function generateStructuredJson(params: {
  prompt: string;
  schema: Record<string, unknown>;
  systemInstruction?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<Record<string, unknown>> {
  const client = getClient();
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError = 'No attempt made';

  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
  if (params.imageBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || 'image/jpeg',
        data: params.imageBase64,
      },
    });
  }
  parts.push({ text: params.prompt });

  for (const model of models) {
    try {
      const isHydrogen = model === PRIMARY_MODEL;
      const response = await client.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.schema,
          ...(isHydrogen ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      });
      return parseJsonObject(response.text);
    } catch (err) {
      const key = (process.env.GEMINI_API_KEY ?? '').trim();
      let msg = err instanceof Error ? err.message : String(err);
      if (key) msg = msg.replaceAll(key, '***');
      lastError = msg.slice(0, 200);
    }
  }

  throw new GeminiError(`Gemini API request failed: ${lastError}`);
}
