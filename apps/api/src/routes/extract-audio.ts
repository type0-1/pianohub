import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { FastifyPluginAsync } from 'fastify';

const execFileAsync = promisify(execFile);

export const SAMPLE_RATE = 22050;
export const CHANNELS = 1;
const MAX_DURATION_SECONDS = 600; // 10 minutes — keeps processing time/resource use bounded

const YOUTUBE_URL_PATTERN = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//;

interface ExtractAudioBody {
  youtubeUrl: string;
}

/**
 * The one thing a browser can't do itself: pull audio from a YouTube URL.
 * Everything downstream (transcription, difficulty leveling, rendering) runs
 * client-side — this route has no database, no auth, no state of its own.
 */
const extractAudioRoute: FastifyPluginAsync = async (fastify) => {
  fastify.post<{ Body: ExtractAudioBody }>('/api/extract-audio', async (request, reply) => {
    const { youtubeUrl } = request.body;
    if (typeof youtubeUrl !== 'string' || !YOUTUBE_URL_PATTERN.test(youtubeUrl)) {
      reply.code(400).send({ error: 'youtubeUrl must be a youtube.com or youtu.be URL' });
      return;
    }

    const workDir = await mkdtemp(join(tmpdir(), 'pianohub-audio-'));

    try {
      await execFileAsync('yt-dlp', [
        '-f',
        'bestaudio',
        '--match-filter',
        `duration <= ${MAX_DURATION_SECONDS}`,
        '-o',
        join(workDir, 'audio.%(ext)s'),
        youtubeUrl,
      ]);

      const files = await readdir(workDir);
      const downloaded = files.find((name) => name.startsWith('audio.'));
      if (!downloaded) {
        reply.code(422).send({ error: 'Could not download audio for that URL (video too long, unavailable, or restricted)' });
        return;
      }

      const { stdout } = await execFileAsync(
        'ffmpeg',
        ['-i', join(workDir, downloaded), '-ar', String(SAMPLE_RATE), '-ac', String(CHANNELS), '-f', 'f32le', '-'],
        { encoding: 'buffer', maxBuffer: 1024 * 1024 * 200 },
      );

      reply
        .header('Content-Type', 'application/octet-stream')
        .header('X-Sample-Rate', String(SAMPLE_RATE))
        .header('X-Channels', String(CHANNELS))
        .send(stdout);
    } catch (error: unknown) {
      request.log.error(error, 'audio extraction failed');
      reply.code(502).send({ error: 'Audio extraction failed' });
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });
};

export default extractAudioRoute;
