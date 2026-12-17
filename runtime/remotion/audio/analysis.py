import os
import math
from pathlib import Path
import shutil
import subprocess
import tempfile

import cv2
import numpy as np
import pyloudnorm as pyln
from scipy import signal

RATE = 48000
MAX_SECONDS = 300


def ffmpeg(binary, *args, **options):
    return subprocess.run([binary, '-nostdin', '-v', 'error', '-y', *map(str, args)],
                          check=True, timeout=300, **options)


def decode(binary, file):
    raw = ffmpeg(binary, '-i', file, '-map', '0:a:0', '-t', MAX_SECONDS, '-ar', RATE,
                 '-ac', 2, '-f', 'f32le', '-', stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, 2)


def mux_preview(binary, video, mix, out, gain_db=0):
    ffmpeg(binary, '-i', video, '-i', mix, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
           '-af', f'volume={gain_db}dB,apad', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out)


def analyze_video_cues(binary, target, directory, ocr_lang=None):
    cap = cv2.VideoCapture(str(target))
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not cap.isOpened() or not fps or cap.get(cv2.CAP_PROP_FRAME_COUNT) / fps > MAX_SECONDS + 0.1:
        raise ValueError('Expected a readable video up to 5 minutes')
    if ocr_lang and not shutil.which('tesseract'):
        raise ValueError('OCR requested but Tesseract is not installed')
    previous = None
    frames, cuts, text = [], [], []
    last_text = ''
    while True:
        ok, image = cap.read()
        if not ok:
            break
        pts = cap.get(cv2.CAP_PROP_POS_MSEC)
        if not frames:
            origin = pts
        ms = round(pts - origin, 3)
        if frames and ms <= frames[-1]['ms']:
            raise ValueError('Non-increasing frame timestamps')
        if ms > MAX_SECONDS * 1000:
            raise ValueError('Video exceeds 5 minutes')
        small = cv2.resize(image, (160, 90), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        motion = change = 0
        if previous is not None:
            change = float(cv2.absdiff(previous, small).mean()) / 255
            if change > 0.25:
                cuts.append(ms)
            flow = cv2.calcOpticalFlowFarneback(prev_gray, gray, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            motion = float(np.linalg.norm(flow, axis=2).mean())
        if ocr_lang and (not frames or change > 0.001):
            result = subprocess.run(['tesseract', 'stdin', 'stdout', '-l', ocr_lang, '--psm', '11'],
                                    input=cv2.imencode('.png', image)[1].tobytes(), stdout=subprocess.PIPE,
                                    timeout=15, check=True)
            words = ' '.join(result.stdout.decode('utf8').split())[:512]
            if words != last_text:
                text.append({'ms': ms, 'text': words})
                last_text = words
        frames.append({'frame': len(frames), 'ms': ms, 'flow': round(motion, 4), 'change': round(change, 5)})
        previous, prev_gray = small, gray
    cap.release()
    if not frames:
        raise ValueError('Video has no frames')
    duration = (frames[-1]['ms'] + 1000 / fps) / 1000
    # Use a textfile to avoid platform-specific colon escaping in the filter graph.
    with tempfile.TemporaryDirectory() as tmp:
        Path(tmp, 'stamp.txt').write_text('f=%{eif:n:d:4} | %{eif:floor(t+0.0005):d:2}.%{eif:mod(round(t*1000),1000):d:3}s', encoding='ascii')
        font = ''
        if os.name == 'nt':
            shutil.copyfile(Path(os.environ['WINDIR'], 'Fonts', 'consola.ttf'), Path(tmp, 'font.ttf'))
            font = 'fontfile=font.ttf:'
        vf = f"setpts=PTS-STARTPTS,scale='min(640,iw)':-2,drawtext={font}textfile=stamp.txt:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.75:x=8:y=8"
        ffmpeg(binary, '-i', target, '-map', '0:v:0', '-vf', vf, '-fps_mode', 'passthrough', '-an', '-preset', 'veryfast',
               '-c:v', 'libx264', '-crf', '24', directory / 'proxy.mp4', cwd=tmp)
    return {'duration': duration, 'fps': fps, 'cuts_ms': cuts, 'frames': frames, 'ocr_changes': text if ocr_lang else None}


def db(value):
    return round(20 * math.log10(max(1e-9, float(value))), 3)


def peak(audio):
    return float(np.max(np.abs(audio)))


def loudness(audio):
    if len(audio) < RATE * 0.4 or not peak(audio):
        return None
    value = pyln.Meter(RATE).integrated_loudness(audio)
    return round(float(value), 2) if np.isfinite(value) else None


def measure_source(audio, spans):
    # The original is one mixed track. A dialogue shot is a proxy, not an isolated vocal stem.
    rows = []
    for i, span in enumerate(spans):
        start = max(span['start'], spans[i-1]['end']) if i else span['start']
        end = min(span['end'], spans[i+1]['start']) if i+1 < len(spans) else span['end']
        part = audio[round(start*RATE):round(end*RATE)] if audio is not None else None
        level = loudness(part) if part is not None else None
        rows.append({**span, 'lufs': level, 'peak_dbfs': db(peak(part)) if level is not None else None})
    speech = [r['lufs'] for r in rows if r['dialogue'] and r['lufs'] is not None and r['lufs'] > -50]
    return {'dialogue_proxy_lufs': round(float(np.median(speech)), 2) if speech else None,
            'shots': rows}


def peak_windows(audio):
    # Overlap the filter at block boundaries. Keep a stereo-linked 10 ms envelope for AAC correction.
    step = 5 * RATE
    windows = []
    for i in range(0, len(audio), step):
        guard = min(i, 32)
        block = signal.resample_poly(audio[i-guard:i+step+32], 4, 1, axis=0)
        samples = np.max(np.abs(block[guard*4:(guard+step)*4]), axis=1)
        windows.append(np.maximum.reduceat(samples, np.arange(0, len(samples), 4 * RATE // 100)))
    return np.concatenate(windows)


def true_peak(audio):
    return float(peak_windows(audio).max())


def spectral(audio):
    n = 8192
    power = np.zeros(n // 2 + 1)
    for i in range(0, len(audio), RATE):
        block = audio[i:i+RATE]
        _, density = signal.welch(block, RATE, nperseg=min(n, len(block)), nfft=n, axis=0)
        power += density.mean(axis=1)
    return np.fft.rfftfreq(n, 1/RATE), power / max(power.sum(), 1e-20)


def transients(audio):
    step = RATE // 1000
    samples = np.max(np.abs(audio), axis=1)
    envelope = np.maximum.reduceat(samples, np.arange(0, len(samples), step))
    # Compare short-term peaks to the preceding 50 ms rather than to silence.
    baseline = signal.lfilter(np.ones(50) / 50, [1], envelope)
    strength = np.maximum(0, envelope - baseline)
    indices, _ = signal.find_peaks(np.r_[0, strength, 0], distance=65, prominence=max(0.005, strength.max() * 0.12))
    return indices - 1, strength


def analyze_reference_audio(audio):
    freq, power = spectral(audio)
    _, onset = transients(audio)
    corr = signal.correlate(onset, onset)[len(onset)-1:]
    lags = np.arange(300, min(len(corr), 1001))
    bpm = None
    if len(lags) and corr[0] > 0:
        lag = lags[np.argmax(corr[lags])]
        if corr[lag] > 0.15 * corr[0]:
            bpm = round(60000 / int(lag), 1)
    use = (freq >= 60) & (freq < 2000)
    pitches = np.rint(69 + 12 * np.log2(freq[use]/440)).astype(int) % 12
    chroma = np.bincount(pitches, np.sqrt(power[use]), minlength=12)
    profiles = {'major': [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],
                'minor': [6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17]}
    key = None
    if chroma.std() > 0 and np.count_nonzero(chroma > chroma.max() * 0.1) >= 3:
        score, key = max((np.corrcoef(chroma, np.roll(profile, i))[0, 1], f'{name} {mode}')
                         for mode, profile in profiles.items() for i, name in enumerate('C C# D D# E F F# G G# A A# B'.split()))
        if score < 0.5:
            key = None
    return {'bpm_estimate': bpm, 'key_estimate': key, 'centroid_hz': round(float(freq @ power)),
            'lufs_per_second': [loudness(audio[i:i+RATE]) for i in range(0, len(audio), RATE)]}


def diagnose_audio(audio, cuts_ms):
    freq, power = spectral(audio)
    low = float(power[freq < 150].sum())
    high = float(power[(freq >= 2000) & (freq <= 6000)].sum())
    peaks, _ = transients(audio)
    sync = []
    for cut in cuts_ms:
        nearest = int(peaks[np.argmin(abs(peaks-cut))]) if len(peaks) else None
        sync.append({'cut_ms': cut, 'error_ms': round(nearest-cut, 3) if nearest is not None and abs(nearest-cut) <= 500 else None})
    return {'lufs': loudness(audio), 'true_peak_db': db(true_peak(audio)), 'clipped_samples': int((np.abs(audio) >= 1).sum()),
            'low_fraction': round(low, 4), 'presence_fraction': round(high, 4), 'sync': sync,
            'warnings': [name for name, flag in [('low-heavy', low > 0.65), ('presence-heavy', high > 0.35)] if flag]}
