import { z } from 'zod';

/**
 * Strips script blocks, HTML tags, and ASCII control characters from untrusted user text
 * to prevent stored XSS and control-character injection.
 */
export function sanitizeText(raw: string): string {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function cleanString(minLen: number, maxLen: number, label: string) {
  return z
    .string()
    .transform((val) => sanitizeText(val))
    .refine((val) => val.length >= minLen, { message: `${label} is required.` })
    .transform((val) => val.slice(0, maxLen));
}

function optionalCleanString(maxLen: number) {
  return z
    .string()
    .transform((val) => sanitizeText(val).slice(0, maxLen))
    .optional();
}

export const loginSchema = z.object({
  email: z.string().trim().email('A valid email address is required.').max(160),
  password: z.string().min(1, 'Password is required.').max(200),
});

export const registerSchema = z.object({
  full_name: cleanString(1, 80, 'Full name'),
  email: z.string().trim().email('A valid email address is required.').max(160),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(200),
});

export const syncProfileSchema = z.object({
  full_name: optionalCleanString(80),
});

export const reportsQuerySchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
});

export const aiAttributesSchema = z
  .object({
    category: z.string().transform((v) => sanitizeText(v).slice(0, 60)),
    colors: z.array(z.string().transform((v) => sanitizeText(v).slice(0, 40))).max(8),
    features: z.array(z.string().transform((v) => sanitizeText(v).slice(0, 80))).max(12),
    brand: z.string().transform((v) => sanitizeText(v).slice(0, 60)).nullable(),
    material: z.string().transform((v) => sanitizeText(v).slice(0, 60)).nullable(),
    condition: z.string().transform((v) => sanitizeText(v).slice(0, 40)).nullable(),
    text_visible: z.array(z.string().transform((v) => sanitizeText(v).slice(0, 60))).max(8),
    summary: z.string().transform((v) => sanitizeText(v).slice(0, 300)),
    confidence: z.number().min(0).max(1).nullable(),
  })
  .nullable()
  .optional();

export const createReportSchema = z.object({
  type: z.enum(['lost', 'found'], { message: 'Report type must be "lost" or "found".' }),
  item_name: cleanString(1, 120, 'Item name'),
  category: optionalCleanString(60),
  description: cleanString(1, 1000, 'Public description'),
  image_path: z
    .string()
    .max(6_000_000, 'Image payload is too large.')
    .refine(
      (val) => {
        const trimmed = val.trim();
        if (!trimmed) return true;
        return (
          /^https?:\/\//i.test(trimmed) ||
          trimmed.startsWith('/uploads/') ||
          trimmed.startsWith('storage://item-images/') ||
          /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
        );
      },
      { message: 'Unsupported image path or format.' },
    )
    .optional()
    .default(''),
  location: cleanString(1, 160, 'Location'),
  event_time: z.string().max(64).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  ai_attributes: aiAttributesSchema,
  secret_details: optionalCleanString(1000),
});

export const analyzeImageSchema = z.object({
  imageBase64: z.string().trim().min(1, 'Please upload an image to analyse.').max(7_000_000),
  mimeType: z.string().trim().max(64).optional(),
});

export const scanMatchesSchema = z.object({
  report_id: z.string().trim().min(1).max(100).optional(),
});

export const submitClaimSchema = z.object({
  match_id: z.string().trim().min(1, 'Match ID is required.').max(100),
  answers: z
    .array(z.string().transform((v) => sanitizeText(v).slice(0, 500)))
    .min(1, 'Verification answers are required.')
    .max(10),
});

export const markReadSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
});

export const recoveryDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']).default('approve'),
  note: optionalCleanString(500),
});

export const whitelistEntrySchema = z.object({
  campus_id: cleanString(1, 60, 'Campus ID'),
  full_name: cleanString(1, 80, 'Full Name'),
});
