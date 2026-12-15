import React, { useEffect, useRef } from 'react';
import {
  Captions,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { renderVideoFrame } from '../video/renderer';
import {
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type VideoProject,
} from '../video/scenes';

interface VideoPlayerProps {
  project: VideoProject;
  currentTime: number;
  isPlaying: boolean;
  isMuted: boolean;
  showCaptions: boolean;
  imagesReady: boolean;
  loadedImages: Record<string, HTMLImageElement>;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSeek: (timeSeconds: number) => void;
  onToggleMute: () => void;
  onToggleCaptions: () => void;
}

function formatTime(seconds: number, maxDuration: number): string {
  const clamped = Math.max(0, Math.min(maxDuration, seconds));
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  project,
  currentTime,
  isPlaying,
  isMuted,
  showCaptions,
  imagesReady,
  loadedImages,
  onTogglePlay,
  onReplay,
  onSeek,
  onToggleMute,
  onToggleCaptions,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const totalDuration = Math.max(1, project.totalDuration);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderVideoFrame(ctx, project, currentTime, loadedImages, { showCaptions });
  }, [project, currentTime, loadedImages, imagesReady, showCaptions]);

  const progressPercent = Math.min(100, (currentTime / totalDuration) * 100);

  return (
    <div className="flex flex-col items-center w-full">
      {/* 9:16 Vertical Cinema Monitor */}
      <div className="relative w-full max-w-[376px] sm:max-w-[390px] aspect-[9/16] max-h-[68vh] rounded-2xl overflow-hidden bg-[#10141B] border border-[#222933] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)]">
        <canvas
          ref={canvasRef}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          onClick={onTogglePlay}
          aria-label={`${project.title} vertical video`}
          className="w-full h-full object-cover block cursor-pointer select-none"
        />

        {!imagesReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0D1016]/90">
            <span className="text-sm text-[#9BA6B6] font-medium">
              Loading video scenes...
            </span>
          </div>
        )}

        {imagesReady && !isPlaying && (
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={
              currentTime >= totalDuration - 0.05 ? 'Replay video' : 'Play video'
            }
            className="absolute inset-0 flex items-center justify-center bg-black/25 transition-opacity duration-150 hover:bg-black/35 focus-visible:outline-none"
          >
            <span className="flex items-center justify-center w-16 h-16 rounded-full bg-[#090B0E]/85 border border-white/20 text-white transition-transform duration-150 hover:scale-105">
              {currentTime >= totalDuration - 0.05 ? (
                <RotateCcw className="w-6 h-6" />
              ) : (
                <Play className="w-7 h-7 ml-0.5 fill-current" />
              )}
            </span>
          </button>
        )}

        {imagesReady && isPlaying && isMuted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
            }}
            className="absolute top-14 right-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B0E]/85 border border-white/15 text-xs font-medium text-[#F3F5F7] hover:bg-[#131820] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <VolumeX className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              {project.hasVoiceover ? 'Unmute Hindi voice' : 'Unmute audio'}
            </span>
          </button>
        )}
      </div>

      {/* Transport & Scrubber Bar */}
      <div className="w-full max-w-[376px] sm:max-w-[390px] mt-3.5">
        <div className="relative flex items-center h-6">
          <div className="relative w-full h-1.5 rounded-full bg-[#1E242E] overflow-hidden pointer-events-none">
            <div
              className="h-full bg-emerald-500 rounded-full"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 pointer-events-none">
            {project.scenes.slice(1).map((scene) => (
              <span
                key={scene.id}
                style={{ left: `${(scene.startTime / totalDuration) * 100}%` }}
                className="absolute top-1/2 -translate-y-1/2 w-[2px] h-2.5 bg-[#090B0E]"
              />
            ))}
          </div>

          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.05}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-2 mt-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#F3F5F7] hover:bg-[#151A22] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={onReplay}
              aria-label="Restart from beginning"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#9BA6B6] hover:text-[#F3F5F7] hover:bg-[#151A22] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <span className="ml-1 text-xs font-mono tabular-nums text-[#9BA6B6] select-none whitespace-nowrap">
              {formatTime(currentTime, totalDuration)} /{' '}
              {formatTime(totalDuration, totalDuration)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCaptions}
              aria-label={showCaptions ? 'Hide captions' : 'Show captions'}
              aria-pressed={showCaptions}
              className={`inline-flex items-center gap-1.5 h-10 px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                showCaptions
                  ? 'text-[#F3F5F7] bg-[#151A22]'
                  : 'text-[#8490A3] hover:text-[#F3F5F7] hover:bg-[#151A22]'
              }`}
            >
              <Captions className="w-4 h-4 shrink-0" />
              <span>Captions</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              aria-pressed={!isMuted}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#9BA6B6] hover:text-[#F3F5F7] hover:bg-[#151A22] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
