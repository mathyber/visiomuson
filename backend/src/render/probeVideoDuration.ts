import { spawn } from 'child_process';

function parseDurationToSeconds(value: string): number | null {
  const match = value.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

export async function probeVideoDurationSeconds(ffmpegPath: string, videoFilePath: string): Promise<number | null> {
  return new Promise<number | null>((resolve) => {
    const child = spawn(ffmpegPath, ['-i', videoFilePath], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    const finish = () => {
      resolve(parseDurationToSeconds(stderr));
    };

    child.on('error', () => resolve(null));
    child.on('close', finish);
  });
}
