import { useCallback, useRef, useState } from 'react';
import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ImageLayerEditor from './ImageLayerEditor.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';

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

  return (
    <LayerEditorFrame
      specific={(
        <ImageLayerEditor
          activeLayer={activeLayer}
          onLayerChange={onLayerChange}
          onImageFileInputChange={onImageFileInputChange}
          showImageCompressedNote={showImageCompressedNote}
          isImageProcessing={isImageProcessing}
        />
      )}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
