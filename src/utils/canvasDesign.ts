import type {
  CanvasTextLayer,
  ImageAspectRatio,
  ImageMarkPin,
  ImageResolution,
} from '../types/orbit.ts';

export interface DesignViewStarter {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  aspectRatio: ImageAspectRatio;
  prompt: string;
  accentGradient: string;
  thumbnailSvg: string;
}

export interface ImageStylePreset {
  id: string;
  label: string;
  aspectRatio: ImageAspectRatio;
  promptPrefix: string;
}

export type DesignZoomLevel = 'fit' | 75 | 100 | 125;

export const DESIGN_ZOOM_LEVELS: readonly DesignZoomLevel[] = ['fit', 75, 100, 125];

export function getDesignZoomScale(zoom: DesignZoomLevel): number | null {
  return zoom === 'fit' ? null : zoom / 100;
}

export const DESIGN_VIEW_STARTERS: DesignViewStarter[] = [
  {
    id: 'starter-festival-print',
    title: 'Festival Print Poster',
    subtitle: 'Bold graphic typography & vibrant illustration',
    category: 'Poster',
    aspectRatio: '3:4',
    prompt:
      'Design a bold modern music and art festival poster with layered geometric shapes, warm coral and deep indigo contrast, clear headliner hierarchy, date lockup, and editorial grain.',
    accentGradient: 'from-rose-500/20 via-amber-400/15 to-indigo-500/20',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="120" height="150"><defs><linearGradient id="fp" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#312E81"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs><rect width="120" height="150" rx="10" fill="url(#fp)"/><circle cx="62" cy="64" r="34" fill="#FB7185" opacity="0.9"/><circle cx="74" cy="52" r="22" fill="#FBBF24" opacity="0.88"/><path d="M12 108 Q60 76 108 112 L108 138 L12 138 Z" fill="#1E1B4B"/><text x="16" y="28" fill="#FFF" font-family="sans-serif" font-size="11" font-weight="800">SOLSTICE</text><text x="16" y="128" fill="#FDE68A" font-family="sans-serif" font-size="7" font-weight="700">OCT 14–16</text></svg>`,
  },
  {
    id: 'starter-saas-launch',
    title: 'SaaS Product Launch Visual',
    subtitle: 'Crisp isometric hero card & feature badges',
    category: 'Product UI',
    aspectRatio: '16:9',
    prompt:
      'Design a clean SaaS product launch hero visual on dark charcoal gradient with sleek modular dashboard cards, teal status accents, and crisp typographic callouts.',
    accentGradient: 'from-teal-500/20 via-sky-500/15 to-violet-500/20',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 110" width="150" height="110"><defs><linearGradient id="sl" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0F172A"/><stop offset="100%" stop-color="#1E293B"/></linearGradient></defs><rect width="150" height="110" rx="10" fill="url(#sl)"/><circle cx="122" cy="22" r="32" fill="#0D9488" opacity="0.22"/><rect x="16" y="18" width="118" height="74" rx="8" fill="#1E293B" stroke="#334155"/><rect x="24" y="28" width="44" height="6" rx="3" fill="#2DD4BF"/><rect x="24" y="42" width="68" height="38" rx="5" fill="#0F172A"/><path d="M30 72 L44 58 L56 64 L74 48 L84 54" stroke="#2DD4BF" stroke-width="2.4" fill="none" stroke-linecap="round"/><rect x="98" y="42" width="28" height="16" rx="4" fill="#6366F1" opacity="0.85"/><rect x="98" y="64" width="28" height="16" rx="4" fill="#334155"/></svg>`,
  },
  {
    id: 'starter-coffee-infographic',
    title: 'Data & Craft Infographic',
    subtitle: 'Editorial charts, icons & stat callouts',
    category: 'Infographic',
    aspectRatio: '3:4',
    prompt:
      'Create an illustrated editorial infographic comparing specialty coffee roast profiles, extraction ratios, and flavor notes using warm espresso palette, gauge charts, and clean labels.',
    accentGradient: 'from-amber-600/20 via-orange-400/15 to-stone-500/20',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="120" height="150"><rect width="120" height="150" rx="10" fill="#FAF4EC"/><text x="14" y="24" fill="#451A03" font-family="serif" font-size="10" font-weight="700">ROAST RATIO</text><circle cx="60" cy="64" r="24" fill="none" stroke="#E7D8C9" stroke-width="8"/><path d="M60 40 A24 24 0 1 1 38 74" fill="none" stroke="#B45309" stroke-width="8" stroke-linecap="round"/><text x="60" y="68" text-anchor="middle" fill="#451A03" font-family="sans-serif" font-size="10" font-weight="800">1:16</text><rect x="16" y="102" width="88" height="8" rx="4" fill="#E7D8C9"/><rect x="16" y="102" width="62" height="8" rx="4" fill="#78350F"/><rect x="16" y="118" width="88" height="8" rx="4" fill="#E7D8C9"/><rect x="16" y="118" width="44" height="8" rx="4" fill="#D97706"/></svg>`,
  },
  {
    id: 'starter-social-ads',
    title: 'Vibrant Social Ad Graphic',
    subtitle: 'High-contrast square promo composition',
    category: 'Campaign',
    aspectRatio: '1:1',
    prompt:
      'Design a vibrant square social campaign graphic featuring minimal geometric studio spotlight, floating product badge, bold headline hierarchy, and clean CTA pill.',
    accentGradient: 'from-fuchsia-500/20 via-purple-500/15 to-cyan-500/20',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><defs><linearGradient id="sa" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7E22CE"/><stop offset="100%" stop-color="#0EA5E9"/></linearGradient></defs><rect width="120" height="120" rx="10" fill="url(#sa)"/><circle cx="88" cy="30" r="26" fill="#F0ABFC" opacity="0.35"/><rect x="18" y="30" width="84" height="58" rx="10" fill="#FFFFFF" opacity="0.16"/><text x="26" y="54" fill="#FFFFFF" font-family="sans-serif" font-size="11" font-weight="800">NEW DROP</text><rect x="26" y="65" width="46" height="14" rx="7" fill="#FFFFFF"/><text x="49" y="75" text-anchor="middle" fill="#581C87" font-family="sans-serif" font-size="7" font-weight="800">EXPLORE</text></svg>`,
  },
  {
    id: 'starter-book-cover',
    title: 'Editorial Book Cover',
    subtitle: 'Minimalist literary composition & foil accents',
    category: 'Editorial',
    aspectRatio: '3:4',
    prompt:
      'Design a refined literary hardcover book cover about deep ocean cartography with deep navy background, fine gold contour lines, minimalist emblem, and classical serif title layout.',
    accentGradient: 'from-blue-600/20 via-amber-400/15 to-slate-700/20',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="120" height="150"><rect width="120" height="150" rx="10" fill="#0B192C"/><rect x="10" y="10" width="100" height="130" rx="4" fill="none" stroke="#D4AF37" stroke-opacity="0.45"/><circle cx="60" cy="84" r="28" fill="none" stroke="#D4AF37" stroke-width="1"/><ellipse cx="60" cy="84" rx="28" ry="12" fill="none" stroke="#D4AF37" stroke-width="0.9"/><text x="60" y="34" text-anchor="middle" fill="#FDE68A" font-family="serif" font-size="10" font-weight="700">ATLAS OF</text><text x="60" y="46" text-anchor="middle" fill="#FFFFFF" font-family="serif" font-size="9">DEEP CURRENTS</text></svg>`,
  },
  {
    id: 'starter-menu-layout',
    title: 'Artisan Restaurant Menu',
    subtitle: 'Warm minimalist culinary layout with crests',
    category: 'Print',
    aspectRatio: '3:4',
    prompt:
      'Design an artisan Japanese tasting menu card on warm ivory textured background with minimalist botanical ink motif, red hanko stamp seal, and structured course columns.',
    accentGradient: 'from-red-500/15 via-stone-400/15 to-emerald-600/15',
    thumbnailSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="120" height="150"><rect width="120" height="150" rx="10" fill="#FBF8F1"/><rect x="12" y="12" width="96" height="126" rx="4" fill="none" stroke="#D6CFC2"/><path d="M26 116 C38 88 54 68 82 54" stroke="#3F6212" stroke-width="1.6" fill="none" opacity="0.7"/><circle cx="52" cy="76" r="3" fill="#4D7C0F" opacity="0.65"/><circle cx="68" cy="64" r="3" fill="#4D7C0F" opacity="0.65"/><rect x="82" y="108" width="16" height="16" rx="2" fill="#DC2626" opacity="0.88"/><text x="22" y="34" fill="#1C1917" font-family="serif" font-size="10" font-weight="700">KAISEKI</text><rect x="22" y="44" width="52" height="2.5" fill="#A8A29E"/><rect x="22" y="52" width="44" height="2" fill="#D6D3D1"/></svg>`,
  },
];

