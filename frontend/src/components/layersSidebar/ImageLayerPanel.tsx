import { useCallback, useMemo, useRef, useState } from 'react';
import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ImageLayerEditor from './ImageLayerEditor.js';
import BgRemoveEditor, { type AutoRemoveFn } from './BgRemoveEditor.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';

// Session-level pipeline cache keyed by model ID — loaded models survive re-renders
const rmbgCaches = new Map<string, unknown>();

export const BG_REMOVAL_MODELS = [
  { value: 'onnx-community/BEN2-ONNX', labelKey: 'bgModelBEN2' },
] as const;

export type BgRemovalModelId = typeof BG_REMOVAL_MODELS[number]['value'];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_GIF_BYTES = 10 * 1024 * 1024; // match backend limit; GIFs can't be recompressed without losing animation
const IMAGE_MAX_SIZES = [3840, 3072, 2560, 2048, 1600, 1280, 1024];
const JPEG_QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42];
const MAX_INFERENCE_PX = 1024;
const BG_MODEL: BgRemovalModelId = 'onnx-community/BEN2-ONNX';

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageUpload: (layerId: string, file: File, originalName: string, isAnimatedGif: boolean) => Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function compressImageToLimit(file: File): Promise<{ file: File; compressed: boolean }> {
  if (file.size <= MAX_IMAGE_BYTES) return { file, compressed: false };
  const image = await loadImageFromFile(file);
  const baseName = file.name.replace(/\.[^.]+$/, '');
  let best: File | null = null;

  for (const maxSide of IMAGE_MAX_SIZES) {
    const { width, height } = fitInside(image.width, image.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('image_compress_failed');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);

    for (const quality of JPEG_QUALITIES) {
      // eslint-disable-next-line no-await-in-loop
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      const candidate = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
      if (!best || candidate.size < best.size) best = candidate;
      if (candidate.size <= MAX_IMAGE_BYTES) return { file: candidate, compressed: true };
    }
  }

  if (best && best.size <= MAX_IMAGE_BYTES) return { file: best, compressed: true };
  throw new Error('image_too_large');
}

