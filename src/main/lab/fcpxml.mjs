// The Lab's edit as an FCPXML 1.9 project, for finishing in Final Cut Pro or DaVinci Resolve (both
// import it). Shots go on the primary storyline as cuts, each trimmed to the part the edit used; the
// BGM is a connected clip under the whole film. Dissolves and fades become markers at their cuts,
// so the file stays valid in every importer; add the transitions there in one keystroke.
import { pathToFileURL } from 'node:url';

const FPS = 30;
const t = (sec) => { const f = Math.max(0, Math.round(Number(sec) * FPS)); return f === 0 ? '0s' : `${f}/${FPS}s`; };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** timeline: the edit's timeline.json; abs(rel) → absolute path; size: [W, H]. */
export function toFcpxml({ title, timeline, abs, size: [W, H] }) {
  const segs = timeline.segs || [];
  if (!segs.length) throw new Error('这个成片没有剪辑记录，先重新合成一次');
  const assets = [];
  const clips = [];
  let offset = 0;
  segs.forEach((s, i) => {
    const id = `a${i + 1}`;
    assets.push(`    <asset id="${id}" name="shot ${String(s.n).padStart(2, '0')}" start="0s" duration="${t(s.clipLen || s.start + s.dur)}" hasVideo="1" hasAudio="1" format="r1" audioSources="1" audioChannels="2" audioRate="48000">\n      <media-rep kind="original-media" src="${esc(pathToFileURL(abs(s.file)).href)}"/>\n    </asset>`);
    const marker = i > 0 && (s.transition === 'dissolve' || s.transition === 'fade') ? `\n          <marker start="${t(s.start)}" duration="${t(1 / FPS)}" value="${s.transition === 'fade' ? 'Fade through black' : 'Cross Dissolve'} 0.5s"/>` : '';
    const level = s.gain ? `\n          <adjust-volume amount="${s.gain}dB"/>` : '';
    clips.push({ id, s, offset, inner: `${marker}${level}` });
    offset += s.dur;
  });
  const total = offset;
  let bgm = '';
  if (timeline.bgmFile) {
    assets.push(`    <asset id="aBGM" name="BGM" start="0s" duration="${t((timeline.music?.start || 0) + total + 5)}" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000">\n      <media-rep kind="original-media" src="${esc(pathToFileURL(abs(timeline.bgmFile)).href)}"/>\n    </asset>`);
    bgm = `\n          <asset-clip ref="aBGM" lane="-1" offset="${t(clips[0]?.s.start || 0)}" name="BGM" start="${t(timeline.music?.start || 0)}" duration="${t(total)}" audioRole="music"/>`;
  }
  const spine = clips.map((c, i) => `        <asset-clip ref="${c.id}" offset="${t(c.offset)}" name="shot ${String(c.s.n).padStart(2, '0')}" start="${t(c.s.start)}" duration="${t(c.s.dur)}" format="r1" tcFormat="NDF">${c.inner}${i === 0 ? bgm : ''}\n        </asset-clip>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat${H}p30" frameDuration="1/${FPS}s" width="${W}" height="${H}"/>
${assets.join('\n')}
  </resources>
  <library>
    <event name="SkillsLab">
      <project name="${esc(title || 'SkillsLab')}">
        <sequence format="r1" duration="${t(total)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${spine}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}
