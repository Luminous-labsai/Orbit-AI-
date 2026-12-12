import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Brush,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Crosshair,
  Download,
  Eraser,
  FileCode2,
  FolderOpen,
  Grid3x3,
  History,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import type {
  ArtifactItem,
  CanvasTextLayer,
  ImageAspectRatio,
  ImageMarkPin,
  ImageResolution,
  LibraryFile,
} from '../types/orbit';
import {
  compositeDesignImageToDataUrl,
  createCanvasTextLayer,
  createImageMarkPin,
  cropPinThumbnailDataUrl,
  DESIGN_ZOOM_LEVELS,
  type DesignZoomLevel,
  getDesignZoomScale,
  insertPinReferenceInPrompt,
  removeCanvasTextLayer,
  removeSolidBackgroundFromImageDataUrl,
  svgToPngDataUrl,
  updateCanvasTextLayer,
  upscaleImageDataUrl,
} from '../utils/canvasDesign';
import {
  DESIGN_MOCKUP_FRAMES,
  type DesignMockupFrame,
  sampleDominantPaletteFromImageUrl,
} from '../utils/canvasStudio';
import { exportDataUrlToFile } from '../utils/exportArtifact';
import {
  recordArtifactVersionSnapshot,
  restoreArtifactVersionSnapshot,
} from '../utils/workspaceMemory';

export interface ImageEditSubmitPayload {
  instruction: string;
  marks: ImageMarkPin[];
  maskDataUrl?: string;
  secondaryImageUrl?: string;
  aspectRatio: ImageAspectRatio;
}

interface DesignCanvasViewProps {
  artifact: ArtifactItem;
  libraryFiles?: LibraryFile[];
  isRevising: boolean;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onSubmitImageEdit: (payload: ImageEditSubmitPayload) => Promise<void> | void;
  onNotify?: (title: string, description?: string) => void;
  supabaseToken?: string | null;
}

type DesignToolMode = 'select' | 'mark' | 'mask';

const TEXT_COLORS = ['#FFFFFF', '#111827', '#0D9488', '#F59E0B', '#EF4444'];
const ASPECT_OPTIONS: ImageAspectRatio[] = ['1:1', '16:9', '4:3', '3:4', '9:16', '21:9'];