export const IMAGE_STYLE_PRESETS: ImageStylePreset[] = [
  {
    id: 'preset-product',
    label: 'Product photography',
    aspectRatio: '1:1',
    promptPrefix:
      'Studio product showcase composition with soft rim lighting, clean pedestal, minimalist backdrop, and subtle depth shadow: ',
  },
  {
    id: 'preset-dream-spaces',
    label: 'Dream spaces',
    aspectRatio: '16:9',
    promptPrefix:
      'Architectural interior illustration with warm natural daylighting, clean structural perspective, curated decor, and calm spatial balance: ',
  },
  {
    id: 'preset-3d-art',
    label: '3D art',
    aspectRatio: '1:1',
    promptPrefix:
      'Stylized isometric 3D vector sculpture with tactile satin gradients, soft ambient occlusion, floating depth layers, and sculptural highlights: ',
  },
];

export const ASPECT_RATIO_DIMENSIONS: Record<
  ImageAspectRatio,
  { width: number; height: number; label: string }
> = {
  '1:1': { width: 1024, height: 1024, label: '1:1 Square' },
  '16:9': { width: 1344, height: 768, label: '16:9 Widescreen' },
  '4:3': { width: 1200, height: 900, label: '4:3 Landscape' },
  '3:4': { width: 900, height: 1200, label: '3:4 Portrait' },
  '9:16': { width: 768, height: 1344, label: '9:16 Story' },
  '21:9': { width: 1536, height: 640, label: '21:9 Ultrawide' },
};

