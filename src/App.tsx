import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  Mic,
  RefreshCw,
  X,
} from 'lucide-react';
import { MediaVaultPanel } from './components/MediaVaultPanel';
import { ResearchPanel, type UploadedDoc } from './components/ResearchPanel';
import { VideoPlayer } from './components/VideoPlayer';
import { VideoSoundtrack } from './video/audioEngine';
import { exportVideoFile } from './video/exporter';
import { getActiveSceneAtTime } from './video/renderer';
import {
  API_ROUTES,
  APP_CONFIG,
  GEMINI_CONFIG,
  MEDIA_CONFIG,
} from './config';
import {
  DEFAULT_PROJECT,
  STOCK_FRAUD_MEDIA_ITEMS,
  STOCK_MARKET_FRAUDS_PROJECT,
  getCameraPreset,
  recalcSceneTimings,
  type LanguageMode,
  type MediaAssetItem,
  type VideoProject,
  type VideoScene,
  type VoiceChoice,
} from './video/scenes';

type WorkspaceTab = 'studio' | 'research' | 'media' | 'script';
type StageStatus = 'idle' | 'running' | 'done' | 'error';

interface PipelineState {
  active: boolean;
  research: StageStatus;
  media: StageStatus;
  voiceover: StageStatus;
  video: StageStatus;
  statusMessage: string;
}

