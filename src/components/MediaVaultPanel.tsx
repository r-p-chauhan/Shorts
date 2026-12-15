import React, { useRef } from 'react';
import { Image as ImageIcon, Upload } from 'lucide-react';
import { MEDIA_CONFIG } from '../config';
import type { MediaAssetItem, VideoScene } from '../video/scenes';

interface MediaVaultPanelProps {
  scenes: VideoScene[];
  mediaItems: MediaAssetItem[];
  onAssignMedia: (sceneId: string, imageUrl: string) => void;
  onUploadImages: (items: MediaAssetItem[]) => void;
}

export const MediaVaultPanel: React.FC<MediaVaultPanelProps> = ({
  scenes,
  mediaItems,
  onAssignMedia,
  onUploadImages,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(
      0,
      MEDIA_CONFIG.maxUploadedImages
    );
    if (files.length === 0) return;

    const added: MediaAssetItem[] = [];
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const objectUrl = URL.createObjectURL(file);
      added.push({
        id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sceneId: null,
        imageUrl: objectUrl,
        title: file.name,
        sourceLabel: 'Uploaded Media',
        kind: 'uploaded',
      });
    }

    if (added.length > 0) {
      onUploadImages(added);
    }
    e.target.value = '';
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8F9BAE]">
            Collected Visual Assets · {mediaItems.length} Files
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#F3F5F7]">
            Media & Scene Visuals
          </h2>
          <p className="mt-1.5 text-sm text-[#A3AEBE]">
            Photos gathered automatically during research or uploaded from your
            device. Assign any image to a scene to update the video immediately.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-[#F3F5F7] bg-[#141A23] border border-[#26303F] hover:bg-[#1B2330] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Upload Images</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            onChange={handleImageUpload}
            className="hidden"
          />
        </div>
      </div>

      {mediaItems.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#10141B] border border-[#1E2530] text-center">
          <ImageIcon className="w-8 h-8 text-[#667285] mx-auto" />
          <p className="mt-3 text-sm font-medium text-[#DCE2EB]">
            No collected images yet
          </p>
          <p className="mt-1 text-xs text-[#8F9BAE]">
            Run the pipeline on a topic or upload your own photographs to assign
            visuals to each scene.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {mediaItems.map((item) => {
            const assignedScene = scenes.find(
              (s) => s.imageSrc === item.imageUrl
            );
            return (
              <div
                key={item.id}
                className="rounded-xl overflow-hidden bg-[#10141B] border border-[#1E2530] flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-[#0B0E13] overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#F3F5F7] truncate">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs text-[#8F9BAE] truncate">
                      {item.sourceLabel}
                      {item.license ? ` · ${item.license}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1B222C]">
                    <label
                      htmlFor={`assign-${item.id}`}
                      className="text-xs text-[#8F9BAE] whitespace-nowrap"
                    >
                      Scene
                    </label>
                    <select
                      id={`assign-${item.id}`}
                      value={assignedScene?.id ?? ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          onAssignMedia(e.target.value, item.imageUrl);
                        }
                      }}
                      className="max-w-[190px] rounded-lg bg-[#090B0E] border border-[#242D3B] px-2.5 py-1.5 text-xs text-[#F3F5F7] focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {scenes.map((scene, idx) => (
                        <option key={scene.id} value={scene.id}>
                          {idx === 0
                            ? 'Hook'
                            : idx === scenes.length - 1
                              ? 'Outro'
                              : `0${idx}. ${scene.chapterLabel}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
