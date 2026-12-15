import { VIDEO_CONFIG } from '../config';
import type { VideoScene } from './scenes';

const CHORD_PROGRESSION: number[][] = [
  [261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
  [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
  [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
  [196.0, 246.94, 293.66, 329.63, 440.0], // G6/9
];

function triggerWarmChord(
  ctx: AudioContext,
  dest: AudioNode,
  notes: number[],
  startTime: number,
  duration: number
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1100, startTime);
  filter.frequency.exponentialRampToValueAtTime(580, startTime + duration);

  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, startTime);
  chordGain.gain.linearRampToValueAtTime(0.11, startTime + 0.08);
  chordGain.gain.exponentialRampToValueAtTime(0.032, startTime + duration * 0.72);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  filter.connect(chordGain);
  chordGain.connect(dest);

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime((idx - 2) * 3.5, startTime);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(idx === 0 ? 0.3 : 0.16, startTime);

    osc.connect(voiceGain);
    voiceGain.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  });
}

function triggerSoftKick(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(112, startTime);
  osc.frequency.exponentialRampToValueAtTime(44, startTime + 0.14);

  gain.gain.setValueAtTime(0.14, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + 0.2);
}

function triggerSceneChime(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  isFinale: boolean
) {
  const notes = isFinale ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880.0];
  notes.forEach((freq, i) => {
    const t = startTime + i * 0.07;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(isFinale ? 0.085 : 0.065, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (isFinale ? 0.85 : 0.4));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.9);
  });
}

export class VideoSoundtrack {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private timerId: number | null = null;
  private isPlaying = false;
  private isMuted = true;
  private getVideoTime: () => number;
  private scenes: VideoScene[] = [];
  private voiceBuffers = new Map<string, AudioBuffer>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeVoiceSceneId: string | null = null;
  private lastBeatIndex = -1;
  private firedChimes = new Set<string>();

  constructor(getVideoTime: () => number) {
    this.getVideoTime = getVideoTime;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : VIDEO_CONFIG.masterGain;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = VIDEO_CONFIG.musicGainSolo;
      this.musicGain.connect(this.masterGain);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.0;
      this.voiceGain.connect(this.masterGain);
    }
    return this.ctx;
  }

  public setScenes(scenes: VideoScene[]) {
    this.scenes = scenes;
    this.updateMusicDucking();
  }

  public async loadVoiceovers(scenes: VideoScene[]): Promise<Record<string, AudioBuffer>> {
    const ctx = this.ensureContext();
    const decoded: Record<string, AudioBuffer> = {};
    this.voiceBuffers.clear();
    this.stopActiveVoice();

    if (!ctx) return decoded;

    await Promise.all(
      scenes.map(async (scene) => {
        if (!scene.audioUrl) return;
        try {
          const resp = await fetch(scene.audioUrl);
          if (!resp.ok) return;
          const arrBuf = await resp.arrayBuffer();
          const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
          this.voiceBuffers.set(scene.id, audioBuf);
          decoded[scene.id] = audioBuf;
        } catch {
          // Ignore individual decode failure
        }
      })
    );

    this.updateMusicDucking();
    return decoded;
  }

  public clearVoiceovers() {
    this.voiceBuffers.clear();
    this.stopActiveVoice();
    this.updateMusicDucking();
  }

  private updateMusicDucking() {
    if (!this.musicGain || !this.ctx) return;
    const hasVoice = this.voiceBuffers.size > 0;
    this.musicGain.gain.setTargetAtTime(
      hasVoice ? VIDEO_CONFIG.musicGainWithVoice : VIDEO_CONFIG.musicGainSolo,
      this.ctx.currentTime,
      0.08
    );
  }

  private stopActiveVoice() {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // Already stopped
      }
      this.activeVoiceSource = null;
    }
    this.activeVoiceSceneId = null;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (!muted) {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
      // Restart voiceover cleanly at current playback position
      this.stopActiveVoice();
    } else {
      this.stopActiveVoice();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : VIDEO_CONFIG.masterGain,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public resetTrackers() {
    this.lastBeatIndex = -1;
    this.firedChimes.clear();
    this.stopActiveVoice();
  }

  public start() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    const ctx = this.ensureContext();
    if (ctx && !this.isMuted && ctx.state === 'suspended') {
      void ctx.resume();
    }

    this.timerId = window.setInterval(() => {
      this.tick();
    }, 70);
  }

  public stop() {
    this.isPlaying = false;
    this.stopActiveVoice();
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tick() {
    if (
      !this.isPlaying ||
      this.isMuted ||
      !this.ctx ||
      !this.musicGain ||
      !this.voiceGain
    ) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const videoTime = this.getVideoTime();
    const beatLength = VIDEO_CONFIG.beatLengthSec;
    const beatIndex = Math.floor(videoTime / beatLength);

    if (beatIndex < this.lastBeatIndex) {
      this.firedChimes.clear();
      this.stopActiveVoice();
    }

    if (beatIndex !== this.lastBeatIndex && beatIndex >= 0) {
      this.lastBeatIndex = beatIndex;
      const now = this.ctx.currentTime + 0.02;

      if (beatIndex % 4 === 0) {
        const chordIdx = Math.floor(beatIndex / 4) % CHORD_PROGRESSION.length;
        triggerWarmChord(
          this.ctx,
          this.musicGain,
          CHORD_PROGRESSION[chordIdx],
          now,
          beatLength * 3.9
        );
      }
      if (beatIndex % 2 === 0) {
        triggerSoftKick(this.ctx, this.musicGain, now);
      }
    }

    // Determine active scene for chimes and Hindi voiceover playback
    const activeScene = this.scenes.find(
      (s) => videoTime >= s.startTime && videoTime < s.endTime
    );
    if (!activeScene) return;

    const sceneIdx = this.scenes.indexOf(activeScene);
    const localTime = videoTime - activeScene.startTime;

    // Scene transition chime
    if (
      sceneIdx > 0 &&
      localTime >= 0.05 &&
      localTime < 0.45 &&
      !this.firedChimes.has(activeScene.id)
    ) {
      this.firedChimes.add(activeScene.id);
      triggerSceneChime(
        this.ctx,
        this.musicGain,
        this.ctx.currentTime + 0.01,
        sceneIdx === this.scenes.length - 1
      );
    }

    // Play synchronized Hindi/English voiceover AudioBuffer for active scene
    if (this.activeVoiceSceneId !== activeScene.id) {
      this.stopActiveVoice();
      const buf = this.voiceBuffers.get(activeScene.id);
      if (buf && localTime < buf.duration - 0.1) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.voiceGain);
        const offset = Math.max(0, localTime);
        src.start(this.ctx.currentTime + 0.01, offset);
        this.activeVoiceSource = src;
        this.activeVoiceSceneId = activeScene.id;
        src.onended = () => {
          if (this.activeVoiceSource === src) {
            this.activeVoiceSource = null;
          }
        };
      } else {
        this.activeVoiceSceneId = activeScene.id;
      }
    }
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.voiceGain = null;
    }
  }
}