const QUICK_TOPICS = APP_CONFIG.quickTopics;
const VOICE_OPTIONS = GEMINI_CONFIG.voiceOptions;
const LANGUAGE_OPTIONS = GEMINI_CONFIG.languageOptions;

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [project, setProject] = useState<VideoProject>(
    STOCK_MARKET_FRAUDS_PROJECT
  );
  const [mediaItems, setMediaItems] = useState<MediaAssetItem[]>(
    STOCK_FRAUD_MEDIA_ITEMS
  );

  // Pipeline inputs
  const [topicInput, setTopicInput] = useState(
    STOCK_MARKET_FRAUDS_PROJECT.topic
  );
  const [language, setLanguage] = useState<LanguageMode>(
    APP_CONFIG.defaultLanguage
  );
  const [voiceName, setVoiceName] = useState<VoiceChoice>(
    APP_CONFIG.defaultVoice
  );
  const [userNotes, setUserNotes] = useState('');
  const [uploadedDocs, setUploadedDocs] = useState<UploadedDoc[]>([]);

  const [pipeline, setPipeline] = useState<PipelineState>({
    active: false,
    research: 'done',
    media: 'done',
    voiceover: 'idle',
    video: 'idle',
    statusMessage: '',
  });
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [isVoiceRegenerating, setIsVoiceRegenerating] = useState(false);

  // Playback & media loading state
  const [loadedImages, setLoadedImages] = useState<
    Record<string, HTMLImageElement>
  >({});
  const [imagesReady, setImagesReady] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  // Export & interactive UI state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [selectedQuizIndex, setSelectedQuizIndex] = useState<number | null>(
    null
  );

  const timeRef = useRef(0);
  const projectRef = useRef<VideoProject>(project);
  const soundtrackRef = useRef<VideoSoundtrack | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const autoBootedRef = useRef(false);

  useEffect(() => {
    projectRef.current = project;
    soundtrackRef.current?.setScenes(project.scenes);
  }, [project]);

  // Initialize soundtrack engine once
  useEffect(() => {
    const engine = new VideoSoundtrack(() => timeRef.current);
    engine.setScenes(STOCK_MARKET_FRAUDS_PROJECT.scenes);
    soundtrackRef.current = engine;
    return () => {
      engine.dispose();
      soundtrackRef.current = null;
    };
  }, []);

  // Preload active project scene images whenever scene image URLs change
  const sceneImageKey = useMemo(
    () => project.scenes.map((s) => s.imageSrc).join('|'),
    [project.scenes]
  );

  useEffect(() => {
    let cancelled = false;
    const urls = Array.from(
      new Set(project.scenes.map((s) => s.imageSrc).filter(Boolean))
    );

    const fontsReady =
      typeof document !== 'undefined' && 'fonts' in document
        ? document.fonts.ready.catch(() => undefined)
        : Promise.resolve();

    const loaders = urls.map(
      (url) =>
        new Promise<[string, HTMLImageElement | null]>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve([url, img]);
          img.onerror = () => resolve([url, null]);
          img.src = url;
        })
    );

    void Promise.all([Promise.all(loaders), fontsReady]).then(([results]) => {
      if (cancelled) return;
      const nextMap: Record<string, HTMLImageElement> = {};
      for (const [url, img] of results) {
        if (img) nextMap[url] = img;
      }
      setLoadedImages((prev) => ({ ...prev, ...nextMap }));
      setImagesReady(true);
      setIsPlaying(true);
    });

    return () => {
      cancelled = true;
    };
  }, [sceneImageKey, project.scenes]);

  // 60fps playback clock
  useEffect(() => {
    if (!isPlaying) {
      soundtrackRef.current?.stop();
      return;
    }

    soundtrackRef.current?.start();
    let rafId = 0;
    let lastFrame = performance.now();

    const tick = (now: number) => {
      const deltaSec = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      const total = Math.max(1, projectRef.current.totalDuration);

      let next = timeRef.current + deltaSec;
      if (next >= total) {
        next = 0;
        soundtrackRef.current?.resetTrackers();
      }

      timeRef.current = next;
      setCurrentTime(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      const total = Math.max(1, projectRef.current.totalDuration);
      if (next && timeRef.current >= total - 0.05) {
        timeRef.current = 0;
        setCurrentTime(0);
        soundtrackRef.current?.resetTrackers();
      }
      return next;
    });
  }, []);

  const handleReplay = useCallback(() => {
    timeRef.current = 0;
    setCurrentTime(0);
    soundtrackRef.current?.resetTrackers();
    setIsPlaying(true);
  }, []);

  const handleSeek = useCallback((targetSeconds: number) => {
    const total = Math.max(1, projectRef.current.totalDuration);
    const clamped = Math.max(0, Math.min(total, targetSeconds));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    soundtrackRef.current?.resetTrackers();
  }, []);

  const handleJumpToChapter = useCallback(
    (startTime: number) => {
      handleSeek(startTime + 0.05);
      setIsPlaying(true);
    },
    [handleSeek]
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      soundtrackRef.current?.setMuted(nextMuted);
      return nextMuted;
    });
  }, []);

  const handleToggleCaptions = useCallback(() => {
    setShowCaptions((prev) => !prev);
  }, []);

  // Keyboard shortcuts when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      } else if (e.key === 'ArrowRight') {
        handleSeek(timeRef.current + 2);
      } else if (e.key === 'ArrowLeft') {
        handleSeek(timeRef.current - 2);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleToggleMute, handleSeek]);

  // Synthesize Hindi (Indian Accent) / selected language TTS for any set of scenes
  const synthesizeVoiceoverForProject = useCallback(
    async (
      targetProject: VideoProject,
      targetLanguage: LanguageMode,
      targetVoice: VoiceChoice
    ): Promise<VideoProject> => {
      const voResp = await fetch(API_ROUTES.voiceover, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: targetLanguage,
          voiceName: targetVoice,
          scenes: targetProject.scenes.map((s) => ({
            id: s.id,
            text: s.narrationScript,
          })),
        }),
      });

      const voData = (await voResp.json()) as {
        clips?: Array<{
          sceneId: string;
          audioUrl: string;
          durationSeconds: number;
        }>;
        error?: string;
      };

      if (!voResp.ok || !voData.clips) {
        throw new Error(voData.error || 'Voiceover generation failed.');
      }

      const clipMap = new Map(voData.clips.map((c) => [c.sceneId, c]));
      const durationsBySceneId: Record<string, number> = {};

      const scenesWithAudio = targetProject.scenes.map((scene) => {
        const clip = clipMap.get(scene.id);
        if (clip) {
          durationsBySceneId[scene.id] = clip.durationSeconds;
        }
        return {
          ...scene,
          audioUrl: clip?.audioUrl,
        };
      });

      // Load and decode real WAV buffers in browser AudioContext for exact duration sync
      const decoded = await soundtrackRef.current?.loadVoiceovers(scenesWithAudio);
      if (decoded) {
        for (const [sceneId, buf] of Object.entries(decoded)) {
          if (buf.duration > 1) {
            durationsBySceneId[sceneId] = Number(buf.duration.toFixed(2));
          }
        }
      }

      const { scenes: timedScenes, totalDuration } = recalcSceneTimings(
        scenesWithAudio,
        durationsBySceneId
      );

      return {
        ...targetProject,
        language: targetLanguage,
        voiceName: targetVoice,
        scenes: timedScenes,
        totalDuration,
        hasVoiceover: true,
      };
    },
    []
  );

  // Optional auto-run of Stage 3 (Hindi TTS) on startup, controlled via src/config.ts
  useEffect(() => {
    if (!APP_CONFIG.autoGenerateVoiceoverOnLoad) return;
    if (autoBootedRef.current) return;
    autoBootedRef.current = true;

    let cancelled = false;
    setPipeline({
      active: true,
      research: 'done',
      media: 'done',
      voiceover: 'running',
      video: 'idle',
      statusMessage:
        'Recording Hindi (Indian accent) voiceover for Stock Market Frauds...',
    });

    void synthesizeVoiceoverForProject(
      STOCK_MARKET_FRAUDS_PROJECT,
      APP_CONFIG.defaultLanguage,
      APP_CONFIG.defaultVoice
    )
      .then((voiced) => {
        if (cancelled) return;
        setProject(voiced);
        timeRef.current = 0;
        setCurrentTime(0);
        soundtrackRef.current?.setScenes(voiced.scenes);
        soundtrackRef.current?.resetTrackers();
        setIsPlaying(true);
        setPipeline({
          active: false,
          research: 'done',
          media: 'done',
          voiceover: 'done',
          video: 'done',
          statusMessage:
            'Stock Market Frauds video ready with Hindi (Indian accent) voiceover — tap Unmute to listen.',
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to synthesize Hindi voiceover automatically.';
        setPipelineError(message);
        setPipeline({
          active: false,
          research: 'done',
          media: 'done',
          voiceover: 'error',
          video: 'done',
          statusMessage:
            'Visual video ready. Click Add Hindi Voiceover to retry narration.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [synthesizeVoiceoverForProject]);

  // Full End-to-End Pipeline: Topic -> Web Research -> Media Collection -> Hindi Voiceover -> Interactive Video
  const handleRunPipeline = useCallback(
    async (overrideTopic?: string) => {
      const cleanTopic = (overrideTopic ?? topicInput).trim();
      if (!cleanTopic) {
        setPipelineError('Enter a topic first to run the video pipeline.');
        return;
      }

      setTopicInput(cleanTopic);
      setPipelineError(null);
      setExportError(null);
      setExportNotice(null);
      setSelectedQuizIndex(null);
      setIsPlaying(false);

      setPipeline({
        active: true,
        research: 'running',
        media: 'idle',
        voiceover: 'idle',
        video: 'idle',
        statusMessage: `Researching "${cleanTopic}" with live Google Search...`,
      });

      try {
        // STAGE 1: Web-Grounded Research + Structured Script
        const researchResp = await fetch(API_ROUTES.research, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: cleanTopic,
            language,
            notes: userNotes,
            uploadedDocs: uploadedDocs.map((d) => ({
              name: d.name,
              content: d.content,
            })),
          }),
        });

        const researchData = await researchResp.json();
        if (!researchResp.ok || !Array.isArray(researchData.scenes)) {
          throw new Error(
            researchData.error || 'Research stage failed to generate a video plan.'
          );
        }

        const rawScenes = researchData.scenes as Array<{
          id: string;
          chapterLabel: string;
          navLabel: string;
          indexLabel: string;
          headline: string;
          subline: string;
          metricCallout: string;
          narrationScript: string;
          captionLine1: string;
          captionLine2: string;
          mediaQuery: string;
          accentTone?: string;
        }>;

        const baseScenes: VideoScene[] = rawScenes
          .slice(0, MEDIA_CONFIG.maxScenesPerVideo)
          .map((s, idx, arr) => ({
          id: s.id || `scene-${idx}`,
          chapterLabel: s.chapterLabel || `Chapter ${idx + 1}`,
          navLabel: s.navLabel || s.chapterLabel,
          indexLabel: s.indexLabel || `0${idx} · Insight`,
          startTime: idx * 5.5,
          endTime: (idx + 1) * 5.5,
          imageSrc: '',
          imageAlt: s.chapterLabel,
          headline: s.headline,
          subline: s.subline,
          metricCallout: s.metricCallout || '',
          narrationScript: s.narrationScript,
          mediaQuery: s.mediaQuery || cleanTopic,
          accentTone: s.accentTone,
          captions: [
            { startOffset: 0.2, endOffset: 2.75, text: s.captionLine1 || '' },
            { startOffset: 2.75, endOffset: 5.3, text: s.captionLine2 || '' },
          ].filter((c) => c.text.trim().length > 0),
          camera: getCameraPreset(idx),
          isHook: idx === 0,
          isOutro: idx === arr.length - 1,
        }));

        // STAGE 2: Collect Real Photography Media
        setPipeline({
          active: true,
          research: 'done',
          media: 'running',
          voiceover: 'idle',
          video: 'idle',
          statusMessage: 'Collecting relevant photographs and visual media...',
        });

        let collectedMedia: MediaAssetItem[] = [];
        try {
          const mediaResp = await fetch(API_ROUTES.media, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              queries: baseScenes.map((s) => ({
                sceneId: s.id,
                query: s.mediaQuery,
              })),
            }),
          });
          if (mediaResp.ok) {
            const mediaData = (await mediaResp.json()) as {
              mediaItems?: Array<{
                sceneId: string;
                imageUrl: string;
                title: string;
                artist: string;
                license: string;
                pageUrl: string;
              }>;
            };
            const found = mediaData.mediaItems ?? [];
            const urlByScene = new Map(found.map((m) => [m.sceneId, m.imageUrl]));

            baseScenes.forEach((scene) => {
              const matched = urlByScene.get(scene.id);
              if (matched) {
                scene.imageSrc = matched;
              }
            });

            collectedMedia = found.map((m, idx) => ({
              id: `wiki-${Date.now()}-${idx}`,
              sceneId: m.sceneId,
              imageUrl: m.imageUrl,
              title: m.title,
              sourceLabel: m.artist || 'Wikimedia Commons',
              license: m.license,
              pageUrl: m.pageUrl,
              kind: 'wikimedia',
            }));
          }
        } catch {
          // Proceed gracefully with editorial motion-graphic frames if media search is slow
        }

        // Preserve any user-uploaded media in the Media Vault
        setMediaItems((prev) => [
          ...prev.filter((m) => m.kind === 'uploaded'),
          ...collectedMedia,
        ]);

        const { scenes: initialTimed, totalDuration: initialDur } =
          recalcSceneTimings(baseScenes);

        const draftProject: VideoProject = {
          id: `proj-${Date.now()}`,
          topic: cleanTopic,
          title: researchData.title || cleanTopic,
          subtitle: researchData.subtitle || '',
          seriesLabel: researchData.seriesLabel || cleanTopic,
          headlineMetric: researchData.headlineMetric || 'Key Takeaways',
          language,
          voiceName,
          researchSummary: researchData.researchSummary || '',
          verifiedFacts: Array.isArray(researchData.verifiedFacts)
            ? researchData.verifiedFacts
            : [],
          sources: Array.isArray(researchData.sources)
            ? researchData.sources
            : [],
          quiz: researchData.quiz || DEFAULT_PROJECT.quiz,
          socialCaption: researchData.socialCaption || cleanTopic,
          scenes: initialTimed,
          totalDuration: initialDur,
          hasVoiceover: false,
        };

        setProject(draftProject);

        // STAGE 3: Generate Hindi (Indian Accent) Voiceover via Gemini 3.8 TTS
        setPipeline({
          active: true,
          research: 'done',
          media: 'done',
          voiceover: 'running',
          video: 'idle',
          statusMessage:
            language === 'hindi'
              ? 'Recording Hindi (Indian accent) studio voiceover...'
              : 'Recording Indian accent studio voiceover...',
        });

        const voicedProject = await synthesizeVoiceoverForProject(
          draftProject,
          language,
          voiceName
        );

        // STAGE 4: Assemble & Start Playing Interactive Video with Sound On!
        setProject(voicedProject);
        timeRef.current = 0;
        setCurrentTime(0);
        soundtrackRef.current?.setScenes(voicedProject.scenes);
        soundtrackRef.current?.resetTrackers();
        soundtrackRef.current?.setMuted(false);
        setIsMuted(false);
        setActiveTab('studio');
        setIsPlaying(true);

        setPipeline({
          active: false,
          research: 'done',
          media: 'done',
          voiceover: 'done',
          video: 'done',
          statusMessage: 'Video ready with synchronized voiceover.',
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Pipeline failed unexpectedly. Please try again.';
        setPipelineError(message);
        setPipeline((prev) => ({
          ...prev,
          active: false,
          research: prev.research === 'running' ? 'error' : prev.research,
          media: prev.media === 'running' ? 'error' : prev.media,
          voiceover: prev.voiceover === 'running' ? 'error' : prev.voiceover,
          video: prev.video === 'running' ? 'error' : prev.video,
          statusMessage: '',
        }));
      }
    },
    [
      language,
      synthesizeVoiceoverForProject,
      topicInput,
      uploadedDocs,
      userNotes,
      voiceName,
    ]
  );

  // Add or re-record Hindi voiceover for the current project (works on default Money-Saving Hacks video too!)
  const handleGenerateVoiceoverOnly = useCallback(async () => {
    if (isVoiceRegenerating || pipeline.active) return;
    setPipelineError(null);
    setIsVoiceRegenerating(true);
    setIsPlaying(false);

    try {
      const updated = await synthesizeVoiceoverForProject(
        project,
        language,
        voiceName
      );
      setProject(updated);
      timeRef.current = 0;
      setCurrentTime(0);
      soundtrackRef.current?.setScenes(updated.scenes);
      soundtrackRef.current?.resetTrackers();
      soundtrackRef.current?.setMuted(false);
      setIsMuted(false);
      setIsPlaying(true);
    } catch (err) {
      setPipelineError(
        err instanceof Error ? err.message : 'Unable to generate voiceover.'
      );
    } finally {
      setIsVoiceRegenerating(false);
    }
  }, [
    isVoiceRegenerating,
    language,
    pipeline.active,
    project,
    synthesizeVoiceoverForProject,
    voiceName,
  ]);

  const handleAssignMedia = useCallback((sceneId: string, imageUrl: string) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === sceneId ? { ...s, imageSrc: imageUrl } : s
      ),
    }));
  }, []);

  const handleUploadImages = useCallback((added: MediaAssetItem[]) => {
    setMediaItems((prev) => [...added, ...prev]);
  }, []);

  const handleUpdateSceneField = useCallback(
    (
      sceneId: string,
      field: 'headline' | 'subline' | 'narrationScript',
      value: string
    ) => {
      setProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === sceneId ? { ...s, [field]: value } : s
        ),
      }));
    },
    []
  );

  const handleDownloadVideo = useCallback(async () => {
    if (isExporting || !imagesReady) return;

    setExportError(null);
    setExportNotice(null);
    setIsExporting(true);
    setExportProgress(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportVideoFile(project, loadedImages, {
        showCaptions,
        onProgress: (pct) => setExportProgress(pct),
        signal: controller.signal,
      });

      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

      setExportNotice(`Saved ${result.filename}`);
      window.setTimeout(() => setExportNotice(null), 5000);
    } catch (err) {
      if (!controller.signal.aborted) {
        setExportError(
          err instanceof Error ? err.message : 'Unable to export video.'
        );
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  }, [imagesReady, isExporting, loadedImages, project, showCaptions]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const handleCopyCaption = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(project.socialCaption);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2400);
    } catch {
      setExportError('Clipboard access was blocked in this browser.');
    }
  }, [project.socialCaption]);

  const activeScene = useMemo(
    () =>
      getActiveSceneAtTime(project.scenes, project.totalDuration, currentTime)
        .scene,
    [project.scenes, project.totalDuration, currentTime]
  );

  const coreChapters = useMemo(
    () => project.scenes.filter((s) => !s.isHook && !s.isOutro),
    [project.scenes]
  );

  const languageLabel =
    LANGUAGE_OPTIONS.find((l) => l.value === project.language)?.label ??
    'Hindi (Indian Accent)';

  const stageSteps: Array<{ key: keyof PipelineState; label: string; status: StageStatus }> = [
    { key: 'research', label: '01. Web Research', status: pipeline.research },
    { key: 'media', label: '02. Collect Media', status: pipeline.media },
    { key: 'voiceover', label: '03. Hindi Voiceover', status: pipeline.voiceover },
    { key: 'video', label: '04. Interactive Video', status: pipeline.video },
  ];

  const showPipelineRail =
    pipeline.active ||
    pipeline.research !== 'idle' ||
    pipeline.video === 'done';

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F3F5F7] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-[#1A2029]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('studio');
              handleReplay();
            }}
            className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#F3F5F7] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 rounded"
          >
            PennyReel
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
          <nav
            aria-label="Workspace sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9BA6B6]"
          >
            {(
              [
                ['studio', 'Studio'],
                ['research', 'Research'],
                ['media', 'Media'],
                ['script', 'Script'],
              ] as Array<[WorkspaceTab, string]>
            ).map(([tabKey, label]) => {
              const isActive = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`py-1 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 rounded ${
                    isActive
                      ? 'text-[#F3F5F7] underline underline-offset-8 decoration-emerald-500 decoration-2'
                      : 'hover:text-[#F3F5F7]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={isExporting ? handleCancelExport : handleDownloadVideo}
              disabled={!imagesReady || pipeline.active}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-300 ${
                isExporting
                  ? 'bg-[#18202A] text-[#F3F5F7] border border-[#2A3442] hover:bg-[#1F2936]'
                  : 'bg-emerald-500 text-[#06120D] hover:bg-emerald-400'
              }`}
            >
              {isExporting ? (
                <>
                  <X className="w-4 h-4 shrink-0" />
                  <span className="font-mono tabular-nums">
                    Exporting {exportProgress}%
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download Video</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Topic-to-Video Pipeline Command Bar */}
      <section
        aria-label="Topic to video pipeline"
        className="w-full border-b border-[#161B24] bg-[#0D1016]"
      >
        <div className="max-w-[1280px] mx-auto px-6 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunPipeline();
            }}
            className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3"
          >
            <div className="flex-1 min-w-0">
              <label htmlFor="topic-input" className="sr-only">
                Video topic
              </label>
              <input
                id="topic-input"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                disabled={pipeline.active}
                placeholder="Enter any topic to research and turn into a Hindi 9:16 video..."
                className="w-full h-11 px-4 rounded-xl bg-[#090B0E] border border-[#232B37] text-sm text-[#F3F5F7] placeholder:text-[#6B778B] focus:outline-none focus:border-emerald-500 transition-colors disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <label htmlFor="lang-select" className="sr-only">
                Voiceover language
              </label>
              <select
                id="lang-select"
                value={language}
                disabled={pipeline.active}
                onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                className="h-11 px-3 rounded-xl bg-[#090B0E] border border-[#232B37] text-xs font-medium text-[#E2E8F0] focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-60"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label htmlFor="voice-select" className="sr-only">
                Narrator voice
              </label>
              <select
                id="voice-select"
                value={voiceName}
                disabled={pipeline.active}
                onChange={(e) => setVoiceName(e.target.value as VoiceChoice)}
                className="h-11 px-3 rounded-xl bg-[#090B0E] border border-[#232B37] text-xs font-medium text-[#E2E8F0] focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-60"
              >
                {VOICE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={pipeline.active}
                className="h-11 inline-flex items-center justify-center gap-2 px-5 rounded-xl text-sm font-semibold bg-[#F3F5F7] text-[#090B0E] hover:bg-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                {pipeline.active ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Running Pipeline</span>
                  </>
                ) : (
                  <>
                    <span>Generate Video</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick Topic Suggestions & Mobile Tab Switcher */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#8894A8]">
              <span>Try:</span>
              {QUICK_TOPICS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={pipeline.active}
                  onClick={() => void handleRunPipeline(suggestion)}
                  className="text-[#B8C2D1] hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {/* Mobile workspace tabs */}
            <div className="flex md:hidden items-center gap-1 p-1 rounded-lg bg-[#121720]">
              {(
                [
                  ['studio', 'Studio'],
                  ['research', 'Research'],
                  ['media', 'Media'],
                  ['script', 'Script'],
                ] as Array<[WorkspaceTab, string]>
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setActiveTab(tabKey)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tabKey
                      ? 'bg-[#1E2633] text-white'
                      : 'text-[#8F9BAE]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Live 4-Stage Pipeline Progress Rail */}
          {showPipelineRail && (
            <div className="mt-4 pt-3.5 border-t border-[#1A212C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-x-6 gap-y-2">
                {stageSteps.map((step) => (
                  <div
                    key={step.key}
                    className="flex items-center gap-2 text-xs whitespace-nowrap"
                  >
                    <span
                      className={
                        step.status === 'done'
                          ? 'text-emerald-400 font-medium'
                          : step.status === 'running'
                            ? 'text-[#F3F5F7] font-semibold'
                            : step.status === 'error'
                              ? 'text-red-400 font-medium'
                              : 'text-[#667285]'
                      }
                    >
                      {step.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#7C889B]">
                      {step.status === 'done'
                        ? 'Done'
                        : step.status === 'running'
                          ? 'Running'
                          : step.status === 'error'
                            ? 'Failed'
                            : 'Queued'}
                    </span>
                  </div>
                ))}
              </div>
              {pipeline.statusMessage && (
                <p className="text-xs text-[#A3AEBE] truncate">
                  {pipeline.statusMessage}
                </p>
              )}
            </div>
          )}

          {pipelineError && (
            <div
              role="alert"
              className="mt-3 px-4 py-2.5 rounded-xl bg-red-950/40 border border-red-900/60 flex items-center justify-between gap-4 text-xs text-red-200"
            >
              <span>{pipelineError}</span>
              <button
                type="button"
                onClick={() => setPipelineError(null)}
                aria-label="Dismiss error"
                className="text-red-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Stage */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 py-8 lg:py-10">
        {activeTab === 'studio' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Dominant Focal Anchor: The 9:16 Vertical Video */}
            <section
              aria-label="Vertical video player"
              className="lg:col-span-5 flex justify-center lg:sticky lg:top-8"
            >
              <VideoPlayer
                project={project}
                currentTime={currentTime}
                isPlaying={isPlaying}
                isMuted={isMuted}
                showCaptions={showCaptions}
                imagesReady={imagesReady}
                loadedImages={loadedImages}
                onTogglePlay={handleTogglePlay}
                onReplay={handleReplay}
                onSeek={handleSeek}
                onToggleMute={handleToggleMute}
                onToggleCaptions={handleToggleCaptions}
              />
            </section>

            {/* Right Interactive Companion Column */}
            <section
              aria-label="Video chapters, voiceover, and interactive engagement"
              className="lg:col-span-7 flex flex-col gap-7"
            >
              <div>
                {/* Quiet unboxed metadata line */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[#8F9BAE]">
                  <span>9:16 Vertical</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestamp(project.totalDuration)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {project.hasVoiceover
                      ? `${languageLabel} Voiceover`
                      : 'Instrumental Preview'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">
                    {project.headlineMetric}
                  </span>
                </div>

                <h1 className="mt-2.5 text-3xl sm:text-4xl font-semibold tracking-tight text-[#F3F5F7] leading-[1.12] [text-wrap:balance]">
                  {project.title}
                </h1>

                <p className="mt-2.5 text-[15px] leading-relaxed text-[#A3AEBE] max-w-[58ch]">
                  {project.subtitle}
                </p>

                {/* Voiceover Action Strip */}
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isVoiceRegenerating || pipeline.active}
                    onClick={() => void handleGenerateVoiceoverOnly()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#F3F5F7] bg-[#141A23] border border-[#273242] hover:bg-[#1B2330] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    {isVoiceRegenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />
                        <span>Recording Voiceover...</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          {project.hasVoiceover
                            ? 'Re-record Voiceover'
                            : 'Add Hindi Voiceover (Indian Accent)'}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-[#C5CFDC] bg-[#10141B] border border-[#1E2530] hover:bg-[#161C26] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    {copiedCaption ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Caption Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy Caption</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('research')}
                    className="text-xs font-medium text-[#9BA6B6] hover:text-[#F3F5F7] underline underline-offset-4 decoration-[#2D3748] px-1 py-2 cursor-pointer whitespace-nowrap"
                  >
                    Research ({project.sources.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('media')}
                    className="text-xs font-medium text-[#9BA6B6] hover:text-[#F3F5F7] underline underline-offset-4 decoration-[#2D3748] px-1 py-2 cursor-pointer whitespace-nowrap"
                  >
                    Media ({mediaItems.length})
                  </button>
                </div>

                {/* Inline Export Progress / Alerts */}
                {isExporting && (
                  <div
                    role="status"
                    className="mt-4 px-4 py-3 rounded-xl bg-[#121720] border border-[#222B38]"
                  >
                    <div className="flex items-center justify-between text-xs text-[#D3DBE6]">
                      <span>
                        Rendering 9:16 video with{' '}
                        {project.hasVoiceover
                          ? `${languageLabel} voiceover`
                          : 'soundtrack'}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-400">
                        {exportProgress}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-[#1E2632] overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-transform duration-150 origin-left"
                        style={{
                          transform: `scaleX(${Math.max(0.02, exportProgress / 100)})`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {exportNotice && (
                  <p
                    role="status"
                    className="mt-3 text-xs font-medium text-emerald-400"
                  >
                    {exportNotice} — ready to share on Shorts, Reels, or TikTok.
                  </p>
                )}

                {exportError && (
                  <p
                    role="alert"
                    className="mt-3 text-xs font-medium text-red-400"
                  >
                    {exportError}
                  </p>
                )}
              </div>

              {/* Interactive Numbered Chapters */}
              <div>
                <div className="flex items-baseline justify-between mb-2">
                  <h2 className="text-sm font-semibold text-[#F3F5F7]">
                    Chapters & Narration Timeline
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('script')}
                    className="text-xs text-[#8F9BAE] hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    Edit script
                  </button>
                </div>

                <div className="border-t border-[#1C222B]">
                  {coreChapters.map((chapter, idx) => {
                    const isActive = activeScene.id === chapter.id;
                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => handleJumpToChapter(chapter.startTime)}
                        className={`w-full text-left py-3.5 px-3 -mx-3 rounded-xl border-b border-[#1C222B] transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                          isActive ? 'bg-[#131922]' : 'hover:bg-[#10141C]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-4">
                          <div className="flex items-baseline gap-3 min-w-0">
                            <span className="text-xs font-mono tabular-nums text-[#7C889B] shrink-0">
                              0{idx + 1}.
                            </span>
                            <span
                              className={`text-sm font-semibold truncate ${
                                isActive ? 'text-white' : 'text-[#DCE2EB]'
                              }`}
                            >
                              {chapter.chapterLabel}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
                            <span className="text-xs text-[#7C889B]">
                              {formatTimestamp(chapter.startTime)}
                            </span>
                            {chapter.metricCallout && (
                              <span className="text-xs font-semibold text-emerald-400">
                                {chapter.metricCallout}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 pl-7 text-xs leading-relaxed text-[#9AA6B8]">
                          {chapter.narrationScript}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Viewer Engagement Quiz */}
              {project.quiz && project.quiz.options.length > 0 && (
                <div className="p-5 rounded-2xl bg-[#10141B] border border-[#1E2530]">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs font-mono text-emerald-400">
                      Interactive Check
                    </span>
                    {selectedQuizIndex !== null && (
                      <button
                        type="button"
                        onClick={() => setSelectedQuizIndex(null)}
                        className="text-xs text-[#8F9BAE] hover:text-[#F3F5F7] cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[#F3F5F7]">
                    {project.quiz.question}
                  </p>

                  <div className="mt-3 space-y-2">
                    {project.quiz.options.map((opt, idx) => {
                      const picked = selectedQuizIndex === idx;
                      const isCorrect = idx === project.quiz.correctIndex;
                      const revealed = selectedQuizIndex !== null;

                      let stateClass =
                        'bg-[#0A0D12] border-[#202834] text-[#D6DEE9] hover:border-[#344154]';
                      if (revealed && isCorrect) {
                        stateClass =
                          'bg-emerald-950/40 border-emerald-500/60 text-emerald-200';
                      } else if (revealed && picked && !isCorrect) {
                        stateClass =
                          'bg-red-950/35 border-red-500/60 text-red-200';
                      }

                      return (
                        <button
                          key={`${opt}-${idx}`}
                          type="button"
                          onClick={() => setSelectedQuizIndex(idx)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 ${stateClass}`}
                        >
                          <span>{opt}</span>
                          {revealed && isCorrect && (
                            <span className="font-mono text-[11px] text-emerald-400 shrink-0">
                              Correct
                            </span>
                          )}
                          {revealed && picked && !isCorrect && (
                            <span className="font-mono text-[11px] text-red-400 shrink-0">
                              Incorrect
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedQuizIndex !== null && (
                    <p className="mt-3 text-xs leading-relaxed text-[#A3AEBE]">
                      {project.quiz.explanation}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'research' && (
          <ResearchPanel
            project={project}
            userNotes={userNotes}
            uploadedDocs={uploadedDocs}
            onChangeNotes={setUserNotes}
            onAddDocs={(docs) => setUploadedDocs((prev) => [...prev, ...docs])}
            onRemoveDoc={(id) =>
              setUploadedDocs((prev) => prev.filter((d) => d.id !== id))
            }
          />
        )}

        {activeTab === 'media' && (
          <MediaVaultPanel
            scenes={project.scenes}
            mediaItems={mediaItems}
            onAssignMedia={handleAssignMedia}
            onUploadImages={handleUploadImages}
          />
        )}

        {activeTab === 'script' && (
          <div className="w-full space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-[#8F9BAE]">
                  Scene Script & Voiceover Editor · {languageLabel}
                </p>
                <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#F3F5F7]">
                  Narration & On-Screen Copy
                </h2>
                <p className="mt-1.5 text-sm text-[#A3AEBE]">
                  Edit any scene’s headline or spoken Hindi script, then
                  re-record the voiceover to update timing automatically.
                </p>
              </div>

              <button
                type="button"
                disabled={isVoiceRegenerating || pipeline.active}
                onClick={() => void handleGenerateVoiceoverOnly()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 text-[#06120D] hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {isVoiceRegenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Recording Audio...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>Re-record Voiceover</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {project.scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className="p-5 rounded-2xl bg-[#10141B] border border-[#1E2530] space-y-3.5"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs font-mono text-[#8F9BAE]">
                      {idx === 0
                        ? 'Hook'
                        : idx === project.scenes.length - 1
                          ? 'Outro'
                          : `0${idx}. ${scene.chapterLabel}`}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-emerald-400">
                      {formatTimestamp(scene.startTime)} –{' '}
                      {formatTimestamp(scene.endTime)}
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor={`head-${scene.id}`}
                      className="block text-xs text-[#9BA6B6] mb-1"
                    >
                      On-screen headline
                    </label>
                    <input
                      id={`head-${scene.id}`}
                      type="text"
                      value={scene.headline}
                      onChange={(e) =>
                        handleUpdateSceneField(
                          scene.id,
                          'headline',
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg bg-[#090B0E] border border-[#232B37] px-3 py-2 text-sm text-[#F3F5F7] focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`narration-${scene.id}`}
                      className="block text-xs text-[#9BA6B6] mb-1"
                    >
                      Spoken voiceover narration ({languageLabel})
                    </label>
                    <textarea
                      id={`narration-${scene.id}`}
                      rows={3}
                      value={scene.narrationScript}
                      onChange={(e) =>
                        handleUpdateSceneField(
                          scene.id,
                          'narrationScript',
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg bg-[#090B0E] border border-[#232B37] px-3 py-2 text-sm text-[#F3F5F7] focus:outline-none focus:border-emerald-500 resize-y"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
