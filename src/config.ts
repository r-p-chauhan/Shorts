/**
 * Centralized application configuration for PennyReel Studio.
 *
 * All non-secret settings (AI model IDs, TTS voices, video dimensions,
 * export quality, media proxy allowlists, cache bounds, and UI presets)
 * live here. Private credentials such as GEMINI_API_KEY are NEVER stored
 * in this file — they are read exclusively on the server via process.env.
 */

export type LanguageMode = 'hindi' | 'hinglish' | 'english';
export type VoiceChoice = 'Puck' | 'Kore' | 'Charon' | 'Zephyr';

export const APP_CONFIG = {
  name: 'PennyReel',
  fullTitle: 'PennyReel — Topic-to-Video Studio',
  defaultPort: 3000,
  defaultLanguage: 'hindi' as LanguageMode,
  defaultVoice: 'Kore' as VoiceChoice,
  /**
   * When false, the studio does not fire TTS API calls automatically on page load,
   * avoiding unexpected free-tier rate limits. Users can trigger voiceover anytime
   * via "Add Hindi Voiceover" or "Generate Video".
   */
  autoGenerateVoiceoverOnLoad: false,
  quickTopics: [
    'Stock market frauds',
    'Money-saving hacks',
    'UPI payment safety tips',
    'How SIP compounding works',
  ],
} as const;

export const GEMINI_CONFIG = {
  researchModel: 'gemini-4-hydrogen',
  ttsModel: 'gemini-3.8-flash-lite-tts',
  ttsApiVersion: 'v1beta',
  userAgent: 'aistudio-build',
  ttsBatchSize: 2,
  ttsMaxRetries: 2,
  ttsRetryDelayMs: 650,
  allowedVoices: ['Puck', 'Kore', 'Charon', 'Zephyr'] as readonly VoiceChoice[],
  voiceOptions: [
    { value: 'Kore' as VoiceChoice, label: 'Ananya · Warm' },
    { value: 'Puck' as VoiceChoice, label: 'Aarav · Energetic' },
    { value: 'Charon' as VoiceChoice, label: 'Kabir · Deep' },
    { value: 'Zephyr' as VoiceChoice, label: 'Meera · Friendly' },
  ],
  languageOptions: [
    { value: 'hindi' as LanguageMode, label: 'Hindi (Indian Accent)' },
    { value: 'hinglish' as LanguageMode, label: 'Hinglish (Indian)' },
    { value: 'english' as LanguageMode, label: 'English (Indian Accent)' },
  ],
  voiceStylePrompts: {
    hindi:
      'Warm, confident Indian narrator speaking fluent, natural Hindi in an authentic Indian accent, crisp studio microphone quality, engaging short-form YouTube Shorts and Reels pacing',
    hinglish:
      'Energetic, relatable young Indian creator speaking conversational Hinglish in an authentic Indian accent, crisp studio voiceover clarity, lively short-form video rhythm',
    english:
      'Warm, articulate Indian narrator speaking clear English with a natural Indian accent, polished studio documentary quality, engaging vertical short pacing',
  } as Record<LanguageMode, string>,
} as const;

export const VIDEO_CONFIG = {
  width: 720,
  height: 1280,
  fps: 30,
  transitionDurationSec: 0.45,
  exportBitrateBps: 4_500_000,
  defaultSceneDurationSec: 5.5,
  minSceneDurationSec: 3.8,
  maxSceneDurationSec: 18,
  voicePaddingSec: 0.45,
  beatLengthSec: 0.6, // 100 BPM background pulse
  masterGain: 0.9,
  exportMasterGain: 0.92,
  musicGainWithVoice: 0.24,
  musicGainSolo: 0.75,
  exportMimeCandidates: [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ],
} as const;

export const MEDIA_CONFIG = {
  wikimediaApiEndpoint: 'https://commons.wikimedia.org/w/api.php',
  allowedImageProxyHosts: ['upload.wikimedia.org'] as readonly string[],
  allowedImageMimes: ['image/jpeg', 'image/png', 'image/webp'] as readonly string[],
  minImageDimensionPx: 480,
  maxSearchThumbWidthPx: 1080,
  searchTimeoutMs: 9000,
  proxyTimeoutMs: 12000,
  proxyUserAgent: 'PennyReelStudio/1.0 (Open Source Video Pipeline)',
  maxUploadBodyLimit: '20mb',
  maxAudioCacheEntries: 48,
  maxImageCacheEntries: 60,
  maxUploadedDocs: 5,
  maxUploadedImages: 8,
  maxDocSizeBytes: 1_000_000,
  maxDocSnippetChars: 3000,
  maxUserNotesChars: 5000,
  maxResearchSources: 8,
  maxScenesPerVideo: 6,
} as const;

export const API_ROUTES = {
  research: '/api/pipeline/research',
  media: '/api/pipeline/media',
  mediaProxy: '/api/media/proxy',
  voiceover: '/api/pipeline/voiceover',
  audio: '/api/audio',
} as const;
