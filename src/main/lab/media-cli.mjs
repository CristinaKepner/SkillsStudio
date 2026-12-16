import fs from 'node:fs/promises';
import { inspectMedia } from './project-media.mjs';

try {
  const index = JSON.parse(await fs.readFile(process.env.SKILLSLAB_MEDIA_INDEX, 'utf8'));
  const [action = 'list', media, start = '0', seconds = '10', offset = '0'] = process.argv.slice(2);
  const result = await inspectMedia(index, { action, media, start: Number(start), seconds: Number(seconds), offset: Number(offset) });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error.code ? 'Local media unavailable' : error.message.slice(0, 200));
  process.exitCode = 1;
}
