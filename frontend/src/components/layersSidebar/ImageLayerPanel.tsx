import { useCallback, useRef, useState } from 'react';
import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ImageLayerEditor from './ImageLayerEditor.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';

// Session-level BEN2 pipeline cache — survives component re-renders
let rmbgCache: unknown = null;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MAX_SIZES = [3840, 3072, 2560, 2048, 1600, 1280, 1024];
const JPEG_QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42];

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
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

function fitInside(width: number, height: number, maxSide: number): { width: number; height: number } {
  const largest = Math.max(width, height);
  if (largest <= maxSide) return { width, height };
  const scale = maxSide / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('image_compress_failed'));
        return;
      }
      resolve(blob);
    }, type, quality);
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image_compress_failed'));
    };
    img.src = url;
  });
}

export default function ImageLayerPanel({ activeLayer, commonProps, onLayerChange, onImageUpload }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const [showImageCompressedNote, setShowImageCompressedNote] = useState(false);
  const [isImageProcessing, setIsImageProcessing] = useState(false);
  type RemoveBgStatus =
    | { phase: 'downloading'; pct: number }
    | { phase: 'processing' }
    | { phase: 'uploading' }
    | null;
  const [bgThreshold, setBgThreshold] = useState(0.5);
  const [removeBgStatus, setRemoveBgStatus] = useState<RemoveBgStatus>(null);
  const isRemovingBackground = removeBgStatus !== null;
  const removeBgStatusText =
    removeBgStatus?.phase === 'downloading' ? `${t('removeBgDownloading')} ${removeBgStatus.pct}%`
    : removeBgStatus?.phase === 'processing' ? t('removeBgProcessing')
    : removeBgStatus?.phase === 'uploading' ? t('removeBgUploading')
    : undefined;
  const compressNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onImageFileInputChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    setIsImageProcessing(true);
    try {
      const result = await withTimeout(compressImageToLimit(file), 15000, 'image_compress_timeout');
      if (result.compressed) {
        setShowImageCompressedNote(true);
        if (compressNoticeTimerRef.current !== null) clearTimeout(compressNoticeTimerRef.current);
        compressNoticeTimerRef.current = setTimeout(() => setShowImageCompressedNote(false), 2400);
      }
      await withTimeout(onImageUpload(activeLayer.id, result.file, file.name), 20000, 'image_upload_timeout');
    } catch (err) {
      if (err instanceof Error && err.message === 'image_too_large') showToast(t('imageTooLarge'));
      else if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
      else showToast(t('imageCompressFailed'));
    } finally {
      setIsImageProcessing(false);
    }
  }, [activeLayer.id, onImageUpload, showToast, t]);

  const onRemoveBackground = useCallback(async () => {
    const imageUrl = activeLayer.imageDataUrl;
    if (!imageUrl) return;
    setRemoveBgStatus({ phase: 'downloading', pct: 0 });
    try {
      const { pipeline, env } = await import('@huggingface/transformers');

      if (!rmbgCache) {
        env.allowLocalModels = false;
        rmbgCache = await pipeline('background-removal', 'onnx-community/BEN2-ONNX', {
          progress_callback: (p: { status: string; progress?: number }) => {
            if (p.status === 'progress' && p.progress !== undefined) {
              setRemoveBgStatus({ phase: 'downloading', pct: Math.round(p.progress) });
            }
          },
        });
      }

      setRemoveBgStatus({ phase: 'processing' });

      const fetchResponse = await fetch(imageUrl);
      if (!fetchResponse.ok) throw new Error('fetch_failed');
      const objectUrl = URL.createObjectURL(await fetchResponse.blob());
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const [result] = await (rmbgCache as any)([objectUrl]);
        // Apply hard threshold to alpha channel (model outputs soft mask 0-255)
        const cutoff = Math.round(bgThreshold * 255);
        const px: Uint8ClampedArray = result.data;
        for (let i = 3; i < px.length; i += 4) {
          px[i] = px[i] >= cutoff ? 255 : 0;
        }
        setRemoveBgStatus({ phase: 'uploading' });
        const resultBlob = await result.toBlob('image/webp', 0.92);
        const file = new File([resultBlob], 'image_no_bg.webp', { type: 'image/webp' });
        await withTimeout(onImageUpload(activeLayer.id, file, 'image_no_bg.webp'), 30000, 'image_upload_timeout');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      rmbgCache = null;
      if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
      else showToast(t('removeBgFailed'));
    } finally {
      setRemoveBgStatus(null);
    }
  }, [activeLayer.id, activeLayer.imageDataUrl, onImageUpload, showToast, t]);

  return (
    <LayerEditorFrame
      specific={(
        <ImageLayerEditor
          activeLayer={activeLayer}
          onLayerChange={onLayerChange}
          onImageFileInputChange={onImageFileInputChange}
          showImageCompressedNote={showImageCompressedNote}
          isImageProcessing={isImageProcessing}
          onRemoveBackground={onRemoveBackground}
          isRemovingBackground={isRemovingBackground}
          removeBgStatusText={removeBgStatusText}
          bgThreshold={bgThreshold}
          onBgThresholdChange={setBgThreshold}
        />
      )}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
