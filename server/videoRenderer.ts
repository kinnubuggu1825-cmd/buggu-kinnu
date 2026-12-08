import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { MEDIA_DIR, resolveLocalAssetOrMedia, resolveSafeMediaPath } from './mediaStorage.js';

const execFileAsync = promisify(execFile);

export interface TimelineClipInput {
  videoUrl: string;
  title?: string;
  trimStart?: number;
  trimEnd?: number;
  duration?: number;
  subtitleText?: string;
  overlayText?: string;
  transition?: 'none' | 'fade';
}

export interface TimelineAudioInput {
  audioUrl: string;
  volume?: number; // 0.0 to 1.5
  startOffset?: number;
}

export async function concatTwoVideos(firstPath: string, secondPath: string): Promise<{ url: string; filePath: string }> {
  const outName = `vid_ext_${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(outName)!;

  await execFileAsync('ffmpeg', [
    '-y',
    '-i', firstPath,
    '-i', secondPath,
    '-filter_complex', '[0:v:0][1:v:0]concat=n=2:v=1:a=0[outv]',
    '-map', '[outv]',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    outPath,
  ], { timeout: 120000 });

  return { url: `/api/media/${outName}`, filePath: outPath };
}

export async function trimAudioClip(sourcePath: string, targetDurationSec: number): Promise<{ url: string; filePath: string }> {
  const outName = `sfx_${crypto.randomUUID()}.mp3`;
  const outPath = resolveSafeMediaPath(outName)!;
  const clamped = Math.max(1, Math.min(30, targetDurationSec));

  await execFileAsync('ffmpeg', [
    '-y',
    '-i', sourcePath,
    '-t', String(clamped),
    '-c:a', 'libmp3lame',
    '-b:a', '192k',
    outPath,
  ], { timeout: 60000 });

  return { url: `/api/media/${outName}`, filePath: outPath };
}

export async function exportTimelineToMp4(options: {
  clips: TimelineClipInput[];
  audioTracks: TimelineAudioInput[];
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3';
  resolution: '720p' | '1080p' | '4k';
  fps: number;
}): Promise<{ url: string; filename: string; durationSec: number }> {
  const { clips, audioTracks, aspectRatio, resolution, fps } = options;
  if (!clips.length) {
    throw new Error('Add at least one generated video scene to export.');
  }

  const dimMap: Record<string, Record<string, [number, number]>> = {
    '16:9': { '720p': [1280, 720], '1080p': [1920, 1080], '4k': [3840, 2160] },
    '9:16': { '720p': [720, 1280], '1080p': [1080, 1920], '4k': [2160, 3840] },
    '1:1': { '720p': [720, 720], '1080p': [1080, 1080], '4k': [2160, 2160] },
    '4:3': { '720p': [960, 720], '1080p': [1440, 1080], '4k': [2880, 2160] },
  };
  const [width, height] = dimMap[aspectRatio]?.[resolution] || [1280, 720];
  const safeFps = [24, 30, 60].includes(fps) ? fps : 24;

  const resolvedClips: Array<{ filePath: string; trimStart: number; trimEnd?: number; duration: number }> = [];
  let totalDuration = 0;

  for (const clip of clips) {
    const resolved = resolveLocalAssetOrMedia(clip.videoUrl);
    if (!resolved) {
      throw new Error(`Video clip not found on server: ${clip.videoUrl}`);
    }
    const trimStart = Math.max(0, Number(clip.trimStart || 0));
    const dur = Math.max(1, Number(clip.duration || 10));
    const trimEnd = clip.trimEnd && clip.trimEnd > trimStart ? Number(clip.trimEnd) : undefined;
    const effectiveDur = trimEnd ? Math.max(1, trimEnd - trimStart) : dur;
    totalDuration += effectiveDur;
    resolvedClips.push({ filePath: resolved.filePath, trimStart, trimEnd, duration: effectiveDur });
  }

  const resolvedAudios: Array<{ filePath: string; volume: number; startOffset: number }> = [];
  for (const track of audioTracks) {
    if (!track.audioUrl) continue;
    const resolved = resolveLocalAssetOrMedia(track.audioUrl);
    if (resolved) {
      resolvedAudios.push({
        filePath: resolved.filePath,
        volume: Math.max(0, Math.min(2, Number(track.volume ?? 1))),
        startOffset: Math.max(0, Number(track.startOffset ?? 0)),
      });
    }
  }

  // Write optional SRT subtitle file if any clips have subtitles
  const srtLines: string[] = [];
  let cursor = 0;
  let cueIdx = 1;
  const formatSrtTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    const pad = (n: number, z = 2) => String(n).padStart(z, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
  };

  for (let i = 0; i < clips.length; i++) {
    const text = (clips[i].subtitleText || clips[i].overlayText || '').trim();
    const dur = resolvedClips[i].duration;
    if (text) {
      srtLines.push(String(cueIdx++));
      srtLines.push(`${formatSrtTime(cursor)} --> ${formatSrtTime(cursor + dur)}`);
      srtLines.push(text.replace(/\r?\n/g, ' ').slice(0, 220));
      srtLines.push('');
    }
    cursor += dur;
  }

  const jobId = crypto.randomUUID();
  const outName = `export_${jobId}.mp4`;
  const outPath = resolveSafeMediaPath(outName)!;
  const srtPath = srtLines.length ? path.resolve(MEDIA_DIR, `subs_${jobId}.srt`) : null;
  if (srtPath) {
    fs.writeFileSync(srtPath, srtLines.join('\n'), 'utf8');
  }

  try {
    const args: string[] = ['-y'];
    for (const c of resolvedClips) {
      if (c.trimStart > 0) args.push('-ss', String(c.trimStart));
      if (c.trimEnd) args.push('-to', String(c.trimEnd));
      args.push('-i', c.filePath);
    }
    for (const a of resolvedAudios) {
      args.push('-i', a.filePath);
    }

    const filterParts: string[] = [];
    const vLabels: string[] = [];
    for (let i = 0; i < resolvedClips.length; i++) {
      filterParts.push(
        `[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${safeFps},setsar=1[v${i}]`
      );
      vLabels.push(`[v${i}]`);
    }

    if (srtPath) {
      const escapedSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      filterParts.push(
        `${vLabels.join('')}concat=n=${resolvedClips.length}:v=1:a=0[vconcat];[vconcat]subtitles='${escapedSrt}':force_style='FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2'[vout]`
      );
    } else {
      filterParts.push(`${vLabels.join('')}concat=n=${resolvedClips.length}:v=1:a=0[vout]`);
    }

    let mapAudio = false;
    if (resolvedAudios.length > 0) {
      const aLabels: string[] = [];
      for (let j = 0; j < resolvedAudios.length; j++) {
        const inputIdx = resolvedClips.length + j;
        const delayMs = Math.round(resolvedAudios[j].startOffset * 1000);
        filterParts.push(
          `[${inputIdx}:a]adelay=${delayMs}|${delayMs},volume=${resolvedAudios[j].volume.toFixed(2)}[a${j}]`
        );
        aLabels.push(`[a${j}]`);
      }
      if (aLabels.length === 1) {
        filterParts.push(`${aLabels[0]}apad=whole_dur=${totalDuration}[aout]`);
      } else {
        filterParts.push(`${aLabels.join('')}amix=inputs=${aLabels.length}:duration=longest:normalize=0[aout]`);
      }
      mapAudio = true;
    }

    args.push('-filter_complex', filterParts.join(';'));
    args.push('-map', '[vout]');
    if (mapAudio) {
      args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-shortest');
    }
    args.push(
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      outPath
    );

    await execFileAsync('ffmpeg', args, { timeout: 240000 });
    return { url: `/api/media/${outName}`, filename: outName, durationSec: totalDuration };
  } finally {
    if (srtPath && fs.existsSync(srtPath)) {
      fs.unlinkSync(srtPath);
    }
  }
}