export async function scheduleExportSoundtrack(
  scenes: VideoScene[],
  totalDuration: number
): Promise<{
  audioContext: AudioContext;
  stream: MediaStream;
  stop: () => void;
}> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioContext = new AudioCtx();
  const dest = audioContext.createMediaStreamDestination();

  const master = audioContext.createGain();
  master.gain.value = VIDEO_CONFIG.exportMasterGain;
  master.connect(dest);

  // Decode all scene voiceovers into this export AudioContext
  const decodedVoice = new Map<string, AudioBuffer>();
  await Promise.all(
    scenes.map(async (scene) => {
      if (!scene.audioUrl) return;
      try {
        const resp = await fetch(scene.audioUrl);
        if (!resp.ok) return;
        const arrBuf = await resp.arrayBuffer();
        const buf = await audioContext.decodeAudioData(arrBuf);
        decodedVoice.set(scene.id, buf);
      } catch {
        // Skip if unavailable
      }
    })
  );

  const hasVoice = decodedVoice.size > 0;
  const musicBus = audioContext.createGain();
  musicBus.gain.value = hasVoice
    ? VIDEO_CONFIG.musicGainWithVoice
    : VIDEO_CONFIG.musicGainSolo;
  musicBus.connect(master);

  const voiceBus = audioContext.createGain();
  voiceBus.gain.value = 1.0;
  voiceBus.connect(master);

  const startBase = audioContext.currentTime + 0.08;
  const beatLength = VIDEO_CONFIG.beatLengthSec;
  const totalBeats = Math.ceil(totalDuration / beatLength);

  for (let b = 0; b < totalBeats; b++) {
    const t = startBase + b * beatLength;
    if (b % 4 === 0) {
      const chordIdx = Math.floor(b / 4) % CHORD_PROGRESSION.length;
      triggerWarmChord(
        audioContext,
        musicBus,
        CHORD_PROGRESSION[chordIdx],
        t,
        beatLength * 3.9
      );
    }
    if (b % 2 === 0) {
      triggerSoftKick(audioContext, musicBus, t);
    }
  }

  scenes.forEach((scene, idx) => {
    if (idx > 0) {
      triggerSceneChime(
        audioContext,
        musicBus,
        startBase + scene.startTime + 0.05,
        idx === scenes.length - 1
      );
    }
    const buf = decodedVoice.get(scene.id);
    if (buf) {
      const src = audioContext.createBufferSource();
      src.buffer = buf;
      src.connect(voiceBus);
      src.start(startBase + scene.startTime + 0.08);
    }
  });

  master.gain.setValueAtTime(
    VIDEO_CONFIG.exportMasterGain,
    startBase + Math.max(0, totalDuration - 0.7)
  );
  master.gain.linearRampToValueAtTime(0.0001, startBase + totalDuration);

  return {
    audioContext,
    stream: dest.stream,
    stop: () => {
      void audioContext.close();
    },
  };
}
