import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { dirname } from 'path';

export async function generateRenderThumbnail(
  ffmpegPath: string,
  videoPath: string,
  thumbnailPath: string,
): Promise<boolean> {
  mkdirSync(dirname(thumbnailPath), { recursive: true });

  const args = [
    '-y',
    '-ss', '1',
    '-i', videoPath,
    '-frames:v', '1',
    '-vf', 'scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:black',
    '-q:v', '6',
    thumbnailPath,
  ];

  return new Promise<boolean>((resolve) => {
    const proc = spawn(ffmpegPath, args, { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

