import { useEffect, useState } from 'react';

interface Params {
  onAudioFileDrop: (file: File) => void;
  onInvalidFileDrop: () => void;
}

export function useAudioFileDrop({ onAudioFileDrop, onInvalidFileDrop }: Params) {
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    let dragCounter = 0;
    const isFileDrag = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types ?? []);
      return types.includes('Files');
    };
    const onDragEnter = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragCounter += 1;
      setIsDragOver(true);
    };
    const onDragLeave = () => {
      if (dragCounter <= 0) return;
      dragCounter -= 1;
      if (dragCounter <= 0) {
        dragCounter = 0;
        setIsDragOver(false);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragCounter = 0;
      setIsDragOver(false);
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      if (file.type.startsWith('audio/')) {
        onAudioFileDrop(file);
      } else {
        onInvalidFileDrop();
      }
    };

    document.addEventListener('dragenter', onDragEnter);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);

    return () => {
      document.removeEventListener('dragenter', onDragEnter);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [onAudioFileDrop, onInvalidFileDrop]);

  return { isDragOver };
}
