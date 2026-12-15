import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  API_ROUTES,
  APP_CONFIG,
  GEMINI_CONFIG,
  MEDIA_CONFIG,
  VIDEO_CONFIG,
  type LanguageMode,
  type VoiceChoice,
} from './src/config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || APP_CONFIG.defaultPort;

// Shared server-side Gemini clients (API key comes strictly from process.env)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': GEMINI_CONFIG.userAgent,
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: GEMINI_CONFIG.ttsApiVersion,
  httpOptions: {
    headers: {
      'User-Agent': GEMINI_CONFIG.userAgent,
    },
  },
});

// Bounded in-memory caches for active session WAV voiceovers & proxied media
const audioCache = new Map<string, { buffer: Buffer; createdAt: number }>();
const imageCache = new Map<
  string,
  { buffer: Buffer; contentType: string; createdAt: number }
>();

function putAudioCache(id: string, buffer: Buffer) {
  if (audioCache.size >= MEDIA_CONFIG.maxAudioCacheEntries) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(id, { buffer, createdAt: Date.now() });
}

function putImageCache(url: string, buffer: Buffer, contentType: string) {
  if (imageCache.size >= MEDIA_CONFIG.maxImageCacheEntries) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey) imageCache.delete(oldestKey);
  }
  imageCache.set(url, { buffer, contentType, createdAt: Date.now() });
}

function isAllowedProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      MEDIA_CONFIG.allowedImageProxyHosts.includes(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function parseWavDurationSeconds(wavBuffer: Buffer): number {
  const minDur = 2.5;
  const maxDur = VIDEO_CONFIG.maxSceneDurationSec;
  try {
    if (
      wavBuffer.length > 44 &&
      wavBuffer.toString('ascii', 0, 4) === 'RIFF' &&
      wavBuffer.toString('ascii', 8, 12) === 'WAVE'
    ) {
      const byteRate = wavBuffer.readUInt32LE(28);
      if (byteRate > 0) {
        let offset = 12;
        while (offset + 8 <= wavBuffer.length) {
          const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
          const chunkSize = wavBuffer.readUInt32LE(offset + 4);
          if (chunkId === 'data') {
            const actualBytes = Math.min(chunkSize, wavBuffer.length - (offset + 8));
            return Math.max(minDur, Math.min(maxDur, actualBytes / byteRate));
          }
          offset += 8 + chunkSize + (chunkSize % 2);
        }
        return Math.max(minDur, Math.min(maxDur, (wavBuffer.length - 44) / byteRate));
      }
    }
  } catch {
    // Fallback to 24kHz mono 16-bit PCM math
  }
  return Math.max(minDur, Math.min(maxDur, Math.max(0, wavBuffer.length - 44) / 48000));
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API access was denied. Verify that GEMINI_API_KEY is valid in your server environment.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Wait a moment or configure a billing-enabled GEMINI_API_KEY.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected server error occurred while running the pipeline.',
  };
}