export function isImageDesignPrompt(prompt: string): boolean {
  const clean = (prompt || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();

  // Explicit opt-outs for code, spreadsheets, or slide decks
  if (
    /\b(html|css|react|typescript|javascript|python|sql|bash|script|function|algorithm|spreadsheet|csv|xlsx|slide\s*deck|pitch\s*deck|powerpoint|pptx)\b/i.test(
      lower
    ) &&
    !/\b(poster|logo|flyer|infographic|illustration|artwork|image|photo|thumbnail|banner|menu\s+layout|book\s+cover)\b/i.test(
      lower
    )
  ) {
    return false;
  }

  const hasVisualVerb =
    /\b(generate|create|design|draw|illustrate|make|render|Sketch|paint|craft|Mockup|mockup|edit|restyle|upscale|remove\s+background)\b/i.test(
      lower
    );
  const hasVisualNoun =
    /\b(image|images|photo|photograph|picture|artwork|illustration|logo|brand\s*mark|poster|flyer|banner|infographic|book\s*cover|social\s*ad|social\s*graphic|album\s*cover|icon\s*set|thumbnail|editorial\s+visual|greeting\s+card|restaurant\s+menu|product\s+visual|3d\s+art|dream\s+space)\b/i.test(
      lower
    );

  if (hasVisualVerb && hasVisualNoun) return true;
  if (/^\s*(?:draw|paint|illustrate|sketch|generate\s+(?:an?\s+)?image)\b/i.test(lower)) {
    return true;
  }
  return false;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(2, Math.min(98, Math.round(value * 10) / 10));
}

export function createImageMarkPin(params: {
  existingMarks: ImageMarkPin[];
  xPercent: number;
  yPercent: number;
  sourceSlot: 'primary' | 'secondary';
  cropDataUrl?: string;
}): ImageMarkPin {
  const nextNumber =
    params.existingMarks.reduce((max, pin) => Math.max(max, pin.number), 0) + 1;
  return {
    id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    number: nextNumber,
    xPercent: clampPercent(params.xPercent),
    yPercent: clampPercent(params.yPercent),
    sourceSlot: params.sourceSlot,
    cropDataUrl: params.cropDataUrl,
    label: `Region #${nextNumber}`,
  };
}

export function insertPinReferenceInPrompt(
  currentPrompt: string,
  pinNumber: number
): string {
  const token = `#${pinNumber}`;
  const trimmed = currentPrompt;
  if (trimmed.includes(token)) return trimmed;
  if (!trimmed.trim()) return `Edit ${token}: `;
  const needsSpace = !trimmed.endsWith(' ') && !trimmed.endsWith('\n');
  return `${trimmed}${needsSpace ? ' ' : ''}${token} `;
}

export function formatPinsForServerInstruction(marks: ImageMarkPin[]): string {
  if (!marks || marks.length === 0) return '';
  return marks
    .map((pin) => {
      const slotDesc =
        pin.sourceSlot === 'secondary'
          ? 'Reference Image (#2 slot)'
          : 'Primary Canvas Image (#1 slot)';
      return `- Pin #${pin.number} on ${slotDesc} at x=${pin.xPercent}%, y=${pin.yPercent}%${
        pin.label ? ` (${pin.label})` : ''
      }`;
    })
    .join('\n');
}

export function createCanvasTextLayer(params?: Partial<CanvasTextLayer>): CanvasTextLayer {
  return {
    id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: params?.text ?? 'Double-click to edit',
    xPercent: clampPercent(params?.xPercent ?? 50),
    yPercent: clampPercent(params?.yPercent ?? 50),
    fontSize: params?.fontSize ?? 28,
    color: params?.color ?? '#FFFFFF',
    fontWeight: params?.fontWeight ?? 'bold',
    fontFamily: params?.fontFamily ?? 'sans',
    backgroundColor: params?.backgroundColor,
  };
}

export function updateCanvasTextLayer(
  layers: CanvasTextLayer[],
  id: string,
  patch: Partial<CanvasTextLayer>
): CanvasTextLayer[] {
  return layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer));
}

