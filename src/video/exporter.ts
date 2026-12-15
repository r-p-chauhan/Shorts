import { VIDEO_CONFIG } from '../config';
import { scheduleExportSoundtrack } from './audioEngine';
import { renderVideoFrame } from './renderer';
import { VIDEO_HEIGHT, VIDEO_WIDTH, type VideoProject } from './scenes';

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function pickSupportedMimeType(): { mimeType: string; ext: string } {
  for (const item of VIDEO_CONFIG.exportMimeCandidates) {
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(item.mimeType)
    ) {
      return item;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'pennyreel-video'
  );
}

export async function exportVideoFile(
  project: VideoProject,
  loadedImages: Record<string, HTMLImageElement>,
  options: {
    showCaptions: boolean;
    onProgress: (percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support video export recording.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize export canvas.');
  }

  renderVideoFrame(ctx, project, 0, loadedImages, {
    showCaptions: options.showCaptions,
  });

  const videoStream = canvas.captureStream(VIDEO_CONFIG.fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  let audioHandle: Awaited<ReturnType<typeof scheduleExportSoundtrack>> | null =
    null;

  try {
    audioHandle = await scheduleExportSoundtrack(
      project.scenes,
      project.totalDuration
    );
    const audioTracks = audioHandle.stream.getAudioTracks();
    if (audioTracks.length > 0) {
      tracks.push(audioTracks[0]);
    }
  } catch {
    audioHandle = null;
  }

  return new Promise((resolve, reject) => {
    const combinedStream = new MediaStream(tracks);
    const { mimeType, ext } = pickSupportedMimeType();

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: VIDEO_CONFIG.exportBitrateBps,
    };
    if (mimeType) {
      recorderOptions.mimeType = mimeType;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, recorderOptions);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    const chunks: BlobPart[] = [];
    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      tracks.forEach((tr) => tr.stop());
      if (audioHandle) {
        audioHandle.stop();
        audioHandle = null;
      }
    };

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Video recording encountered an unexpected error.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      if (options.signal?.aborted) {
        reject(new Error('Export cancelled.'));
        return;
      }
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const finalExt = finalMime.includes('mp4') ? 'mp4' : ext;
      const blob = new Blob(chunks, { type: finalMime });
      const langSuffix = project.hasVoiceover ? `-${project.language}` : '';
      resolve({
        blob,
        filename: `${slugify(project.topic)}${langSuffix}-9x16.${finalExt}`,
        mimeType: finalMime,
      });
    };

    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        if (!finished && recorder.state !== 'inactive') {
          recorder.stop();
        }
      });
    }

    recorder.start(250);
    const startWall = performance.now();
    const totalDur = Math.max(1, project.totalDuration);

    const step = (now: number) => {
      if (finished || options.signal?.aborted) return;
      const elapsedSec = (now - startWall) / 1000;
      const clamped = Math.min(elapsedSec, totalDur);

      renderVideoFrame(ctx, project, clamped, loadedImages, {
        showCaptions: options.showCaptions,
      });
      options.onProgress(Math.min(99, Math.round((clamped / totalDur) * 100)));

      if (elapsedSec >= totalDur) {
        options.onProgress(100);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}
