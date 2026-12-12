import { Type, type GoogleGenAI, type GenerateContentResponse } from '@google/genai';
import type { ImageAspectRatio, ImageMarkPin, TokenUsageSummary } from '../types/orbit.ts';
import {
  ASPECT_RATIO_DIMENSIONS,
  formatPinsForServerInstruction,
} from '../utils/canvasDesign.ts';
import { computeTurnTokenUsage } from '../utils/tokenSystem.ts';

const IMAGE_DESIGN_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
] as const;

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`)),
        timeoutMs
      )
    ),
  ]);
}

function formatImageErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return parsed.error.code
        ? `${parsed.error.message} (HTTP ${parsed.error.code})`
        : parsed.error.message;
    }
  } catch {
    // Plain text
  }
  return raw.length > 180 ? `${raw.slice(0, 177)}...` : raw;
}

function isTransientImageError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|503|500|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timed out|empty/i.test(msg);
}

export interface ImageDesignResult {
  ok: true;
  svgContent: string;
  mimeType: 'image/svg+xml';
  title: string;
  caption: string;
  usedModel: string;
  tokenUsage: TokenUsageSummary;
}

function parseDataUrlParts(
  dataUrl: string | undefined
): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const data = match[2].replace(/\s+/g, '');
  if (!data) return null;
  return { mimeType, data };
}

export function sanitizeAndNormalizeSvg(
  rawMarkup: string,
  width: number,
  height: number
): string | null {
  if (!rawMarkup || typeof rawMarkup !== 'string') return null;

  let text = rawMarkup
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const svgMatch = text.match(/<svg[\s\S]*<\/svg>/i);
  if (!svgMatch) return null;
  text = svgMatch[0];

  // Sanitize executable elements & attributes
  text = text
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:');

  text = text.replace(/<svg([^>]*)>/i, (_full, attrs: string) => {
    let cleanAttrs = attrs
      .replace(/\swidth\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\sheight\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    if (!/\bxmlns\s*=/i.test(cleanAttrs)) {
      cleanAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/\bviewBox\s*=/i.test(cleanAttrs)) {
      cleanAttrs += ` viewBox="0 0 ${width} ${height}"`;
    }
    return `<svg${cleanAttrs} width="${width}" height="${height}">`;
  });

  return text;
}

function readUsage(
  response: GenerateContentResponse | null | undefined,
  promptChars: number,
  outputChars: number,
  model: string
): TokenUsageSummary {
  const raw = (
    response as unknown as {
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    } | null | undefined
  )?.usageMetadata;

  return computeTurnTokenUsage({
    prompt: 'x'.repeat(Math.max(40, promptChars)),
    responseText: 'x'.repeat(Math.max(80, outputChars)),
    modelId: model,
    usageMetadata: raw ?? null,
  });
}

async function runStructuredSvgPrompt(
  ai: GoogleGenAI,
  params: {
    systemInstruction: string;
    parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    >;
    width: number;
    height: number;
    fallbackTitle: string;
  }
): Promise<ImageDesignResult> {
  let lastErr: unknown = null;
  const promptTextLength = params.parts.reduce(
    (sum, p) => sum + ('text' in p ? p.text.length : 1200),
    0
  );

  const attempts: Array<{ model: string; useSchema: boolean }> = [
    { model: IMAGE_DESIGN_MODELS[0], useSchema: true },
    { model: IMAGE_DESIGN_MODELS[1], useSchema: true },
    { model: IMAGE_DESIGN_MODELS[2], useSchema: true },
    // Final fast plain-SVG attempt without strict JSON schema if models hit transient issues
    { model: IMAGE_DESIGN_MODELS[0], useSchema: false },
  ];

  for (let idx = 0; idx < attempts.length; idx++) {
    const attempt = attempts[idx];
    try {
      const response = await runWithTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents: { parts: params.parts },
          config: attempt.useSchema
            ? {
                systemInstruction: params.systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: 'Concise 2-5 word title for this visual design.',
                    },
                    caption: {
                      type: Type.STRING,
                      description: 'Brief 1-2 sentence summary describing the visual composition and changes made.',
                    },
                    svgMarkup: {
                      type: Type.STRING,
                      description: `Complete standalone SVG XML starting with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${params.width} ${params.height}"> and ending with </svg>.`,
                    },
                  },
                  required: ['title', 'caption', 'svgMarkup'],
                },
              }
            : {
                systemInstruction: `${params.systemInstruction}\nOutput ONLY a complete standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${params.width} ${params.height}">...</svg> element.`,
              },
        }),
        32_000,
        `Design View (${attempt.model})`
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`Model ${attempt.model} returned an empty design response.`);
      }

      let parsed: { title?: string; caption?: string; svgMarkup?: string } = {};
      if (attempt.useSchema) {
        try {
          parsed = JSON.parse(rawText) as { title?: string; caption?: string; svgMarkup?: string };
        } catch {
          parsed = { svgMarkup: rawText };
        }
      } else {
        parsed = { svgMarkup: rawText };
      }

      const cleanSvg = sanitizeAndNormalizeSvg(
        parsed.svgMarkup || rawText,
        params.width,
        params.height
      );
      if (!cleanSvg) {
        throw new Error(`Model ${attempt.model} did not return valid SVG artwork.`);
      }

      const tokenUsage = readUsage(response, promptTextLength, rawText.length, attempt.model);

      return {
        ok: true,
        svgContent: cleanSvg,
        mimeType: 'image/svg+xml',
        title: (parsed.title || params.fallbackTitle).trim().slice(0, 60) || params.fallbackTitle,
        caption:
          (parsed.caption || '').trim() ||
          `Generated ${params.width}×${params.height} Design View artwork.`,
        usedModel: attempt.model,
        tokenUsage,
      };
    } catch (err) {
      lastErr = err;
      if (idx < attempts.length - 1 && isTransientImageError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
    }
  }

  throw new Error(formatImageErrorMessage(lastErr));
}

