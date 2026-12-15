import { VIDEO_CONFIG } from '../config';
import {
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type VideoProject,
  type VideoScene,
} from './scenes';

const TRANSITION_DURATION = VIDEO_CONFIG.transitionDurationSec;
const BODY_FONT_STACK =
  '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif';
const DISPLAY_FONT_STACK =
  '"Bricolage Grotesque", "Noto Sans Devanagari", system-ui, sans-serif';
const MONO_FONT_STACK = '"JetBrains Mono", ui-monospace, monospace';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  scene: VideoScene,
  progress: number,
  alpha: number
) {
  const width = VIDEO_WIDTH;
  const height = VIDEO_HEIGHT;
  const eased = easeInOutQuad(progress);
  const scale = lerp(scene.camera.startScale, scene.camera.endScale, eased);
  const panX = lerp(scene.camera.startX, scene.camera.endX, eased);
  const panY = lerp(scene.camera.startY, scene.camera.endY, eased);

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = width / height;

  let drawW: number;
  let drawH: number;
  if (imgRatio > canvasRatio) {
    drawH = height * scale;
    drawW = drawH * imgRatio;
  } else {
    drawW = width * scale;
    drawH = drawW / imgRatio;
  }

  const offsetX = (width - drawW) / 2 + panX * width;
  const offsetY = (height - drawH) / 2 + panY * height;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawEditorialGraphicBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  sceneIndex: number,
  progress: number,
  alpha: number
) {
  const palettes: Array<[string, string, string]> = [
    ['#132229', '#0B1218', '#10B981'],
    ['#1B1F2C', '#0C0F16', '#34D399'],
    ['#172320', '#0A100F', '#10B981'],
    ['#201E28', '#0D0E14', '#F59E0B'],
    ['#14242B', '#0A1015', '#38BDF8'],
    ['#12251E', '#080F0D', '#10B981'],
  ];
  const [topCol, botCol, accent] = palettes[sceneIndex % palettes.length];

  ctx.save();
  ctx.globalAlpha = alpha;

  const grad = ctx.createLinearGradient(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  grad.addColorStop(0, topCol);
  grad.addColorStop(1, botCol);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Subtle architectural grid lines with slow drift
  const driftY = progress * 40;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 72; x < VIDEO_WIDTH; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, VIDEO_HEIGHT);
    ctx.stroke();
  }
  for (let y = (driftY % 96) - 96; y < VIDEO_HEIGHT; y += 96) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VIDEO_WIDTH, y);
    ctx.stroke();
  }

  // Soft radial editorial spotlight behind upper visual zone
  const radX = VIDEO_WIDTH * lerp(0.35, 0.65, easeInOutQuad(progress));
  const radY = VIDEO_HEIGHT * 0.34;
  const radial = ctx.createRadialGradient(radX, radY, 20, radX, radY, 340);
  radial.addColorStop(0, `${accent}30`);
  radial.addColorStop(1, 'rgba(9, 11, 14, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Clean geometric focal callout in upper third when no photo is assigned
  if (scene.metricCallout) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 84px ${DISPLAY_FONT_STACK}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(scene.metricCallout, VIDEO_WIDTH / 2, VIDEO_HEIGHT * 0.34);

    ctx.font = `500 22px ${MONO_FONT_STACK}`;
    ctx.fillStyle = accent;
    ctx.fillText(scene.chapterLabel.toUpperCase(), VIDEO_WIDTH / 2, VIDEO_HEIGHT * 0.42);
  }

  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function getActiveSceneAtTime(
  scenes: VideoScene[],
  totalDuration: number,
  timeSeconds: number
): {
  scene: VideoScene;
  index: number;
  localTime: number;
  duration: number;
} {
  const clamped = clamp(timeSeconds, 0, Math.max(0.01, totalDuration - 0.001));
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (clamped >= s.startTime && clamped < s.endTime) {
      return {
        scene: s,
        index: i,
        localTime: clamped - s.startTime,
        duration: Math.max(0.1, s.endTime - s.startTime),
      };
    }
  }
  const last = scenes[scenes.length - 1];
  return {
    scene: last,
    index: scenes.length - 1,
    localTime: Math.max(0, last.endTime - last.startTime),
    duration: Math.max(0.1, last.endTime - last.startTime),
  };
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  project: VideoProject,
  timeSeconds: number,
  loadedImages: Record<string, HTMLImageElement>,
  options: { showCaptions: boolean }
) {
  const { scenes, totalDuration } = project;
  if (scenes.length === 0) return;

  const t = clamp(timeSeconds, 0, totalDuration);
  const { scene, index, localTime, duration } = getActiveSceneAtTime(
    scenes,
    totalDuration,
    t
  );
  const sceneProgress = clamp(localTime / duration, 0, 1);

  ctx.clearRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Cross-dissolve previous scene
  if (index > 0 && localTime < TRANSITION_DURATION) {
    const prevScene = scenes[index - 1];
    const prevImg = loadedImages[prevScene.imageSrc];
    if (prevImg && prevImg.complete && prevImg.naturalWidth > 0) {
      drawCoverImage(ctx, prevImg, prevScene, 1, 1);
    } else {
      drawEditorialGraphicBackdrop(ctx, prevScene, index - 1, 1, 1);
    }
  }

  // Draw active scene
  const fadeAlpha =
    index > 0 && localTime < TRANSITION_DURATION
      ? easeOutCubic(localTime / TRANSITION_DURATION)
      : 1;

  const activeImg = scene.imageSrc ? loadedImages[scene.imageSrc] : undefined;
  if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
    drawCoverImage(ctx, activeImg, scene, sceneProgress, fadeAlpha);
  } else {
    drawEditorialGraphicBackdrop(ctx, scene, index, sceneProgress, fadeAlpha);
  }

  // Measured contrast scrims
  const topScrim = ctx.createLinearGradient(0, 0, 0, 300);
  topScrim.addColorStop(0, 'rgba(9, 11, 14, 0.74)');
  topScrim.addColorStop(0.55, 'rgba(9, 11, 14, 0.26)');
  topScrim.addColorStop(1, 'rgba(9, 11, 14, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, VIDEO_WIDTH, 300);

  const bottomScrim = ctx.createLinearGradient(0, VIDEO_HEIGHT * 0.42, 0, VIDEO_HEIGHT);
  bottomScrim.addColorStop(0, 'rgba(9, 11, 14, 0)');
  bottomScrim.addColorStop(0.42, 'rgba(9, 11, 14, 0.58)');
  bottomScrim.addColorStop(0.76, 'rgba(9, 11, 14, 0.90)');
  bottomScrim.addColorStop(1, 'rgba(9, 11, 14, 0.97)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, VIDEO_HEIGHT * 0.42, VIDEO_WIDTH, VIDEO_HEIGHT * 0.58);

  // Top segmented progress rail
  const padX = 36;
  const gap = 8;
  const barY = 34;
  const barH = 4;
  const totalBars = scenes.length;
  const barW = (VIDEO_WIDTH - padX * 2 - gap * (totalBars - 1)) / totalBars;

  for (let i = 0; i < totalBars; i++) {
    const x = padX + i * (barW + gap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    drawRoundedRect(ctx, x, barY, barW, barH, 2);
    ctx.fill();

    let fillRatio = 0;
    if (i < index) fillRatio = 1;
    else if (i === index) fillRatio = sceneProgress;

    if (fillRatio > 0) {
      ctx.fillStyle = '#F3F5F7';
      drawRoundedRect(ctx, x, barY, Math.max(4, barW * fillRatio), barH, 2);
      ctx.fill();
    }
  }

  // Top series label & key metric / voiceover language readout
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `600 19px ${BODY_FONT_STACK}`;
  ctx.fillStyle = 'rgba(243, 245, 247, 0.92)';
  const truncatedSeries =
    project.seriesLabel.length > 26
      ? `${project.seriesLabel.slice(0, 25)}…`
      : project.seriesLabel;
  ctx.fillText(truncatedSeries, padX, 74);

  ctx.textAlign = 'right';
  ctx.font = `600 19px ${MONO_FONT_STACK}`;
  ctx.fillStyle = '#34D399';
  const topRightLabel = scene.metricCallout || project.headlineMetric;
  const truncatedMetric =
    topRightLabel.length > 18 ? `${topRightLabel.slice(0, 17)}…` : topRightLabel;
  ctx.fillText(truncatedMetric, VIDEO_WIDTH - padX, 74);
  ctx.restore();

  // Main editorial scene typography
  const enter = easeOutCubic(clamp(localTime / 0.52, 0, 1));
  const exit =
    duration - localTime < 0.32
      ? easeOutCubic(clamp((duration - localTime) / 0.32, 0, 1))
      : 1;
  const contentAlpha = Math.min(enter, exit);
  const slideY = (1 - enter) * 24;

  ctx.save();
  ctx.globalAlpha = contentAlpha;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const contentX = 44;
  const contentMaxW = VIDEO_WIDTH - 88;

  if (scene.isHook) {
    const baseY = 710 + slideY;
    ctx.font = `600 19px ${MONO_FONT_STACK}`;
    ctx.fillStyle = '#34D399';
    ctx.fillText(
      `${scenes.length - 2} KEY INSIGHTS · ${Math.round(totalDuration)} SEC`,
      contentX,
      baseY
    );

    ctx.font = `700 56px ${DISPLAY_FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    const titleLines = wrapText(ctx, scene.headline, contentMaxW).slice(0, 3);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, baseY + 36 + idx * 64);
    });

    const subY = baseY + 46 + titleLines.length * 64;
    ctx.font = `400 25px ${BODY_FONT_STACK}`;
    ctx.fillStyle = 'rgba(243, 245, 247, 0.86)';
    const subLines = wrapText(ctx, scene.subline, contentMaxW).slice(0, 3);
    subLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, subY + idx * 34);
    });
  } else if (scene.isOutro) {
    const baseY = 675 + slideY;
    ctx.font = `600 19px ${MONO_FONT_STACK}`;
    ctx.fillStyle = 'rgba(243, 245, 247, 0.78)';
    ctx.fillText(scene.indexLabel.toUpperCase(), contentX, baseY);

    ctx.font = `700 72px ${DISPLAY_FONT_STACK}`;
    ctx.fillStyle = '#34D399';
    const bigMetric = scene.metricCallout || project.headlineMetric;
    const metricLines = wrapText(ctx, bigMetric, contentMaxW).slice(0, 2);
    metricLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, baseY + 34 + idx * 78);
    });

    const headY = baseY + 42 + metricLines.length * 78;
    ctx.font = `600 34px ${DISPLAY_FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    const headLines = wrapText(ctx, scene.headline, contentMaxW).slice(0, 2);
    headLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, headY + idx * 42);
    });

    const ruleY = headY + headLines.length * 42 + 16;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(contentX, ruleY, contentMaxW, 1.5);

    ctx.font = `400 25px ${BODY_FONT_STACK}`;
    ctx.fillStyle = 'rgba(243, 245, 247, 0.88)';
    const subLines = wrapText(ctx, scene.subline, contentMaxW).slice(0, 3);
    subLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, ruleY + 18 + idx * 34);
    });
  } else {
    const baseY = 700 + slideY;

    ctx.font = `600 19px ${MONO_FONT_STACK}`;
    ctx.fillStyle = 'rgba(243, 245, 247, 0.78)';
    ctx.fillText(scene.indexLabel, contentX, baseY);

    if (scene.metricCallout) {
      const deltaEnter = easeOutCubic(clamp((localTime - 0.3) / 0.45, 0, 1));
      ctx.save();
      ctx.globalAlpha = contentAlpha * deltaEnter;
      ctx.textAlign = 'right';
      ctx.font = `700 28px ${MONO_FONT_STACK}`;
      ctx.fillStyle = '#34D399';
      ctx.fillText(scene.metricCallout, VIDEO_WIDTH - contentX, baseY - 4);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(contentX, baseY + 36, contentMaxW, 1);

    ctx.font = `700 50px ${DISPLAY_FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    const titleLines = wrapText(ctx, scene.headline, contentMaxW).slice(0, 2);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, baseY + 52 + idx * 58);
    });

    const detailY = baseY + 62 + titleLines.length * 58;
    ctx.font = `400 24px ${BODY_FONT_STACK}`;
    ctx.fillStyle = 'rgba(243, 245, 247, 0.86)';
    const detailLines = wrapText(ctx, scene.subline, contentMaxW).slice(0, 3);
    detailLines.forEach((line, idx) => {
      ctx.fillText(line, contentX, detailY + idx * 34);
    });
  }
  ctx.restore();

  // Dynamic timed caption pill-free subtitle bar at bottom safe zone
  if (options.showCaptions) {
    const activeBeat = scene.captions.find(
      (beat) => localTime >= beat.startOffset && localTime <= beat.endOffset
    );
    if (activeBeat && activeBeat.text.trim()) {
      const beatAge = localTime - activeBeat.startOffset;
      const beatRemain = activeBeat.endOffset - localTime;
      const beatAlpha = Math.min(
        easeOutCubic(clamp(beatAge / 0.2, 0, 1)),
        easeOutCubic(clamp(beatRemain / 0.18, 0, 1))
      );

      ctx.save();
      ctx.globalAlpha = beatAlpha;
      ctx.font = `600 23px ${BODY_FONT_STACK}`;
      const capLines = wrapText(ctx, activeBeat.text, VIDEO_WIDTH - 128).slice(0, 2);
      const lineH = 34;
      const padV = 14;
      const padH = 22;
      const boxH = capLines.length * lineH + padV * 2;
      const maxLineW = Math.max(
        ...capLines.map((l) => ctx.measureText(l).width),
        120
      );
      const boxW = Math.min(VIDEO_WIDTH - 84, maxLineW + padH * 2);
      const boxX = (VIDEO_WIDTH - boxW) / 2;
      const boxY = VIDEO_HEIGHT - 116 - boxH / 2;

      ctx.fillStyle = 'rgba(9, 11, 14, 0.84)';
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 10);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      capLines.forEach((line, idx) => {
        const ly = boxY + padV + lineH * idx + lineH / 2;
        ctx.fillText(line, VIDEO_WIDTH / 2, ly);
      });
      ctx.restore();
    }
  }
}