function stripHtml(input: string | undefined): string {
  if (!input) return '';
  return input.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

interface WikimediaPhoto {
  sceneId: string;
  query: string;
  imageUrl: string;
  originalUrl: string;
  title: string;
  artist: string;
  license: string;
  pageUrl: string;
  width: number;
  height: number;
}

async function searchWikimediaPhoto(
  sceneId: string,
  query: string,
  usedUrls: Set<string>
): Promise<WikimediaPhoto | null> {
  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanQuery) return null;

  const words = cleanQuery.split(' ');
  const attempts = [cleanQuery];
  if (words.length > 3) attempts.push(words.slice(0, 3).join(' '));
  if (words.length > 2) attempts.push(words.slice(0, 2).join(' '));

  for (const q of attempts) {
    const endpoint = new URL(MEDIA_CONFIG.wikimediaApiEndpoint);
    endpoint.searchParams.set('action', 'query');
    endpoint.searchParams.set('format', 'json');
    endpoint.searchParams.set('generator', 'search');
    endpoint.searchParams.set('gsrnamespace', '6');
    endpoint.searchParams.set('gsrsearch', `${q} filetype:bitmap`);
    endpoint.searchParams.set('gsrlimit', '10');
    endpoint.searchParams.set('prop', 'imageinfo');
    endpoint.searchParams.set('iiprop', 'url|mime|size|extmetadata');
    endpoint.searchParams.set('iiurlwidth', String(MEDIA_CONFIG.maxSearchThumbWidthPx));

    try {
      const resp = await fetch(endpoint.toString(), {
        headers: { 'User-Agent': MEDIA_CONFIG.proxyUserAgent },
        signal: AbortSignal.timeout(MEDIA_CONFIG.searchTimeoutMs),
      });
      if (!resp.ok) continue;

      const data = (await resp.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                descriptionurl?: string;
                mime?: string;
                width?: number;
                height?: number;
                extmetadata?: {
                  Artist?: { value?: string };
                  LicenseShortName?: { value?: string };
                };
              }>;
            }
          >;
        };
      };

      const pages = Object.values(data.query?.pages ?? {});
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info) continue;
        const mime = info.mime ?? '';
        if (!MEDIA_CONFIG.allowedImageMimes.includes(mime)) continue;
        const w = info.width ?? 0;
        const h = info.height ?? 0;
        if (
          w < MEDIA_CONFIG.minImageDimensionPx ||
          h < MEDIA_CONFIG.minImageDimensionPx
        ) {
          continue;
        }

        const chosenUrl = info.thumburl || info.url;
        if (!chosenUrl || !isAllowedProxyUrl(chosenUrl)) continue;
        if (usedUrls.has(chosenUrl)) continue;

        const titleLower = (page.title ?? '').toLowerCase();
        if (
          titleLower.includes('logo') ||
          titleLower.includes('icon') ||
          titleLower.includes('flag') ||
          titleLower.includes('diagram') ||
          titleLower.includes('signature') ||
          titleLower.includes('coat of arms')
        ) {
          continue;
        }

        usedUrls.add(chosenUrl);
        return {
          sceneId,
          query: q,
          imageUrl: `${API_ROUTES.mediaProxy}?url=${encodeURIComponent(chosenUrl)}`,
          originalUrl: chosenUrl,
          title: (page.title ?? 'Wikimedia Image').replace(/^File:/i, ''),
          artist: stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Commons',
          license: stripHtml(info.extmetadata?.LicenseShortName?.value) || 'CC / Open License',
          pageUrl: info.descriptionurl || 'https://commons.wikimedia.org',
          width: w,
          height: h,
        };
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function synthesizeSceneVoiceover(
  text: string,
  language: LanguageMode,
  voiceName: VoiceChoice
): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 0; attempt < GEMINI_CONFIG.ttsMaxRetries; attempt++) {
    try {
      const response = await ttsAi.models.generateContent({
        model: GEMINI_CONFIG.ttsModel,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: GEMINI_CONFIG.voiceStylePrompts[language],
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          return Buffer.from(part.inlineData.data, 'base64');
        }
      }
      throw new Error('TTS model returned no audio data.');
    } catch (err) {
      lastError = err;
      if (attempt < GEMINI_CONFIG.ttsMaxRetries - 1) {
        await new Promise((r) => setTimeout(r, GEMINI_CONFIG.ttsRetryDelayMs));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to generate voiceover.');
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: MEDIA_CONFIG.maxUploadBodyLimit }));

  // 1. Web-Grounded Research + Structured 6-Scene Video Blueprint
  app.post(API_ROUTES.research, async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(400).json({
          error: 'GEMINI_API_KEY is not configured in the server environment.',
        });
        return;
      }

      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const language: LanguageMode =
        req.body?.language === 'hinglish' || req.body?.language === 'english'
          ? req.body.language
          : APP_CONFIG.defaultLanguage;
      const userNotes =
        typeof req.body?.notes === 'string'
          ? req.body.notes.trim().slice(0, MEDIA_CONFIG.maxUserNotesChars)
          : '';
      const uploadedDocs = Array.isArray(req.body?.uploadedDocs)
        ? (req.body.uploadedDocs as Array<{ name?: string; content?: string }>)
            .slice(0, MEDIA_CONFIG.maxUploadedDocs)
            .map((d) => ({
              name: String(d.name ?? 'file').slice(0, 120),
              content: String(d.content ?? '').slice(0, MEDIA_CONFIG.maxDocSnippetChars),
            }))
        : [];

      if (!topic || topic.length < 2) {
        res.status(400).json({ error: 'Please enter a topic to research.' });
        return;
      }

      const attachedContext =
        userNotes || uploadedDocs.length > 0
          ? `\n\nAdditional user-provided research notes & files:\n${
              userNotes ? `Notes:\n${userNotes}\n` : ''
            }${uploadedDocs
              .map((d) => `File (${d.name}):\n${d.content}`)
              .join('\n\n')}`
          : '';

      const researchResp = await ai.models.generateContent({
        model: GEMINI_CONFIG.researchModel,
        contents: `Research the topic "${topic}" thoroughly for an engaging, accurate short-form vertical video (Reels/Shorts). Gather up-to-date verified facts, specific numbers/statistics, practical actionable insights, and real-world examples relevant to an Indian and global audience.${attachedContext}

Provide a dense, factual research brief with 6 concrete takeaways, real metrics, and clear citations.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const groundedText = researchResp.text ?? '';
      const rawChunks =
        researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of rawChunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title: title || new URL(uri).hostname,
            uri,
          });
        }
      }

      const narrationInstruction =
        language === 'hindi'
          ? 'Write every scene narrationScript in natural, crisp conversational Hindi using Devanagari script (e.g., "क्या आप जानते हैं..."), using everyday spoken Indian Hindi (modern terms like UPI, SIP, AI, smartphone can stay natural in Devanagari). Keep each scene narration 14 to 24 words so it speaks smoothly in 5–7 seconds.'
          : language === 'hinglish'
            ? 'Write every scene narrationScript in natural conversational Indian Hinglish (Latin script, e.g., "Kya aap jaante hain..."), friendly and punchy for Indian Reels/Shorts creators. Keep each scene narration 14 to 24 words.'
            : 'Write every scene narrationScript in crisp, engaging Indian English suitable for short-form Reels/Shorts narration. Keep each scene narration 14 to 24 words.';

      const captionInstruction =
        language === 'hindi'
          ? 'Keep on-screen headlines crisp and scannable (max 7 words) in English or clean Hinglish, and make the timed caption lines natural Hindi/Hinglish subtitles matching the spoken narration.'
          : 'Keep on-screen headlines crisp and scannable (max 7 words) and timed caption lines concise and synchronized with the narration.';

      const structuredResp = await ai.models.generateContent({
        model: GEMINI_CONFIG.researchModel,
        contents: `You are a senior short-form documentary video producer. Convert the following web-grounded research brief into a complete, highly engaging ${MEDIA_CONFIG.maxScenesPerVideo}-scene vertical (9:16) video script package about "${topic}".

Research Brief:
${groundedText}

Instructions:
- Produce EXACTLY ${MEDIA_CONFIG.maxScenesPerVideo} scenes in order:
  1) id "hook": Attention-grabbing opening hook (isHook: true)
  2) id "point-1": First major insight / hack / fact
  3) id "point-2": Second major insight / hack / fact
  4) id "point-3": Third major insight / hack / fact
  5) id "point-4": Fourth major insight / hack / fact
  6) id "outro": Memorable payoff, summary metric, and call-to-action (isOutro: true)
