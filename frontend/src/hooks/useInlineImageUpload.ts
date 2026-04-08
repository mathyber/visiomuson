import { useCallback } from 'react';
import type { Layer } from '../api/client.js';

type UploadImageFn = (projectId: string, file: File) => Promise<{ imageUrl: string; imageName: string }>;

export function useInlineImageUpload(uploadImage: UploadImageFn) {
  const dataUrlToFile = useCallback(async (dataUrl: string, name: string) => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || 'application/octet-stream' });
  }, []);

  return useCallback(async (projectId: string, layersInput: Layer[]) => {
    let changed = false;
    const next: Layer[] = [];
    for (const layer of layersInput) {
      if (layer.layerType !== 'image' || !layer.imageDataUrl) {
        next.push(layer);
        continue;
      }
      const url = layer.imageDataUrl;
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        next.push(layer);
        continue;
      }
      const fileName = layer.imageName ?? `image-${layer.id}.png`;
      const file = await dataUrlToFile(url, fileName);
      const uploaded = await uploadImage(projectId, file);
      next.push({
        ...layer,
        imageDataUrl: uploaded.imageUrl,
        imageName: uploaded.imageName ?? layer.imageName,
      });
      changed = true;
    }
    return { layers: next, changed };
  }, [dataUrlToFile, uploadImage]);
}
