import { spawn } from 'node:child_process';
import path from 'node:path';
import fsp from 'node:fs/promises';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

import { VIDEO_MAX_EDGE, VIDEO_CRF, VIDEO_PRESET } from './config.js';

export const FFMPEG_PATH = process.env.FFMPEG_PATH || ffmpegStatic || 'ffmpeg';
export const FFPROBE_PATH =
  process.env.FFPROBE_PATH || (ffprobeStatic && ffprobeStatic.path) || 'ffprobe';

function run(bin, args, { captureStdout = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: ['ignore', captureStdout ? 'pipe' : 'ignore', 'pipe'],
    });

    const stdout = [];
    let stdoutBytes = 0;
    let stderr = '';

    if (captureStdout && child.stdout) {
      child.stdout.on('data', (chunk) => {
        stdoutBytes += chunk.length;
        if (stdoutBytes <= 32 * 1024 * 1024) stdout.push(chunk);
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
        if (stderr.length > 16384) stderr = stderr.slice(-8192);
      });
    }

    child.on('error', (error) => {
      reject(new Error(`${path.basename(bin)} indisponível: ${error.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout: Buffer.concat(stdout).toString('utf8'), stderr });
        return;
      }
      const detail = stderr.trim().slice(-1200);
      reject(new Error(`${path.basename(bin)} falhou (código ${code}): ${detail}`));
    });
  });
}

function rotationOf(stream) {
  for (const item of stream.side_data_list || []) {
    if (item.rotation === undefined || item.rotation === null) continue;
    const value = Number(item.rotation);
    if (Number.isFinite(value)) return ((value % 360) + 360) % 360;
  }
  const tag = stream.tags?.rotate;
  if (tag !== undefined && Number.isFinite(Number(tag))) {
    return ((Number(tag) % 360) + 360) % 360;
  }
  return 0;
}

export async function probeVideo(filePath) {
  const { stdout } = await run(
    FFPROBE_PATH,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { captureStdout: true }
  );

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error('não foi possível ler os metadados do vídeo');
  }

  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video = streams.find(
    (stream) => stream.codec_type === 'video' && stream.disposition?.attached_pic !== 1
  );
  if (!video) throw new Error('nenhuma faixa de vídeo encontrada no arquivo');

  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const format = data.format || {};
  const durationSeconds = Number(format.duration || video.duration || 0);
  const durationMs = Number.isFinite(durationSeconds)
    ? Math.round(durationSeconds * 1000) || null
    : null;

  return {
    width: Number(video.width) || null,
    height: Number(video.height) || null,
    rotation: rotationOf(video),
    durationMs,
    videoCodec: video.codec_name || null,
    audioCodec: audio?.codec_name || null,
    hasAudio: Boolean(audio),
    formatName: format.format_name || null,
    creationTime: format.tags?.creation_time || video.tags?.creation_time || null,
  };
}

const VIDEO_SCALE =
  `scale=w='min(iw,${VIDEO_MAX_EDGE})':h='min(ih,${VIDEO_MAX_EDGE})'` +
  ':force_original_aspect_ratio=decrease:force_divisible_by=2';

async function extractFrame(sourcePath, outPath, seek) {
  await run(FFMPEG_PATH, [
    '-y',
    '-ss',
    String(seek),
    '-i',
    sourcePath,
    '-frames:v',
    '1',
    '-an',
    '-sn',
    '-q:v',
    '2',
    '-vf',
    VIDEO_SCALE,
    outPath,
  ]);

  const stat = await fsp.stat(outPath).catch(() => null);
  return Boolean(stat && stat.size > 0);
}

export async function extractPoster(sourcePath, outPath, probe) {
  const seconds = (probe.durationMs || 0) / 1000;
  const seek = seconds > 1 ? Math.min(1, seconds / 2) : 0;

  if (await extractFrame(sourcePath, outPath, seek)) return;
  if (seek !== 0 && (await extractFrame(sourcePath, outPath, 0))) return;

  throw new Error('não foi possível extrair o pôster do vídeo');
}

function plan(probe) {
  if (!probe.hasAudio) {
    return probe.videoCodec === 'h264' ? { mode: 'copy' } : { mode: 'transcode' };
  }
  if (probe.videoCodec === 'h264' && probe.audioCodec === 'aac') {
    return { mode: 'copy' };
  }
  if (probe.videoCodec === 'h264') {
    return { mode: 'copy-video' };
  }
  return { mode: 'transcode' };
}

export async function makePlayable(sourcePath, outPath, probe) {
  const { mode } = plan(probe);
  const args = ['-y', '-i', sourcePath, '-map', '0:v:0'];
  if (probe.hasAudio) args.push('-map', '0:a:0');
  args.push('-map_metadata', '0');

  if (mode === 'copy') {
    args.push('-c', 'copy');
  } else if (mode === 'copy-video') {
    args.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k');
  } else {
    args.push(
      '-vf',
      VIDEO_SCALE,
      '-c:v',
      'libx264',
      '-preset',
      VIDEO_PRESET,
      '-crf',
      String(VIDEO_CRF),
      '-pix_fmt',
      'yuv420p'
    );
    if (probe.hasAudio) args.push('-c:a', 'aac', '-b:a', '192k');
  }

  args.push('-movflags', '+faststart', '-max_muxing_queue_size', '2048', outPath);
  await run(FFMPEG_PATH, args);
  return mode;
}