- ${narrationInstruction}
- ${captionInstruction}
- For each scene's "mediaQuery", write a clean 2–4 word English photographic search query likely to find a real, high-resolution photograph on Wikimedia Commons.
- Provide 4–5 crisp verified facts for the Research Dossier, an engaging multiple-choice interactive viewer quiz question based on the video, and a ready-to-post social caption.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              seriesLabel: { type: Type.STRING },
              headlineMetric: { type: Type.STRING },
              researchSummary: { type: Type.STRING },
              socialCaption: { type: Type.STRING },
              verifiedFacts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.STRING },
                    detail: { type: Type.STRING },
                  },
                  required: ['label', 'value', 'detail'],
                },
              },
              quiz: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    chapterLabel: { type: Type.STRING },
                    navLabel: { type: Type.STRING },
                    indexLabel: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    subline: { type: Type.STRING },
                    metricCallout: { type: Type.STRING },
                    narrationScript: { type: Type.STRING },
                    captionLine1: { type: Type.STRING },
                    captionLine2: { type: Type.STRING },
                    mediaQuery: { type: Type.STRING },
                    accentTone: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'chapterLabel',
                    'navLabel',
                    'indexLabel',
                    'headline',
                    'subline',
                    'metricCallout',
                    'narrationScript',
                    'captionLine1',
                    'captionLine2',
                    'mediaQuery',
                    'accentTone',
                  ],
                },
              },
            },
            required: [
              'title',
              'subtitle',
              'seriesLabel',
              'headlineMetric',
              'researchSummary',
              'socialCaption',
              'verifiedFacts',
              'quiz',
              'scenes',
            ],
          },
        },
      });

      const parsed = JSON.parse((structuredResp.text ?? '{}').trim());
      res.json({
        ...parsed,
        topic,
        language,
        sources: sources.slice(0, MEDIA_CONFIG.maxResearchSources),
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Real Photography Media Collector (Wikimedia Commons)
  app.post(API_ROUTES.media, async (req: Request, res: Response) => {
    try {
      const queries = Array.isArray(req.body?.queries)
        ? (req.body.queries as Array<{ sceneId?: string; query?: string }>).slice(0, 8)
        : [];

      if (queries.length === 0) {
        res.status(400).json({ error: 'No scene media queries provided.' });
        return;
      }

      const usedUrls = new Set<string>();
      const mediaItems: WikimediaPhoto[] = [];

      for (const item of queries) {
        const sceneId = String(item.sceneId ?? '');
        const query = String(item.query ?? '');
        if (!sceneId || !query) continue;
        const found = await searchWikimediaPhoto(sceneId, query, usedUrls);
        if (found) mediaItems.push(found);
      }

      res.json({ mediaItems });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. CORS-Safe Image Proxy for Collected Wikimedia Media (Strict Hostname Allowlist)
  app.get(API_ROUTES.mediaProxy, async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!isAllowedProxyUrl(rawUrl)) {
      res.status(400).json({ error: 'Requested media host is not in the allowlist.' });
      return;
    }

    const cached = imageCache.get(rawUrl);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(cached.buffer);
      return;
    }

    try {
      const upstream = await fetch(rawUrl, {
        headers: { 'User-Agent': MEDIA_CONFIG.proxyUserAgent },
        signal: AbortSignal.timeout(MEDIA_CONFIG.proxyTimeoutMs),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Failed to load remote image.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arrBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrBuf);
      putImageCache(rawUrl, buffer, contentType);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buffer);
    } catch {
      res.status(502).json({ error: 'Image proxy request timed out.' });
    }
  });

  // 4. Hindi (Indian Accent) / Multilingual Voiceover Generation via Gemini 3.8 TTS
  app.post(API_ROUTES.voiceover, async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(400).json({
          error: 'GEMINI_API_KEY is not configured in the server environment.',
        });
        return;
      }

      const scenesInput = Array.isArray(req.body?.scenes)
        ? (req.body.scenes as Array<{ id?: string; text?: string }>).slice(0, 8)
        : [];
      const language: LanguageMode =
        req.body?.language === 'hinglish' || req.body?.language === 'english'
          ? req.body.language
          : APP_CONFIG.defaultLanguage;
      const voiceName: VoiceChoice = GEMINI_CONFIG.allowedVoices.includes(
        req.body?.voiceName
      )
        ? req.body.voiceName
        : APP_CONFIG.defaultVoice;

      if (scenesInput.length === 0) {
        res.status(400).json({ error: 'No narration scenes provided for voiceover.' });
        return;
      }

      const clips: Array<{
        sceneId: string;
        audioUrl: string;
        durationSeconds: number;
      }> = [];

      const batchSize = GEMINI_CONFIG.ttsBatchSize;
      for (let i = 0; i < scenesInput.length; i += batchSize) {
        const batch = scenesInput.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(async (item) => {
            const sceneId = String(item.id ?? '');
            const text = String(item.text ?? '').trim();
            if (!sceneId || !text) {
              throw new Error(`Missing narration text for scene ${sceneId || 'unknown'}.`);
            }
            const wavBuffer = await synthesizeSceneVoiceover(text, language, voiceName);
            const clipId = crypto.randomBytes(10).toString('hex');
            putAudioCache(clipId, wavBuffer);
            const durationSeconds = Number(
              parseWavDurationSeconds(wavBuffer).toFixed(2)
            );
            return {
              sceneId,
              audioUrl: `${API_ROUTES.audio}/${clipId}`,
              durationSeconds,
            };
          })
        );
        clips.push(...batchResults);
      }

      res.json({ clips, language, voiceName });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Serve Session WAV Voiceover Buffers
  app.get(`${API_ROUTES.audio}/:clipId`, (req: Request, res: Response) => {
    const clipId = String(req.params.clipId ?? '').replace(/[^a-f0-9]/gi, '');
    const entry = audioCache.get(clipId);
    if (!entry) {
      res.status(404).json({ error: 'Audio clip expired or not found.' });
      return;
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(entry.buffer);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`${APP_CONFIG.name} server listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