function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read uploaded image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function DesignCanvasView({
  artifact,
  libraryFiles = [],
  isRevising,
  onUpdateArtifact,
  onSubmitImageEdit,
  onNotify,
  supabaseToken,
}: DesignCanvasViewProps) {
  const [toolMode, setToolMode] = useState<DesignToolMode>('select');
  const [maskBrushMode, setMaskBrushMode] = useState<'paint' | 'erase'>('paint');
  const [maskUndoStack, setMaskUndoStack] = useState<string[]>([]);
  const [brushSize, setBrushSize] = useState<number>(22);
  const [editPrompt, setEditPrompt] = useState('');
  const [localBusyLabel, setLocalBusyLabel] = useState<string | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [inlineEditingLayerId, setInlineEditingLayerId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [comparePercent, setComparePercent] = useState(50);
  const [upscaleMenuOpen, setUpscaleMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [layersStripOpen, setLayersStripOpen] = useState(false);
  const [showGridOverlay, setShowGridOverlay] = useState(false);
  const [mockupFrame, setMockupFrame] = useState<DesignMockupFrame>('raw');
  const [extractedPalette, setExtractedPalette] = useState<string[]>([]);
  const [zoomLevel, setZoomLevel] = useState<DesignZoomLevel>('fit');
  const [copiedImage, setCopiedImage] = useState(false);

  const primaryStageRef = useRef<HTMLDivElement>(null);
  const secondaryStageRef = useRef<HTMLDivElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const refUploadInputRef = useRef<HTMLInputElement>(null);
  const primaryImgRef = useRef<HTMLImageElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const upscaleMenuRef = useRef<HTMLDivElement>(null);
  const libraryPickerRef = useRef<HTMLDivElement>(null);
  const isPaintingMaskRef = useRef(false);
  const draggingLayerRef = useRef<{
    layerId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const marks = artifact.marks ?? [];
  const textLayers = artifact.textLayers ?? [];
  const aspectRatio: ImageAspectRatio = artifact.aspectRatio ?? '1:1';
  const resolutionLabel: ImageResolution = artifact.imageSize ?? '1K';
  const versions = artifact.versions ?? [];

  const visualLibraryAssets = libraryFiles.filter(
    (f) =>
      /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name) ||
      Boolean(f.mimeType?.startsWith('image/'))
  );

  const previousComparableSnapshot = [...versions]
    .reverse()
    .find((v) => v.version !== artifact.version && Boolean(v.imageUrl));

  const selectedLayer = textLayers.find((l) => l.id === selectedLayerId) ?? null;

  useEffect(() => {
    setSelectedLayerId(null);
    setInlineEditingLayerId(null);
    setCompareMode(false);
    setExportMenuOpen(false);
    setUpscaleMenuOpen(false);
    setLibraryPickerOpen(false);
    setMaskUndoStack([]);
  }, [artifact.id]);

  useEffect(() => {
    let cancelled = false;
    if (!artifact.imageUrl) {
      setExtractedPalette([]);
      return;
    }
    void sampleDominantPaletteFromImageUrl(artifact.imageUrl, 6).then((colors) => {
      if (!cancelled) {
        setExtractedPalette(colors);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [artifact.imageUrl]);

  useEffect(() => {
    if (!exportMenuOpen && !upscaleMenuOpen && !libraryPickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
      if (upscaleMenuOpen && upscaleMenuRef.current && !upscaleMenuRef.current.contains(target)) {
        setUpscaleMenuOpen(false);
      }
      if (libraryPickerOpen && libraryPickerRef.current && !libraryPickerRef.current.contains(target)) {
        setLibraryPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setUpscaleMenuOpen(false);
        setLibraryPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen, upscaleMenuOpen, libraryPickerOpen]);

  // Sync mask canvas backing buffer to primary image dimensions when entering mask mode or image changes
  useEffect(() => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!artifact.maskDataUrl) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = artifact.maskDataUrl;
  }, [artifact.id, artifact.maskDataUrl]);

  // Global drag listeners for text layers
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = draggingLayerRef.current;
      const stage = primaryStageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dxPercent = ((e.clientX - drag.startClientX) / rect.width) * 100;
      const dyPercent = ((e.clientY - drag.startClientY) / rect.height) * 100;
      const nextLayers = updateCanvasTextLayer(artifact.textLayers ?? [], drag.layerId, {
        xPercent: Math.max(4, Math.min(96, Math.round((drag.origX + dxPercent) * 10) / 10)),
        yPercent: Math.max(4, Math.min(96, Math.round((drag.origY + dyPercent) * 10) / 10)),
      });
      onUpdateArtifact({
        ...artifact,
        textLayers: nextLayers,
      });
    };

    const handlePointerUp = () => {
      draggingLayerRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [artifact, onUpdateArtifact]);

  const handleDropMarkPin = async (
    e: React.MouseEvent<HTMLDivElement>,
    sourceSlot: 'primary' | 'secondary'
  ) => {
    if (toolMode !== 'mark' || isRevising) return;
    const container = e.currentTarget;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const xPercent = ((e.clientX - rect.left) / rect.width) * 100;
    const yPercent = ((e.clientY - rect.top) / rect.height) * 100;
    const sourceUrl =
      sourceSlot === 'secondary' ? artifact.secondaryImageUrl : artifact.imageUrl;

    const newPin = createImageMarkPin({
      existingMarks: marks,
      xPercent,
      yPercent,
      sourceSlot,
    });

    const nextMarks = [...marks, newPin];
    onUpdateArtifact({
      ...artifact,
      marks: nextMarks,
    });
    setEditPrompt((prev) => insertPinReferenceInPrompt(prev, newPin.number));

    if (sourceUrl) {
      const crop = await cropPinThumbnailDataUrl(sourceUrl, newPin.xPercent, newPin.yPercent);
      if (crop) {
        onUpdateArtifact({
          ...artifact,
          marks: nextMarks.map((p) =>
            p.id === newPin.id ? { ...p, cropDataUrl: crop } : p
          ),
        });
      }
    }
  };

  const handleRemoveMark = (pinId: string) => {
    onUpdateArtifact({
      ...artifact,
      marks: marks.filter((m) => m.id !== pinId),
    });
  };

  const paintMaskAtEvent = (e: React.PointerEvent<HTMLCanvasElement>, isStart: boolean) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const scaleX = canvas.width / rect.width;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);

    ctx.save();
    ctx.globalCompositeOperation = maskBrushMode === 'erase' ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle =
      maskBrushMode === 'erase' ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.92)';
    ctx.fillStyle =
      maskBrushMode === 'erase' ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = brushSize * Math.max(scaleX, 1);

    if (isStart) {
      ctx.beginPath();
      ctx.arc(x, y, (brushSize * Math.max(scaleX, 1)) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.restore();
  };

  const handleUndoMask = () => {
    if (maskUndoStack.length === 0) return;
    const previous = maskUndoStack[maskUndoStack.length - 1];
    setMaskUndoStack((prev) => prev.slice(0, -1));
    const canvas = maskCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (previous) {
          const img = new Image();
          img.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          };
          img.src = previous;
        }
      }
    }
    onUpdateArtifact({
      ...artifact,
      maskDataUrl: previous || undefined,
    });
  };

  const handleClearMask = () => {
    const canvas = maskCanvasRef.current;
    if (artifact.maskDataUrl) {
      setMaskUndoStack((prev) => [...prev.slice(-9), artifact.maskDataUrl || '']);
    }
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onUpdateArtifact({
      ...artifact,
      maskDataUrl: undefined,
    });
  };

  const handleAddTextLayer = (preset: 'headline' | 'subtitle' | 'badge' = 'headline') => {
    const offset = (textLayers.length % 4) * 8;
    const presetConfig =
      preset === 'badge'
        ? {
            text: 'NEW RELEASE',
            fontSize: 18,
            yPercent: 18,
            color: '#FFFFFF',
            backgroundColor: '#0D9488',
            fontWeight: 'bold' as const,
          }
        : preset === 'subtitle'
        ? {
            text: 'Subtitle & editorial caption',
            fontSize: 20,
            yPercent: Math.min(86, 62 + offset),
            color: '#F8FAFC',
            backgroundColor: undefined,
            fontWeight: 'semibold' as const,
          }
        : {
            text: 'Headline Text',
            fontSize: 32,
            yPercent: Math.min(80, 28 + offset),
            color: '#FFFFFF',
            backgroundColor: undefined,
            fontWeight: 'bold' as const,
          };

    const layer = createCanvasTextLayer({
      text: presetConfig.text,
      xPercent: 50,
      yPercent: presetConfig.yPercent,
      fontSize: presetConfig.fontSize,
      color: presetConfig.color,
      fontWeight: presetConfig.fontWeight,
      backgroundColor: presetConfig.backgroundColor,
    });
    const nextLayers = [...textLayers, layer];
    onUpdateArtifact({
      ...artifact,
      textLayers: nextLayers,
      updatedAt: 'Added text layer',
    });
    setToolMode('select');
    setLayersStripOpen(true);
    setSelectedLayerId(layer.id);
    setInlineEditingLayerId(layer.id);
  };

  const updateSelectedLayer = (patch: Partial<CanvasTextLayer>) => {
    if (!selectedLayerId) return;
    onUpdateArtifact({
      ...artifact,
      textLayers: updateCanvasTextLayer(textLayers, selectedLayerId, patch),
    });
  };

  const handleDeleteSelectedLayer = () => {
    if (!selectedLayerId) return;
    onUpdateArtifact({
      ...artifact,
      textLayers: removeCanvasTextLayer(textLayers, selectedLayerId),
    });
    setSelectedLayerId(null);
    setInlineEditingLayerId(null);
  };

  const handleChangeAspectRatio = async (nextRatio: ImageAspectRatio) => {
    let nextImageUrl = artifact.imageUrl;
    if (artifact.svgContent) {
      try {
        setLocalBusyLabel(`Adapting to ${nextRatio}...`);
        nextImageUrl = await svgToPngDataUrl(artifact.svgContent, nextRatio, 1);
      } catch {
        // Keep existing raster preview if SVG fails
      } finally {
        setLocalBusyLabel(null);
      }
    }
    onUpdateArtifact({
      ...artifact,
      aspectRatio: nextRatio,
      imageUrl: nextImageUrl,
      updatedAt: `Aspect ratio ${nextRatio}`,
    });
  };

  const handleUpscale = async (target: ImageResolution) => {
    setUpscaleMenuOpen(false);
    if (!artifact.imageUrl) return;
    setLocalBusyLabel(`Upscaling to ${target}...`);
    try {
      const upscaledUrl = await upscaleImageDataUrl(
        artifact.imageUrl,
        target,
        artifact.svgContent,
        aspectRatio
      );
      const nextArtifact = recordArtifactVersionSnapshot(artifact, {
        ...artifact,
        version: artifact.version + 1,
        imageSize: target,
        imageUrl: upscaledUrl,
        updatedAt: `HD Upscaled (${target})`,
      });
      onUpdateArtifact(nextArtifact);
      onNotify?.(`Upscaled to ${target}`, artifact.title);
    } catch (err) {
      onNotify?.(
        'Upscale failed',
        err instanceof Error ? err.message : 'Unable to upscale image.'
      );
    } finally {
      setLocalBusyLabel(null);
    }
  };

  const handleRemoveBackground = async () => {
    if (!artifact.imageUrl) return;
    setLocalBusyLabel('Removing background...');
    try {
      const result = await removeSolidBackgroundFromImageDataUrl(
        artifact.imageUrl,
        artifact.svgContent,
        aspectRatio
      );
      const nextArtifact = recordArtifactVersionSnapshot(artifact, {
        ...artifact,
        version: artifact.version + 1,
        imageUrl: result.imageUrl,
        svgContent: result.svgContent ?? artifact.svgContent,
        updatedAt: 'Background removed',
      });
      onUpdateArtifact(nextArtifact);
      onNotify?.('Background removed', 'Transparent PNG ready for export');
    } catch (err) {
      onNotify?.(
        'Background removal failed',
        err instanceof Error ? err.message : 'Unable to isolate background.'
      );
    } finally {
      setLocalBusyLabel(null);
    }
  };

  const handleVectorizeOrDownloadSvg = async () => {
    if (artifact.svgContent) {
      const safeName =
        artifact.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'Orbit-Design';
      const blob = new Blob([artifact.svgContent], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      exportDataUrlToFile(url, `${safeName}.svg`);
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      onNotify?.('Exported editable SVG', `${safeName}.svg downloaded`);
      return;
    }

    if (!artifact.imageUrl) return;
    setLocalBusyLabel('Vectorizing to SVG...');
    try {
      const res = await fetch('/api/image/vectorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          imageDataUrl: artifact.imageUrl,
          aspectRatio,
          title: artifact.title,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.svgContent) {
        throw new Error(data?.error || 'Vectorization failed.');
      }
      const rasterized = await svgToPngDataUrl(data.svgContent, aspectRatio, 1);
      const nextArtifact = recordArtifactVersionSnapshot(artifact, {
        ...artifact,
        version: artifact.version + 1,
        svgContent: data.svgContent,
        imageUrl: rasterized,
        updatedAt: 'Vectorized SVG',
      });
      onUpdateArtifact(nextArtifact);
      onNotify?.('Vectorized to layered SVG', 'Ready to edit or download as .svg');
    } catch (err) {
      onNotify?.(
        'Vectorization failed',
        err instanceof Error ? err.message : 'Could not vectorize image.'
      );
    } finally {
      setLocalBusyLabel(null);
    }
  };

  const handleDownloadComposited = async (format: 'png' | 'jpeg') => {
    setExportMenuOpen(false);
    if (!artifact.imageUrl) return;
    setLocalBusyLabel(`Exporting ${format.toUpperCase()}...`);
    try {
      const outUrl = await compositeDesignImageToDataUrl({
        imageUrl: artifact.imageUrl,
        textLayers,
        format,
      });
      const safeName =
        artifact.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'Orbit-Design';
      const ext = format === 'jpeg' ? 'jpg' : 'png';
      exportDataUrlToFile(outUrl, `${safeName}.${ext}`);
      onNotify?.(`Downloaded ${ext.toUpperCase()}`, `${safeName}.${ext}`);
    } finally {
      setLocalBusyLabel(null);
    }
  };

  const handleCopyDesignImage = async () => {
    setExportMenuOpen(false);
    if (!artifact.imageUrl) return;
    setLocalBusyLabel('Copying PNG...');
    try {
      const outUrl = await compositeDesignImageToDataUrl({
        imageUrl: artifact.imageUrl,
        textLayers,
        format: 'png',
      });
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const blob = await fetch(outUrl).then((r) => r.blob());
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      } else {
        await navigator.clipboard.writeText(outUrl);
      }
      setCopiedImage(true);
      onNotify?.('Copied design image', 'Ready to paste as PNG');
      window.setTimeout(() => setCopiedImage(false), 1800);
    } catch {
      onNotify?.('Copy image notice', 'Use Export PNG to save the rendered file.');
    } finally {
      setLocalBusyLabel(null);
    }
  };

  const handleUploadReferenceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      if (!artifact.imageUrl) {
        onUpdateArtifact({
          ...artifact,
          imageUrl: dataUrl,
          mimeType: file.type || 'image/png',
          updatedAt: 'Uploaded image',
        });
      } else {
        onUpdateArtifact({
          ...artifact,
          secondaryImageUrl: dataUrl,
          updatedAt: 'Reference attached',
        });
        onNotify?.('Reference image attached', 'Use Mark to pin #1 or #2 regions.');
      }
    } catch (err) {
      onNotify?.(
        'Upload failed',
        err instanceof Error ? err.message : 'Could not read image.'
      );
    }
  };

  const handlePickLibraryAsset = async (asset: LibraryFile) => {
    setLibraryPickerOpen(false);
    try {
      let assetUrl = '';
      if (asset.base64Data && asset.mimeType?.startsWith('image/')) {
        assetUrl = `data:${asset.mimeType};base64,${asset.base64Data}`;
      } else if (asset.content && /<svg[\s>]/i.test(asset.content)) {
        assetUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset.content)}`;
      }
      if (!assetUrl) {
        onNotify?.('Asset has no image preview', asset.name);
        return;
      }

      if (!artifact.imageUrl) {
        onUpdateArtifact({
          ...artifact,
          imageUrl: assetUrl,
          svgContent: /<svg[\s>]/i.test(asset.content || '') ? asset.content : undefined,
          mimeType: asset.mimeType || 'image/png',
          updatedAt: `Loaded ${asset.name}`,
        });
      } else {
        onUpdateArtifact({
          ...artifact,
          secondaryImageUrl: assetUrl,
          updatedAt: `Reference: ${asset.name}`,
        });
      }
      onNotify?.(`Attached ${asset.name}`, 'Use Mark pins to reference elements in your edit');
    } catch (err) {
      onNotify?.('Library load failed', err instanceof Error ? err.message : 'Unable to attach file');
    }
  };

  const handleSubmitEditForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = editPrompt.trim();
    if (!clean || isRevising || localBusyLabel) return;
    setEditPrompt('');
    await onSubmitImageEdit({
      instruction: clean,
      marks,
      maskDataUrl: artifact.maskDataUrl,
      secondaryImageUrl: artifact.secondaryImageUrl,
      aspectRatio,
    });
  };

  const isGeneratingInitial =
    !artifact.imageUrl && /generating/i.test(artifact.updatedAt || '');
  const isFailedInitial =
    !artifact.imageUrl && /failed/i.test(artifact.updatedAt || '');
  const isBusy = isRevising || Boolean(localBusyLabel) || isGeneratingInitial;

  return (
    <div className="flex h-full min-h-0 flex-col bg-orbit-surface" data-testid="design-canvas-view">
      {/* Manus-Style Design View Precision Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-orbit-border-soft bg-orbit-surface-soft/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setToolMode((m) => (m === 'mark' ? 'select' : 'mark'))}
            aria-pressed={toolMode === 'mark'}
            aria-label="Mark tool"
            title="Click on image to drop numbered edit pins"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
              toolMode === 'mark'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'border border-orbit-border bg-orbit-surface text-orbit-ink hover:bg-orbit-subtle'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Mark</span>
          </button>

          <button
            type="button"
            onClick={() => setToolMode((m) => (m === 'mask' ? 'select' : 'mask'))}
            aria-pressed={toolMode === 'mask'}
            aria-label="Mask brush tool"
            title="Paint a mask region to edit locally"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
              toolMode === 'mask'
                ? 'bg-orbit-teal-strong text-white shadow-2xs'
                : 'border border-orbit-border bg-orbit-surface text-orbit-ink hover:bg-orbit-subtle'
            }`}
          >
            <Brush className="h-3.5 w-3.5" />
            <span>Mask</span>
          </button>

          {toolMode === 'mask' && (
            <div className="flex items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1">
              <button
                type="button"
                aria-label="Paint mask brush"
                aria-pressed={maskBrushMode === 'paint'}
                onClick={() => setMaskBrushMode('paint')}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium ${
                  maskBrushMode === 'paint'
                    ? 'bg-orbit-teal-soft text-orbit-teal'
                    : 'text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                Paint
              </button>
              <button
                type="button"
                aria-label="Erase mask brush"
                aria-pressed={maskBrushMode === 'erase'}
                onClick={() => setMaskBrushMode('erase')}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium ${
                  maskBrushMode === 'erase'
                    ? 'bg-orbit-lavender text-orbit-lavender-text'
                    : 'text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                Erase
              </button>
              <span className="mx-0.5 h-3 w-px bg-orbit-border-soft" />
              {[12, 22, 38].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-label={`Brush size ${sz}`}
                  onClick={() => setBrushSize(sz)}
                  className={`cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    brushSize === sz
                      ? 'bg-orbit-teal-soft text-orbit-teal'
                      : 'text-orbit-muted hover:text-orbit-ink'
                  }`}
                >
                  {sz === 12 ? 'S' : sz === 22 ? 'M' : 'L'}
                </button>
              ))}
              {maskUndoStack.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoMask}
                  aria-label="Undo mask stroke"
                  className="ml-0.5 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-medium text-orbit-ink-secondary hover:text-orbit-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Undo</span>
                </button>
              )}
              {artifact.maskDataUrl && (
                <button
                  type="button"
                  onClick={handleClearMask}
                  aria-label="Clear mask"
                  className="ml-1 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-medium text-orbit-danger hover:underline"
                >
                  <Eraser className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleAddTextLayer('headline')}
            aria-label="Add Text layer"
            title="Add editable typography overlay"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle"
          >
            <TypeIcon className="h-3.5 w-3.5" />
            <span>Text</span>
          </button>

          {textLayers.length > 0 && (
            <button
              type="button"
              onClick={() => setLayersStripOpen((v) => !v)}
              aria-pressed={layersStripOpen}
              aria-label="Toggle text layers inspector"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium tabular-nums transition-colors ${
                layersStripOpen
                  ? 'bg-orbit-lavender text-orbit-lavender-text'
                  : 'border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Layers ({textLayers.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGridOverlay((v) => !v)}
            aria-pressed={showGridOverlay}
            aria-label="Toggle alignment grid"
            title="Toggle rule-of-thirds and safe margin guide"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-colors ${
              showGridOverlay
                ? 'bg-orbit-teal-soft text-orbit-teal border border-orbit-teal/35'
                : 'border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Grid</span>
          </button>

          <label className="sr-only" htmlFor="design-frame-select">
            Mockup frame
          </label>
          <select
            id="design-frame-select"
            aria-label="Mockup frame"
            value={mockupFrame}
            onChange={(e) => setMockupFrame(e.target.value as DesignMockupFrame)}
            className="h-8 cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-2 text-[12px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
          >
            {DESIGN_MOCKUP_FRAMES.map((frame) => (
              <option key={frame.id} value={frame.id}>
                {frame.label}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="design-aspect-select">
            Aspect Ratio
          </label>
          <select
            id="design-aspect-select"
            aria-label="Aspect Ratio"
            value={aspectRatio}
            disabled={isBusy}
            onChange={(e) => void handleChangeAspectRatio(e.target.value as ImageAspectRatio)}
            className="h-8 cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-2 text-[12px] font-medium text-orbit-ink tabular-nums focus:border-orbit-teal focus:outline-none"
          >
            {ASPECT_OPTIONS.map((ratio) => (
              <option key={ratio} value={ratio}>
                {ratio}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="design-zoom-select">
            Canvas zoom
          </label>
          <select
            id="design-zoom-select"
            aria-label="Canvas zoom"
            value={String(zoomLevel)}
            onChange={(e) => {
              const raw = e.target.value;
              setZoomLevel(raw === 'fit' ? 'fit' : (Number(raw) as DesignZoomLevel));
            }}
            className="h-8 cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-2 text-[12px] font-medium text-orbit-ink tabular-nums focus:border-orbit-teal focus:outline-none"
          >
            {DESIGN_ZOOM_LEVELS.map((z) => (
              <option key={String(z)} value={String(z)}>
                {z === 'fit' ? 'Fit' : `${z}%`}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div className="relative" ref={upscaleMenuRef}>
            <button
              type="button"
              disabled={!artifact.imageUrl || isBusy}
              onClick={() => {
                setExportMenuOpen(false);
                setUpscaleMenuOpen((v) => !v);
              }}
              aria-label="HD Upscale"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink tabular-nums transition-colors hover:bg-orbit-subtle disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-orbit-teal" />
              <span>HD ({resolutionLabel})</span>
            </button>
            {upscaleMenuOpen && (
              <div className="absolute right-0 z-30 mt-1 w-36 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                {(['2K', '4K'] as ImageResolution[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => void handleUpscale(tier)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                  >
                    <span>Upscale {tier}</span>
                    {resolutionLabel === tier && <Check className="h-3.5 w-3.5 text-orbit-teal" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!artifact.imageUrl || isBusy}
            onClick={() => void handleRemoveBackground()}
            aria-label="Remove background"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Remove BG</span>
          </button>

          <button
            type="button"
            disabled={!artifact.imageUrl || isBusy}
            onClick={() => void handleVectorizeOrDownloadSvg()}
            aria-label={artifact.svgContent ? 'Download SVG' : 'Vectorize to SVG'}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>{artifact.svgContent ? 'SVG' : 'Vectorize'}</span>
          </button>

          {previousComparableSnapshot?.imageUrl && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              aria-pressed={compareMode}
              aria-label="Compare with previous version"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                compareMode
                  ? 'bg-orbit-lavender text-orbit-lavender-text'
                  : 'border border-orbit-border bg-orbit-surface text-orbit-ink hover:bg-orbit-subtle'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Compare</span>
            </button>
          )}

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              disabled={!artifact.imageUrl || isBusy}
              onClick={() => {
                setUpscaleMenuOpen(false);
                setExportMenuOpen((v) => !v);
              }}
              aria-expanded={exportMenuOpen}
              aria-label="Export design formats"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-2.5 py-1.5 text-[12px] font-medium text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copiedImage ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              <span>Export</span>
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Design export formats"
                className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleDownloadComposited('png')}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span>Download PNG</span>
                  <span className="font-mono text-[10.5px] text-orbit-muted-2">.png</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleDownloadComposited('jpeg')}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span>Download JPEG</span>
                  <span className="font-mono text-[10.5px] text-orbit-muted-2">.jpg</span>
                </button>
                {artifact.svgContent && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      void handleVectorizeOrDownloadSvg();
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                  >
                    <span>Download SVG</span>
                    <span className="font-mono text-[10.5px] text-orbit-muted-2">.svg</span>
                  </button>
                )}
                <div className="my-1 border-t border-orbit-border-soft" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleCopyDesignImage()}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  <Copy className="h-3.5 w-3.5 text-orbit-teal" />
                  <span>Copy PNG to clipboard</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Extracted Color Palette Swatch Strip */}
      {extractedPalette.length > 0 && (
        <div
          aria-label="Extracted design color palette"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-orbit-border-soft bg-orbit-surface px-3 py-1.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orbit-muted-2">
              <Palette className="h-3 w-3 text-orbit-teal" />
              <span>Palette</span>
            </span>
            {extractedPalette.map((hex) => (
              <button
                key={hex}
                type="button"
                title={
                  selectedLayer
                    ? `Apply ${hex} to "${selectedLayer.text}"`
                    : `Copy hex ${hex}`
                }
                aria-label={`Palette swatch ${hex}`}
                onClick={() => {
                  if (selectedLayer) {
                    updateSelectedLayer({ color: hex });
                    onNotify?.(`Applied ${hex}`, 'Updated selected text layer color');
                  } else {
                    void navigator.clipboard?.writeText(hex).catch(() => {});
                    onNotify?.(`Copied ${hex}`, 'Color hex ready to paste');
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-orbit-border bg-orbit-surface-soft px-1.5 py-0.5 text-[10.5px] font-mono font-medium text-orbit-ink-secondary transition-colors hover:border-orbit-border-strong hover:text-orbit-ink"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: hex }}
                  className="h-3 w-3 rounded-[3px] border border-black/15 dark:border-white/20"
                />
                <span>{hex}</span>
              </button>
            ))}
          </div>
          <span className="text-[10.5px] text-orbit-muted">
            {selectedLayer ? 'Click swatch to color selected text' : 'Click swatch to copy hex'}
          </span>
        </div>
      )}

      {/* Version Filmstrip Switcher (when >= 2 design revisions exist) */}
      {versions.length > 1 && (
        <div
          aria-label="Design version filmstrip"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-orbit-border-soft bg-orbit-surface px-3 py-1.5"
        >
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-orbit-muted-2">
            <History className="h-3 w-3" />
            <span>Revisions</span>
          </span>
          {versions.map((snap) => {
            const isActiveVer = snap.version === artifact.version;
            return (
              <button
                key={snap.version}
                type="button"
                onClick={() => {
                  if (!isActiveVer) {
                    const restored = restoreArtifactVersionSnapshot(artifact, snap.version);
                    onUpdateArtifact(restored);
                    onNotify?.(`Restored v${snap.version}`, artifact.title);
                  }
                }}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11.5px] font-medium tabular-nums transition-colors ${
                  isActiveVer
                    ? 'border-orbit-teal/40 bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface-soft text-orbit-ink-secondary hover:bg-orbit-subtle'
                }`}
              >
                <span className="font-mono font-semibold">v{snap.version}</span>
                <span className="max-w-[110px] truncate text-[10.5px] opacity-80">
                  {snap.updatedAt}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* All Text Layers Quick-Switch Bar (Manus-style Text Editing Drawer) */}
      {(layersStripOpen || selectedLayer) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-orbit-border-soft bg-orbit-surface-soft/50 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {textLayers.map((layer, idx) => {
              const isCurrent = layer.id === selectedLayerId;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => {
                    setToolMode('select');
                    setSelectedLayerId(layer.id);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    isCurrent
                      ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                      : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:text-orbit-ink'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-70 tabular-nums">T{idx + 1}</span>
                  <span className="max-w-[140px] truncate">{layer.text || 'Untitled'}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleAddTextLayer('headline')}
              className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
            >
              + Headline
            </button>
            <button
              type="button"
              onClick={() => handleAddTextLayer('subtitle')}
              className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
            >
              + Subtitle
            </button>
            <button
              type="button"
              onClick={() => handleAddTextLayer('badge')}
              className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
            >
              + Badge
            </button>
          </div>
        </div>
      )}

      {/* Selected Text Layer Inspector */}
      {selectedLayer && (
        <div className="flex flex-wrap items-center gap-2 border-b border-orbit-border-soft bg-orbit-surface px-3 py-1.5 text-[12px]">
          <span className="font-semibold text-orbit-ink-secondary">Edit Layer:</span>
          <input
            type="text"
            aria-label="Text layer content"
            value={selectedLayer.text}
            onChange={(e) => updateSelectedLayer({ text: e.target.value })}
            className="min-w-[140px] rounded-md border border-orbit-border bg-orbit-surface-soft px-2 py-1 text-[12px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
          />
          <select
            aria-label="Text layer font"
            value={selectedLayer.fontFamily}
            onChange={(e) =>
              updateSelectedLayer({
                fontFamily: e.target.value as CanvasTextLayer['fontFamily'],
              })
            }
            className="rounded-md border border-orbit-border bg-orbit-surface-soft px-2 py-1 text-[11.5px] text-orbit-ink"
          >
            <option value="sans">Sans</option>
            <option value="serif">Serif</option>
            <option value="mono">Mono</option>
          </select>
          <div className="flex items-center gap-0.5 rounded-md border border-orbit-border bg-orbit-surface-soft p-0.5">
            {[
              { label: 'S', size: 18 },
              { label: 'M', size: 28 },
              { label: 'L', size: 42 },
              { label: 'XL', size: 58 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => updateSelectedLayer({ fontSize: opt.size })}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium ${
                  selectedLayer.fontSize === opt.size
                    ? 'bg-orbit-surface font-semibold text-orbit-ink shadow-2xs'
                    : 'text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              updateSelectedLayer({
                fontWeight: selectedLayer.fontWeight === 'bold' ? 'normal' : 'bold',
              })
            }
            className={`cursor-pointer rounded-md border px-2 py-1 text-[11.5px] font-bold ${
              selectedLayer.fontWeight === 'bold'
                ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                : 'border-orbit-border bg-orbit-surface-soft text-orbit-muted'
            }`}
          >
            B
          </button>
          <div className="flex items-center gap-0.5 rounded-md border border-orbit-border bg-orbit-surface-soft p-0.5">
            {(
              [
                { align: 'left', icon: AlignLeft, label: 'Align left' },
                { align: 'center', icon: AlignCenter, label: 'Align center' },
                { align: 'right', icon: AlignRight, label: 'Align right' },
              ] as const
            ).map(({ align, icon: Icon, label }) => {
              const active = (selectedLayer.align ?? 'center') === align;
              return (
                <button
                  key={align}
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => updateSelectedLayer({ align })}
                  className={`cursor-pointer rounded p-1 ${
                    active
                      ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                      : 'text-orbit-muted hover:text-orbit-ink'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-0.5 rounded-md border border-orbit-border bg-orbit-surface-soft p-0.5">
            {[1, 0.85, 0.65].map((op) => {
              const active = Math.abs((selectedLayer.opacity ?? 1) - op) < 0.05;
              return (
                <button
                  key={op}
                  type="button"
                  aria-label={`Opacity ${Math.round(op * 100)}%`}
                  onClick={() => updateSelectedLayer({ opacity: op })}
                  className={`cursor-pointer rounded px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums ${
                    active
                      ? 'bg-orbit-surface font-semibold text-orbit-ink shadow-2xs'
                      : 'text-orbit-muted hover:text-orbit-ink'
                  }`}
                >
                  {Math.round(op * 100)}%
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            {Array.from(new Set([...TEXT_COLORS, ...extractedPalette.slice(0, 4)])).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => updateSelectedLayer({ color: c })}
                style={{ backgroundColor: c }}
                className={`h-5 w-5 cursor-pointer rounded-full border ${
                  selectedLayer.color === c
                    ? 'ring-2 ring-orbit-teal ring-offset-1'
                    : 'border-orbit-border-strong'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              updateSelectedLayer({
                backgroundColor:
                  selectedLayer.backgroundColor && selectedLayer.backgroundColor !== 'transparent'
                    ? undefined
                    : 'rgba(15, 23, 42, 0.72)',
              })
            }
            className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium ${
              selectedLayer.backgroundColor
                ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                : 'border-orbit-border bg-orbit-surface-soft text-orbit-muted'
            }`}
          >
            Badge Fill
          </button>
          <button
            type="button"
            onClick={handleDeleteSelectedLayer}
            aria-label="Delete selected text layer"
            className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-orbit-danger hover:bg-orbit-danger-soft"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Main Design Canvas Viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px] p-4 dark:bg-[radial-gradient(#334155_1px,transparent_1px)]">
        {!artifact.imageUrl && !isBusy ? (
          <div className="flex max-w-sm flex-col items-center rounded-2xl border border-dashed border-orbit-border bg-orbit-surface p-6 text-center shadow-xs">
            {isFailedInitial ? (
              <>
                <AlertCircle className="h-8 w-8 text-orbit-danger" />
                <p className="mt-2.5 text-[13.5px] font-semibold text-orbit-ink">
                  Design generation did not complete
                </p>
                <p className="mt-1 text-[12px] text-orbit-muted">
                  {artifact.content ||
                    'The model was temporarily busy. Click Redo in chat or upload an image below.'}
                </p>
              </>
            ) : (
              <>
                <ImagePlus className="h-8 w-8 text-orbit-teal" />
                <p className="mt-2.5 text-[13.5px] font-semibold text-orbit-ink">
                  Design Canvas Ready
                </p>
                <p className="mt-1 text-[12px] text-orbit-muted">
                  Generate artwork via prompt or upload an image below to start marking, masking, or adding text layers.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={() => refUploadInputRef.current?.click()}
              className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 py-2 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Upload image</span>
            </button>
          </div>
        ) : (
          <div
            className={`grid w-full max-w-[920px] items-center justify-center gap-4 ${
              artifact.secondaryImageUrl ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {/* Primary Design Canvas Image Stage (with Optional Mockup Presentation Frame) */}
            <div className="relative mx-auto flex max-w-full flex-col items-center">
              <div
                data-testid={`mockup-frame-${mockupFrame}`}
                className={
                  mockupFrame === 'poster'
                    ? 'rounded-2xl border border-stone-300/80 bg-[#F4F1EA] p-4 shadow-xl sm:p-5 dark:border-slate-700 dark:bg-slate-800'
                    : mockupFrame === 'browser'
                    ? 'overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface shadow-xl'
                    : mockupFrame === 'mobile'
                    ? 'rounded-[28px] border-[5px] border-slate-900 bg-slate-900 p-2 shadow-2xl dark:border-slate-700'
                    : ''
                }
              >
                {mockupFrame === 'browser' && (
                  <div className="flex items-center gap-2 border-b border-orbit-border-soft bg-orbit-surface-soft px-3 py-1.5">
                    <span className="flex gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                    </span>
                    <span className="mx-auto truncate rounded-md border border-orbit-border bg-orbit-surface px-3 py-0.5 font-mono text-[10.5px] text-orbit-muted">
                      {artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.orbit.studio
                    </span>
                  </div>
                )}
                {mockupFrame === 'mobile' && (
                  <div className="mx-auto mb-1.5 h-1.5 w-12 rounded-full bg-slate-700" />
                )}

                <div
                  ref={primaryStageRef}
                  onClick={(e) => {
                    if (toolMode === 'mark') {
                      void handleDropMarkPin(e, 'primary');
                    } else if (e.target === e.currentTarget || e.target === primaryImgRef.current) {
                      setSelectedLayerId(null);
                      setInlineEditingLayerId(null);
                    }
                  }}
                  style={{
                    transform: getDesignZoomScale(zoomLevel)
                      ? `scale(${getDesignZoomScale(zoomLevel)})`
                      : undefined,
                    transformOrigin: 'center center',
                  }}
                  className={`relative overflow-hidden ${
                    mockupFrame === 'raw' ? 'rounded-2xl border border-orbit-border shadow-lg' : 'rounded-xl'
                  } bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] [background-size:16px_16px] select-none transition-transform duration-150 dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] ${
                    !artifact.imageUrl && isBusy ? 'min-h-[300px] min-w-[300px] sm:min-w-[380px]' : ''
                  } ${
                    toolMode === 'mark'
                      ? 'cursor-crosshair'
                      : toolMode === 'mask'
                      ? 'cursor-cell'
                      : 'cursor-default'
                  }`}
                >
                  {artifact.imageUrl && (
                    <img
                      ref={primaryImgRef}
                      src={artifact.imageUrl}
                      alt={artifact.title}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="block max-h-[54vh] w-auto max-w-full object-contain"
                    />
                  )}

                  {/* Rule-of-Thirds & Safe Margin Alignment Grid Overlay */}
                  {showGridOverlay && (
                    <svg
                      aria-label="Alignment grid overlay"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                    >
                      <rect
                        x="5"
                        y="5"
                        width="90"
                        height="90"
                        fill="none"
                        stroke="rgba(13, 148, 136, 0.55)"
                        strokeWidth="0.4"
                        strokeDasharray="1.8 1.4"
                      />
                      <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(14, 165, 233, 0.55)" strokeWidth="0.35" />
                      <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(14, 165, 233, 0.55)" strokeWidth="0.35" />
                      <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(14, 165, 233, 0.55)" strokeWidth="0.35" />
                      <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(14, 165, 233, 0.55)" strokeWidth="0.35" />
                      <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(244, 63, 94, 0.4)" strokeWidth="0.28" strokeDasharray="1.2 1.2" />
                      <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(244, 63, 94, 0.4)" strokeWidth="0.28" strokeDasharray="1.2 1.2" />
                    </svg>
                  )}

                  {/* Compare Before/After Overlay */}
                  {compareMode && previousComparableSnapshot?.imageUrl && artifact.imageUrl && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - comparePercent}% 0 0)` }}
                    >
                      <img
                        src={previousComparableSnapshot.imageUrl}
                        alt={`Previous v${previousComparableSnapshot.version}`}
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                      <span className="absolute top-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                        Before (v{previousComparableSnapshot.version})
                      </span>
                    </div>
                  )}
                  {compareMode && previousComparableSnapshot?.imageUrl && (
                    <>
                      <div
                        aria-hidden="true"
                        style={{ left: `${comparePercent}%` }}
                        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]"
                      />
                      <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-md bg-orbit-teal-strong px-2 py-0.5 text-[11px] font-semibold text-white">
                        Current (v{artifact.version})
                      </span>
                      <input
                        type="range"
                        aria-label="Compare before and after slider"
                        min={5}
                        max={95}
                        value={comparePercent}
                        onChange={(e) => setComparePercent(Number(e.target.value))}
                        className="absolute inset-x-3 bottom-3 z-30 cursor-ew-resize accent-orbit-teal"
                      />
                    </>
                  )}

                  {/* Freehand Mask Brush Canvas */}
                  <canvas
                    ref={maskCanvasRef}
                    width={900}
                    height={900}
                    onPointerDown={(e) => {
                      if (toolMode !== 'mask' || isBusy) return;
                      const canvas = maskCanvasRef.current;
                      if (canvas) {
                        setMaskUndoStack((prev) => [
                          ...prev.slice(-9),
                          artifact.maskDataUrl || '',
                        ]);
                      }
                      isPaintingMaskRef.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      paintMaskAtEvent(e, true);
                    }}
                    onPointerMove={(e) => {
                      if (!isPaintingMaskRef.current || toolMode !== 'mask') return;
                      paintMaskAtEvent(e, false);
                    }}
                    onPointerUp={() => {
                      if (!isPaintingMaskRef.current) return;
                      isPaintingMaskRef.current = false;
                      const canvas = maskCanvasRef.current;
                      if (canvas) {
                        onUpdateArtifact({
                          ...artifact,
                          maskDataUrl: canvas.toDataURL('image/png'),
                        });
                      }
                    }}
                    className={`absolute inset-0 h-full w-full ${
                      toolMode === 'mask' ? 'pointer-events-auto z-20' : 'pointer-events-none z-10'
                    }`}
                  />

                  {/* Numbered Mark Pins (Primary Slot) */}
                  {marks
                    .filter((m) => m.sourceSlot === 'primary')
                    .map((pin) => (
                      <button
                        key={pin.id}
                        type="button"
                        aria-label={`Mark pin #${pin.number}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditPrompt((prev) => insertPinReferenceInPrompt(prev, pin.number));
                        }}
                        style={{
                          left: `${pin.xPercent}%`,
                          top: `${pin.yPercent}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="group/pin absolute z-20 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-blue-600 text-[12px] font-bold text-white shadow-md transition-transform hover:scale-110"
                      >
                        {pin.number}
                      </button>
                    ))}

                  {/* Interactive Draggable / Editable Text Layers */}
                  {textLayers.map((layer) => {
                    const isSel = selectedLayerId === layer.id;
                    const isInlineEditing = inlineEditingLayerId === layer.id;
                    const fontFamilyClass =
                      layer.fontFamily === 'serif'
                        ? 'font-serif'
                        : layer.fontFamily === 'mono'
                        ? 'font-mono'
                        : 'font-sans';
                    return (
                      <div
                        key={layer.id}
                        onPointerDown={(e) => {
                          if (toolMode !== 'select') return;
                          e.stopPropagation();
                          setSelectedLayerId(layer.id);
                          if (!isInlineEditing) {
                            draggingLayerRef.current = {
                              layerId: layer.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              origX: layer.xPercent,
                              origY: layer.yPercent,
                            };
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setSelectedLayerId(layer.id);
                          setInlineEditingLayerId(layer.id);
                        }}
                        style={{
                          left: `${layer.xPercent}%`,
                          top: `${layer.yPercent}%`,
                          transform: 'translate(-50%, -50%)',
                          color: layer.color,
                          opacity: layer.opacity ?? 1,
                          textAlign: layer.align ?? 'center',
                          fontSize: `${Math.max(12, Math.round(layer.fontSize * 0.65))}px`,
                          fontWeight: layer.fontWeight === 'bold' ? 700 : layer.fontWeight === 'semibold' ? 600 : 400,
                          backgroundColor: layer.backgroundColor || 'transparent',
                          textShadow: layer.backgroundColor ? 'none' : '0 2px 6px rgba(0,0,0,0.38)',
                        }}
                        className={`absolute z-20 max-w-[85%] rounded-md px-2 py-0.5 leading-tight whitespace-pre-wrap select-none ${fontFamilyClass} ${
                          toolMode === 'select' ? 'cursor-move' : 'pointer-events-none'
                        } ${isSel ? 'ring-2 ring-orbit-teal ring-offset-1' : ''}`}
                      >
                        {isInlineEditing ? (
                          <input
                            autoFocus
                            type="text"
                            value={layer.text}
                            onChange={(e) =>
                              onUpdateArtifact({
                                ...artifact,
                                textLayers: updateCanvasTextLayer(textLayers, layer.id, {
                                  text: e.target.value,
                                }),
                              })
                            }
                            onBlur={() => setInlineEditingLayerId(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                setInlineEditingLayerId(null);
                              }
                            }}
                            className="w-full min-w-[100px] bg-transparent text-center focus:outline-none"
                          />
                        ) : (
                          layer.text
                        )}
                      </div>
                    );
                  })}

                  {isBusy && (
                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/45 text-white backdrop-blur-[2px]">
                      <Loader2 className="h-7 w-7 animate-spin" />
                      <span className="mt-2 text-[12.5px] font-medium">
                        {localBusyLabel || 'Generating Design View artwork...'}
                      </span>
                    </div>
                  )}
                </div>

                {mockupFrame === 'poster' && (
                  <div className="mt-2.5 flex items-center justify-between px-1 text-[11px] font-medium text-stone-600 dark:text-slate-300">
                    <span className="truncate font-serif italic">{artifact.title}</span>
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">
                      {aspectRatio} · {resolutionLabel}
                    </span>
                  </div>
                )}
              </div>
              {artifact.secondaryImageUrl && (
                <span className="mt-1.5 text-[11px] font-medium text-orbit-muted">
                  Primary Canvas
                </span>
              )}
            </div>

            {/* Secondary Reference Image Card (Manus Dual-Canvas Mode) */}
            {artifact.secondaryImageUrl && (
              <div className="relative mx-auto flex max-w-full flex-col items-center">
                <div
                  ref={secondaryStageRef}
                  onClick={(e) => {
                    if (toolMode === 'mark') {
                      void handleDropMarkPin(e, 'secondary');
                    }
                  }}
                  className={`relative overflow-hidden rounded-2xl border border-orbit-border bg-white shadow-md dark:bg-slate-900 ${
                    toolMode === 'mark' ? 'cursor-crosshair' : ''
                  }`}
                >
                  <img
                    src={artifact.secondaryImageUrl}
                    alt="Reference input"
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="block max-h-[44vh] w-auto max-w-full object-contain"
                  />
                  <button
                    type="button"
                    aria-label="Remove secondary reference image"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateArtifact({
                        ...artifact,
                        secondaryImageUrl: undefined,
                        marks: marks.filter((m) => m.sourceSlot !== 'secondary'),
                      });
                    }}
                    className="absolute top-2 right-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  {marks
                    .filter((m) => m.sourceSlot === 'secondary')
                    .map((pin) => (
                      <button
                        key={pin.id}
                        type="button"
                        aria-label={`Reference mark pin #${pin.number}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditPrompt((prev) => insertPinReferenceInPrompt(prev, pin.number));
                        }}
                        style={{
                          left: `${pin.xPercent}%`,
                          top: `${pin.yPercent}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute z-20 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-blue-600 text-[12px] font-bold text-white shadow-md"
                      >
                        {pin.number}
                      </button>
                    ))}
                </div>
                <span className="mt-1.5 text-[11px] font-medium text-orbit-muted">
                  Reference Image (Click with Mark to pin)
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manus-Style Canvas Bottom Edit Composer (Mark Crop Chips + Reference Upload + Spatial Edit Prompt) */}
      <form
        onSubmit={(e) => void handleSubmitEditForm(e)}
        className="border-t border-orbit-border-soft bg-orbit-surface p-3"
      >
        {(marks.length > 0 || artifact.maskDataUrl || artifact.secondaryImageUrl) && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {marks.map((pin) => (
              <span
                key={pin.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 py-0.5 pr-1.5 pl-1 text-[11.5px] font-medium text-orbit-ink"
              >
                {pin.cropDataUrl ? (
                  <img
                    src={pin.cropDataUrl}
                    alt={`Pin #${pin.number}`}
                    className="h-5 w-5 rounded-full object-cover ring-1 ring-blue-500"
                  />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                    {pin.number}
                  </span>
                )}
                <span>#{pin.number}</span>
                <button
                  type="button"
                  aria-label={`Remove mark #${pin.number}`}
                  onClick={() => handleRemoveMark(pin.id)}
                  className="cursor-pointer rounded-full p-0.5 text-orbit-muted hover:text-orbit-ink"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {artifact.maskDataUrl && (
              <span className="inline-flex items-center gap-1 rounded-full border border-orbit-teal/30 bg-orbit-teal-soft px-2 py-0.5 text-[11.5px] font-medium text-orbit-teal">
                <Brush className="h-3 w-3" />
                <span>Mask active</span>
                <button
                  type="button"
                  aria-label="Clear active mask"
                  onClick={handleClearMask}
                  className="cursor-pointer rounded-full p-0.5 hover:opacity-75"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>
        )}

        <input
          ref={refUploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => void handleUploadReferenceImage(e)}
        />

        <div className="relative flex items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface-soft px-2.5 py-1.5 focus-within:border-orbit-teal">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => refUploadInputRef.current?.click()}
            aria-label="Attach reference image"
            title="Upload primary or secondary reference image"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          {visualLibraryAssets.length > 0 && (
            <div className="relative" ref={libraryPickerRef}>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setLibraryPickerOpen((v) => !v)}
                aria-expanded={libraryPickerOpen}
                aria-label="Pick from Workspace Library"
                title="Load visual asset from Workspace Library"
                className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
                  libraryPickerOpen
                    ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>

              {libraryPickerOpen && (
                <div
                  role="menu"
                  aria-label="Pick visual asset from library"
                  className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl"
                >
                  <div className="px-2 py-1 text-[11px] font-semibold text-orbit-muted">
                    Pick from Library
                  </div>
                  <div className="max-h-48 space-y-0.5 overflow-y-auto">
                    {visualLibraryAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => void handlePickLibraryAsset(asset)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <span className="truncate font-medium">{asset.name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-orbit-muted-2">
                          {asset.sizeLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            aria-label="Describe design edit"
            value={editPrompt}
            disabled={isBusy}
            onChange={(e) => setEditPrompt(e.target.value)}
            placeholder={
              toolMode === 'mark'
                ? 'Click image to pin #1, then describe your edit...'
                : 'Edit design (e.g. Make #1 golden amber and add glowing depth)...'
            }
            className="w-full bg-transparent text-[13px] text-orbit-ink placeholder:text-orbit-faint focus:outline-none disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={isBusy || !editPrompt.trim()}
            aria-label="Apply design edit"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-orbit-cta text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {!editPrompt.trim() && marks.length === 0 && artifact.imageUrl && !isBusy && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-orbit-muted-2">Quick remix:</span>
            {[
              'Enhance warm golden studio lighting',
              'Switch palette to midnight teal and cream',
              'Simplify backdrop for crisp focal contrast',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setEditPrompt(chip)}
                className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary transition-colors hover:border-orbit-border-strong hover:text-orbit-ink"
              >
                {chip}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