export function removeCanvasTextLayer(
  layers: CanvasTextLayer[],
  id: string
): CanvasTextLayer[] {
  return layers.filter((layer) => layer.id !== id);
}

export function buildImagePromptHintForAspectRatio(
  aspectRatio: ImageAspectRatio
): { width: number; height: number } {
  return ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['1:1'];
}

export function getResolutionMultiplier(size?: ImageResolution): number {
  if (size === '4K') return 2;
  if (size === '2K') return 1.5;
  return 1;
}

// Browser-only Canvas rasterization & compositing utilities
function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data for Canvas rendering.'));
    img.src = src;
  });
}

export async function svgToPngDataUrl(
  svgMarkup: string,
  aspectRatio: ImageAspectRatio = '1:1',
  scale = 1
): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('SVG rasterization requires a browser document context.');
  }
  const dims = buildImagePromptHintForAspectRatio(aspectRatio);
  const width = Math.round(dims.width * scale);
  const height = Math.round(dims.height * scale);

  const normalizedSvg = svgMarkup.trim().startsWith('<svg')
    ? svgMarkup
        .trim()
        .replace(
          /<svg([^>]*)>/i,
          (_m, attrs) =>
            `<svg${attrs}${/xmlns=/.test(attrs) ? '' : ' xmlns="http://www.w3.org/2000/svg"'}>`
        )
    : svgMarkup;

  const blob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(url);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function cropPinThumbnailDataUrl(
  imageUrl: string,
  xPercent: number,
  yPercent: number,
  sizePx = 72
): Promise<string | undefined> {
  if (typeof document === 'undefined' || !imageUrl) return undefined;
  try {
    const img = await loadImageElement(imageUrl);
    const iw = img.naturalWidth || img.width || 512;
    const ih = img.naturalHeight || img.height || 512;
    const boxSize = Math.max(48, Math.round(Math.min(iw, ih) * 0.18));
    const cx = (xPercent / 100) * iw;
    const cy = (yPercent / 100) * ih;
    const sx = Math.max(0, Math.min(iw - boxSize, cx - boxSize / 2));
    const sy = Math.max(0, Math.min(ih - boxSize, cy - boxSize / 2));

    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, sx, sy, boxSize, boxSize, 0, 0, sizePx, sizePx);
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export async function compositeDesignImageToDataUrl(params: {
  imageUrl: string;
  textLayers?: CanvasTextLayer[];
  format?: 'png' | 'jpeg';
  targetWidth?: number;
  targetHeight?: number;
}): Promise<string> {
  if (typeof document === 'undefined') return params.imageUrl;
  const img = await loadImageElement(params.imageUrl);
  const w = params.targetWidth ?? (img.naturalWidth || img.width || 1024);
  const h = params.targetHeight ?? (img.naturalHeight || img.height || 1024);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return params.imageUrl;

  if (params.format === 'jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const scaleFactor = w / 720;
  for (const layer of params.textLayers ?? []) {
    if (!layer.text.trim()) continue;
    const px = (layer.xPercent / 100) * w;
    const py = (layer.yPercent / 100) * h;
    const scaledSize = Math.max(12, Math.round(layer.fontSize * scaleFactor));
    const family =
      layer.fontFamily === 'serif'
        ? 'Georgia, serif'
        : layer.fontFamily === 'mono'
        ? 'ui-monospace, SFMono-Regular, monospace'
        : 'Inter, system-ui, -apple-system, sans-serif';
    const weight = layer.fontWeight === 'bold' ? '700' : layer.fontWeight === 'semibold' ? '600' : '400';

    ctx.save();
    ctx.globalAlpha = typeof layer.opacity === 'number' ? Math.max(0.1, Math.min(1, layer.opacity)) : 1;
    ctx.font = `${weight} ${scaledSize}px ${family}`;
    ctx.textAlign = layer.align ?? 'center';
    ctx.textBaseline = 'middle';

    const lines = layer.text.split('\n');
    const lineHeight = scaledSize * 1.2;
    const totalH = lines.length * lineHeight;

    if (layer.backgroundColor && layer.backgroundColor !== 'transparent') {
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const padX = scaledSize * 0.45;
      const padY = scaledSize * 0.28;
      const boxLeft =
        ctx.textAlign === 'left'
          ? px - padX
          : ctx.textAlign === 'right'
          ? px - maxLineW - padX
          : px - maxLineW / 2 - padX;
      ctx.fillStyle = layer.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(
        boxLeft,
        py - totalH / 2 - padY,
        maxLineW + padX * 2,
        totalH + padY * 2,
        scaledSize * 0.25
      );
      ctx.fill();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = Math.max(2, scaledSize * 0.12);
    }

    ctx.fillStyle = layer.color;
    lines.forEach((line, idx) => {
      const yOffset = (idx - (lines.length - 1) / 2) * lineHeight;
      ctx.fillText(line, px, py + yOffset);
    });
    ctx.restore();
  }

  return canvas.toDataURL(params.format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.94);
}

export async function upscaleImageDataUrl(
  imageUrl: string,
  targetSize: ImageResolution = '2K',
  svgContent?: string,
  aspectRatio: ImageAspectRatio = '1:1'
): Promise<string> {
  const mult = getResolutionMultiplier(targetSize);
  if (svgContent && svgContent.trim().startsWith('<svg')) {
    return svgToPngDataUrl(svgContent, aspectRatio, mult);
  }
  const img = await loadImageElement(imageUrl);
  const w = Math.min(4096, Math.round((img.naturalWidth || 1024) * mult));
  const h = Math.min(4096, Math.round((img.naturalHeight || 1024) * mult));
  return compositeDesignImageToDataUrl({
    imageUrl,
    targetWidth: w,
    targetHeight: h,
  });
}

export async function removeSolidBackgroundFromImageDataUrl(
  imageUrl: string,
  svgContent?: string,
  aspectRatio: ImageAspectRatio = '1:1'
): Promise<{ imageUrl: string; svgContent?: string }> {
  // Fast clean strip when editable SVG backdrop exists
  if (svgContent && svgContent.trim().startsWith('<svg')) {
    const strippedSvg = svgContent.replace(
      /<rect[^>]*width=["'](?:100%|\d{3,4})["'][^>]*height=["'](?:100%|\d{3,4})["'][^>]*\/?>/i,
      ''
    );
    const png = await svgToPngDataUrl(strippedSvg, aspectRatio, 1);
    return { imageUrl: png, svgContent: strippedSvg };
  }

  if (typeof document === 'undefined') return { imageUrl };
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth || img.width || 1024;
  const h = img.naturalHeight || img.height || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { imageUrl };
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Sample average border/corner color to isolate solid/gradient backdrop cleanly
  const sampleIdx = [0, (w - 1) * 4, ((h - 1) * w) * 4, (w * h - 1) * 4];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const idx of sampleIdx) {
    rSum += d[idx];
    gSum += d[idx + 1];
    bSum += d[idx + 2];
  }
  const bgR = rSum / 4;
  const bgG = gSum / 4;
  const bgB = bSum / 4;
  const tolerance = 38;

  for (let i = 0; i < d.length; i += 4) {
    const dr = d[i] - bgR;
    const dg = d[i + 1] - bgG;
    const db = d[i + 2] - bgB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < tolerance) {
      d[i + 3] = 0;
    } else if (dist < tolerance + 16) {
      d[i + 3] = Math.round(((dist - tolerance) / 16) * d[i + 3]);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return { imageUrl: canvas.toDataURL('image/png') };
}