export async function generateDesignVector(
  ai: GoogleGenAI,
  params: {
    prompt: string;
    aspectRatio?: ImageAspectRatio;
    stylePreset?: string;
    referenceImageDataUrl?: string;
  }
): Promise<ImageDesignResult> {
  const aspectRatio: ImageAspectRatio = params.aspectRatio ?? '1:1';
  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['1:1'];

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  const refImage = parseDataUrlParts(params.referenceImageDataUrl);
  if (refImage) {
    parts.push({ inlineData: refImage });
  }

  const styledPrompt = params.stylePreset
    ? `Visual style preset: ${params.stylePreset}\nUser request: ${params.prompt}`
    : params.prompt;

  parts.push({
    text: [
      `Create an agency-grade, visually stunning standalone SVG illustration/design for Canvas Design View.`,
      `Target canvas dimensions: viewBox="0 0 ${dims.width} ${dims.height}" (aspect ratio ${aspectRatio}).`,
      refImage ? 'Incorporate inspiration, subject styling, and visual cues from the attached reference image.' : '',
      `Design brief:\n${styledPrompt}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });

  const systemInstruction = [
    'You are Orbit Design View, a senior graphic designer and vector illustration director.',
    `Generate rich, gallery-quality SVG artwork sized exactly to viewBox="0 0 ${dims.width} ${dims.height}".`,
    'Craft layered depth: use <defs> with <linearGradient>, <radialGradient>, subtle <filter> blurs/glows, crisp layered vector shapes, balanced whitespace, editorial typography with high contrast, and decorative motifs matching the user brief.',
    'Keep any embedded text inside safe margins (at least 6% inset from edges) so nothing clips.',
    'Do NOT include <script>, <foreignObject>, external image hrefs, or event handler attributes.',
    'Return clean JSON matching the schema with title, caption, and complete <svg>...</svg> markup.',
  ].join('\n');

  return runStructuredSvgPrompt(ai, {
    systemInstruction,
    parts,
    width: dims.width,
    height: dims.height,
    fallbackTitle: 'Orbit Design',
  });
}

export async function editDesignWithContext(
  ai: GoogleGenAI,
  params: {
    prompt: string;
    aspectRatio?: ImageAspectRatio;
    primaryImageDataUrl?: string;
    currentSvgContent?: string;
    secondaryImageDataUrl?: string;
    maskDataUrl?: string;
    marks?: ImageMarkPin[];
    title?: string;
  }
): Promise<ImageDesignResult> {
  const aspectRatio: ImageAspectRatio = params.aspectRatio ?? '1:1';
  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['1:1'];

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  const primaryInline = parseDataUrlParts(params.primaryImageDataUrl);
  if (primaryInline) {
    parts.push({ inlineData: primaryInline });
  }

  const secondaryInline = parseDataUrlParts(params.secondaryImageDataUrl);
  if (secondaryInline) {
    parts.push({ inlineData: secondaryInline });
  }

  const maskInline = parseDataUrlParts(params.maskDataUrl);
  if (maskInline) {
    parts.push({ inlineData: maskInline });
  }

  const pinInstructions = formatPinsForServerInstruction(params.marks ?? []);

  parts.push({
    text: [
      `Revise the current Design View artwork accurately following the user's spatial edit instruction.`,
      `Target canvas dimensions: viewBox="0 0 ${dims.width} ${dims.height}" (${aspectRatio}).`,
      primaryInline ? 'Image 1 attached is the current Primary Canvas artwork.' : '',
      secondaryInline ? 'An additional Reference Image is attached for visual transfer / compositing (#2 slot).' : '',
      maskInline ? 'A Mask overlay image is attached: white painted strokes mark the exact target edit zone while untouched areas should preserve existing style and composition.' : '',
      pinInstructions ? `User Spatial Mark Pins:\n${pinInstructions}` : '',
      params.currentSvgContent
        ? `Current editable SVG source to evolve (preserve untouched layers cleanly while applying requested edits):\n\`\`\`svg\n${params.currentSvgContent.slice(0, 24_000)}\n\`\`\``
        : '',
      `Edit instruction:\n${params.prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });

  const systemInstruction = [
    'You are Orbit Design View performing precision surgical graphic editing.',
    `Output complete updated <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.width} ${dims.height}"> markup.`,
    'When SVG source is provided, preserve existing layout structure, gradients, and unrelated layers, modifying only the elements targeted by the user instruction, Mark pins (#1, #2...), or Mask area.',
    'Do NOT include <script>, <foreignObject>, external image hrefs, or event handler attributes.',
    'Return clean JSON with title, caption summarizing what changed, and complete <svg>...</svg> markup.',
  ].join('\n');

  return runStructuredSvgPrompt(ai, {
    systemInstruction,
    parts,
    width: dims.width,
    height: dims.height,
    fallbackTitle: params.title || 'Orbit Design',
  });
}

export async function vectorizeDesignImage(
  ai: GoogleGenAI,
  params: {
    imageDataUrl: string;
    aspectRatio?: ImageAspectRatio;
    title?: string;
  }
): Promise<ImageDesignResult> {
  const aspectRatio: ImageAspectRatio = params.aspectRatio ?? '1:1';
  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['1:1'];
  const imgInline = parseDataUrlParts(params.imageDataUrl);
  if (!imgInline) {
    throw new Error('A valid PNG, JPEG, or WebP image data URL is required to vectorize.');
  }

  return runStructuredSvgPrompt(ai, {
    systemInstruction: [
      'You are Orbit Design View Vectorizer.',
      `Inspect the attached image carefully and recreate its composition, color palette, typography, and visual shapes as crisp, scalable multi-layer SVG vector artwork matching viewBox="0 0 ${dims.width} ${dims.height}".`,
      'Do NOT include <script>, <foreignObject>, or event handler attributes.',
      'Return valid JSON with title, caption, and svgMarkup.',
    ].join('\n'),
    parts: [
      { inlineData: imgInline },
      {
        text: `Vectorize this image cleanly into layered SVG paths, gradients, shapes, and typography at viewBox="0 0 ${dims.width} ${dims.height}".`,
      },
    ],
    width: dims.width,
    height: dims.height,
    fallbackTitle: params.title || 'Vectorized Design',
  });
}
