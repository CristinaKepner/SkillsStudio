"""Local audio job. All paths except IDs come from the host, never the authored score."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from scipy.io import wavfile
from analysis import RATE, analyze_reference_audio, analyze_video_cues, decode, diagnose_audio, ffmpeg, measure_source, mux_preview
from instruments import Library
from mix import render_score, tame_encoded_peaks


def save(file, data, *, indent=None):
    file.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=indent), encoding='utf8')


def reference(job):
    data = analyze_reference_audio(decode(job.ffmpeg, job.reference))
    if job.demucs:
        wav = job.directory / 'reference.wav'
        ffmpeg(job.ffmpeg, '-i', job.reference, '-vn', '-t', 300, '-ar', 44100, '-ac', 2, wav)
        subprocess.run([job.demucs, '-n', 'htdemucs', '-o', job.directory, wav],
                       check=True, timeout=600, stdout=subprocess.DEVNULL)
        stems = job.directory / 'htdemucs' / 'reference'
        data['stems'] = {name: analyze_reference_audio(decode(job.ffmpeg, stems / (name + '.wav')))
                         for name in ['vocals', 'bass', 'drums', 'other']}
    return data


def original_audio(job):
    # Only a missing stream is silence. A corrupt dialogue track must fail the job.
    probe = subprocess.run([job.ffmpeg, '-nostdin', '-hide_banner', '-i', job.target], stderr=subprocess.PIPE)
    return decode(job.ffmpeg, job.target) if b'Audio:' in probe.stderr else None


def prepare(job, lib):
    d = job.directory
    cues = analyze_video_cues(job.ffmpeg, job.target, d, job.ocr)
    save(d / 'cues.json', cues)
    spans = d / 'spans.json'
    if spans.is_file():
        source = measure_source(original_audio(job), json.loads(spans.read_text(encoding='utf8')))
        save(d / 'levels.json', source)
    if job.reference:
        try:
            ref = reference(job)
        except subprocess.CalledProcessError as e:
            ref = {'error': f'Reference analysis failed, {e.cmd[0]} exited {e.returncode}'}
        save(d / 'reference.json', ref)
    catalog = {**lib.list_instruments(), 'sfx': list(lib.search_sfx())}
    save(d / 'library.json', catalog, indent=1)


def render(job, lib):
    d = job.directory
    score = json.loads((d / 'score.json').read_text(encoding='utf-8-sig'))
    cues = json.loads((d / 'cues.json').read_text(encoding='utf8'))
    for file in d.glob('generated-*.wav'):
        lib.sfx[file.stem] = file
    levels = d / 'levels.json'
    source = json.loads(levels.read_text(encoding='utf8')) if levels.is_file() else None
    report = {}
    mix = render_score(score, lib, original_audio(job), cues['duration'], d / 'mix.wav', source=source, report=report)
    ceiling = score.get('master', {}).get('true_peak_db', -1)
    for attempt in range(4):
        mux_preview(job.ffmpeg, job.target, d / 'mix.wav', d / 'film.mp4')
        decoded = decode(job.ffmpeg, d / 'film.mp4')
        encoded = diagnose_audio(decoded, cues['cuts_ms'])
        if encoded['true_peak_db'] <= ceiling:
            break
        if attempt == 3:
            raise ValueError(f'AAC true peak {encoded["true_peak_db"]} dBTP exceeds {ceiling} dBTP')
        tame_encoded_peaks(mix, decoded, ceiling)
        wavfile.write(d / 'mix.wav', RATE, mix)
    report.update(diagnose_audio(mix, cues['cuts_ms']))
    report['encoded'] = encoded
    # Preview and delivery must use the exact same AAC packets, including encoder delay.
    ffmpeg(job.ffmpeg, '-i', d / 'proxy.mp4', '-i', d / 'film.mp4', '-map', '0:v:0', '-map', '1:a:0',
           '-c', 'copy', '-movflags', '+faststart', d / 'preview.mp4')
    save(d / 'report.json', report)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare', 'render'])
    parser.add_argument('directory', type=Path)
    parser.add_argument('target', type=Path)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    parser.add_argument('--reference', type=Path)
    parser.add_argument('--demucs')
    parser.add_argument('--ocr')
    parser.add_argument('--library', type=Path, default=Path(__file__).parent / 'library')
    parser.add_argument('--ensure-defaults', action='store_true')
    job = parser.parse_args()
    job.directory = job.directory.resolve()
    job.directory.mkdir(parents=True, exist_ok=True)
    job.target = job.target.resolve()
    if job.action == 'prepare' and job.ensure_defaults:
        from install_packs import ensure_defaults
        try:
            ensure_defaults(job.library, notify=lambda pack: print('download:' + pack, flush=True))
        except Exception as error:
            sys.exit(f'音源准备失败，请检查网络和素材目录后重试。{error}')
        print('analyze', flush=True)
    try:
        {'prepare': prepare, 'render': render}[job.action](job, Library(job.library))
    except Exception as error:
        sys.exit(f'{type(error).__name__}: {error}')