export function fitInside(width: number, height: number, maxSide: number): { width: number; height: number } {
  const largest = Math.max(width, height);
  if (largest <= maxSide) return { width, height };
  const scale = maxSide / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('image_compress_failed')); return; }
      resolve(blob);
    }, type, quality);
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image_compress_failed')); };
    img.src = url;
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export default function ImageLayerPanel({ activeLayer, commonProps, onLayerChange, onImageUpload }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const [showImageCompressedNote, setShowImageCompressedNote] = useState(false);
  const [isImageProcessing, setIsImageProcessing] = useState(false);
  const [isBgEditorOpen, setIsBgEditorOpen] = useState(false);
  const compressNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const imageName = activeLayer.imageParams?.imageName as string | undefined;
  const imageDataUrl = activeLayer.imageParams?.imageDataUrl as string | undefined;
  const isAnimatedGif = !!activeLayer.imageParams?.isAnimatedGif;

  const imageBaseName = useMemo(() => {
    if (imageName) return imageName.replace(/\.[^.]+$/, '');
    if (!imageDataUrl) return 'image';
    try {
      const pathname = new URL(imageDataUrl, window.location.href).pathname;
      const filename = pathname.split('/').pop() ?? 'image';
      return filename.replace(/\.[^.]+$/, '');
    } catch {
      const filename = imageDataUrl.split('/').pop()?.split('?')[0] ?? 'image';
      return filename.replace(/\.[^.]+$/, '');
    }
  }, [imageName, imageDataUrl]);

  const onImageFileInputChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    setIsImageProcessing(true);
    const isGif = file.type === 'image/gif';
    try {
      let uploadFile: File = file;
      if (isGif) {
        // GIFs can't be recompressed to JPEG without destroying the animation.
        // Just enforce the size limit and upload as-is.
        if (file.size > MAX_GIF_BYTES) throw new Error('image_too_large');
      } else {
        const result = await withTimeout(compressImageToLimit(file), 15000, 'image_compress_timeout');
        if (result.compressed) {
          setShowImageCompressedNote(true);
          if (compressNoticeTimerRef.current !== null) clearTimeout(compressNoticeTimerRef.current);
          compressNoticeTimerRef.current = setTimeout(() => setShowImageCompressedNote(false), 2400);
        }
        uploadFile = result.file;
      }
      // isGif is passed through so the upload handler can set it in the same `imageParams` write
      // as imageDataUrl/imageName — a separate follow-up `onLayerChange` here would merge onto a
      // stale `activeLayer.imageParams` snapshot and clobber the just-uploaded URL.
      await withTimeout(onImageUpload(activeLayer.id, uploadFile, file.name, isGif), 20000, 'image_upload_timeout');
    } catch (err) {
      if (err instanceof Error && err.message === 'image_too_large') showToast(t('imageTooLarge'));
      else if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
      else showToast(t('imageCompressFailed'));
    } finally {
      setIsImageProcessing(false);
    }
  }, [activeLayer.id, onImageUpload, onLayerChange, showToast, t]);

  const onAutoRemove = useCallback<AutoRemoveFn>(async (threshold, onProgress) => {
    const imageUrl = imageDataUrl;
    if (!imageUrl) throw new Error('no_image');

    const { pipeline, env } = await import('@huggingface/transformers');

    const hasWebGpu = typeof navigator !== 'undefined' && !!(navigator as unknown as { gpu?: unknown }).gpu;
    const device = hasWebGpu ? 'webgpu' : 'wasm';
    const cacheKey = `${BG_MODEL}:${device}`;

    if (!rmbgCaches.has(cacheKey)) {
      env.allowLocalModels = false;
      if (!hasWebGpu && env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency ?? 2);
      }
      let loaded: unknown;
      try {
        loaded = await pipeline('background-removal', BG_MODEL, {
          device,
          dtype: hasWebGpu ? 'fp16' : 'q8',
          progress_callback: (p: { status: string; progress?: number }) => {
            if (p.status === 'progress' && p.progress !== undefined) {
              onProgress('downloading', Math.round(p.progress));
            }
          },
        });
      } catch (loadErr) {
        rmbgCaches.delete(cacheKey);
        throw loadErr;
      }
      rmbgCaches.set(cacheKey, loaded);
    }

    onProgress('processing');

    const fetchResponse = await fetch(imageUrl);
    if (!fetchResponse.ok) throw new Error('fetch_failed');
    let objectUrl = URL.createObjectURL(await fetchResponse.blob());

    const imgEl = await loadImage(objectUrl);
    if (imgEl.naturalWidth > MAX_INFERENCE_PX || imgEl.naturalHeight > MAX_INFERENCE_PX) {
      const { width, height } = fitInside(imgEl.naturalWidth, imgEl.naturalHeight, MAX_INFERENCE_PX);
      const cvs = document.createElement('canvas');
      cvs.width = width;
      cvs.height = height;
      const ctx = cvs.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(await canvasToBlob(cvs, 'image/webp', 0.92));
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const [result] = await (rmbgCaches.get(cacheKey) as any)([objectUrl]);
      const cutoff = Math.round(threshold * 255);
      const px: Uint8ClampedArray = result.data;
      for (let i = 3; i < px.length; i += 4) {
        px[i] = px[i] >= cutoff ? 255 : 0;
      }
      return new ImageData(new Uint8ClampedArray(px), result.width, result.height);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }, [imageDataUrl]);

  const onBgEditorApply = useCallback(async (file: File, name: string) => {
    try {
      // Background-removal output is always a static raster image, never an animated GIF.
      await withTimeout(onImageUpload(activeLayer.id, file, name, false), 30000, 'image_upload_timeout');
    } catch (err) {
      if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
      else showToast(t('removeBgFailed'));
      throw err;
    }
  }, [activeLayer.id, onImageUpload, showToast, t]);

  return (
    <>
      <LayerEditorFrame
        specific={(
          <ImageLayerEditor
            activeLayer={activeLayer}
            onLayerChange={onLayerChange}
            onImageFileInputChange={onImageFileInputChange}
            showImageCompressedNote={showImageCompressedNote}
            isImageProcessing={isImageProcessing}
            onOpenBgEditor={imageDataUrl && !isAnimatedGif ? () => setIsBgEditorOpen(true) : undefined}
          />
        )}
        sections={[]}
        commonProps={commonProps}
      />
      {isBgEditorOpen && imageDataUrl && !isAnimatedGif && (
        <BgRemoveEditor
          imageUrl={imageDataUrl}
          imageBaseName={imageBaseName}
          onAutoRemove={onAutoRemove}
          onApply={onBgEditorApply}
          onClose={() => setIsBgEditorOpen(false)}
        />
      )}
    </>
  );
}
