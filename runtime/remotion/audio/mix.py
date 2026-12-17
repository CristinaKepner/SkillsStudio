import numpy as np
import pedalboard as fx
from scipy import signal, ndimage
from scipy.io import wavfile

from analysis import RATE, MAX_SECONDS, loudness, peak, peak_windows, true_peak
from instruments import peak_index, read_sample, render_notes


def seconds(t):
    if not 0 <= t <= MAX_SECONDS + 1:
        raise ValueError('Time out of range (seconds)')
    return round(t * RATE)


def gain(db):
    return 10 ** (np.clip(db, -120, 24) / 20)


def reverse_swell(audio_clip, duration):
    n = seconds(duration)
    if not n:
        raise ValueError('Swell must have positive duration')
    padded = np.zeros((n, 2), np.float32)
    padded[:min(n, len(audio_clip))] = audio_clip[:n]
    return fx.Reverb(room_size=0.9, wet_level=0.8, dry_level=0.15)(padded.T, RATE).T[::-1].copy()


class Track:
    def __init__(self, n):
        self.audio = np.zeros((n, 2), np.float32)

    def place(self, clip, start_sample):
        src, dst = max(0, -start_sample), max(0, start_sample)
        count = min(len(clip)-src, len(self.audio)-dst)
        if count > 0:
            self.audio[dst:dst+count] += clip[src:src+count]

    def place_at_peak(self, clip, target_sec):
        self.place(clip, seconds(target_sec) - peak_index(clip))

    def automate(self, param, points, impulse=None):
        time, values = zip(*points)
        times = [seconds(t) for t in time]
        if any(a >= b for a, b in zip(times, times[1:])) or not np.isfinite(values).all():
            raise ValueError('Use increasing automation times and finite values')
        x = self.audio
        if param == 'lowpass_hz':
            filt = fx.LadderFilter(mode=fx.LadderFilter.Mode.LPF24)
            for i in range(0, len(x), 480):
                filt.cutoff_hz = float(np.clip(np.interp(i, times, values), 20, 20000))
                x[i:i+480] = filt(x[i:i+480].T, RATE, reset=False).T
            return
        curve = np.interp(np.arange(len(x)), times, values).astype(np.float32)[:, None]
        if param == 'gain_db':
            x *= gain(curve)
        elif param == 'reverb_wet':
            if impulse:
                ir = read_sample(impulse)
                ir = ir / max(float(np.linalg.norm(ir, axis=0).max()), 1e-8)
                wet = signal.oaconvolve(x, ir, axes=0)[:len(x)]
            else:
                wet = fx.Reverb(dry_level=0, wet_level=1)(x.T, RATE).T
            x += (wet-x) * np.clip(curve, 0, 1)
        else:
            raise ValueError(f'Unsupported automation: {param}')

    def process(self, spec, lib):
        effects = {'compressor': fx.Compressor, 'chorus': fx.Chorus, 'delay': fx.Delay,
                   'highpass': fx.HighpassFilter, 'lowpass': fx.LowpassFilter, 'ladder': fx.LadderFilter}
        for name, options in spec.get('fx', {}).items():
            for key, value in options.items():
                if not np.isfinite(value) or abs(value) > 24000:
                    raise ValueError(f'Invalid {name}.{key}')
                if key == 'delay_seconds' and not 0 <= value <= 5:
                    raise ValueError('Delay must be between 0 and 5 seconds')
                if key == 'feedback' and not -1 < value < 1:
                    raise ValueError('Feedback must be below unity')
            self.audio = effects[name](**options)(self.audio.T, RATE).T
        automation = dict(spec.get('automation', {}))
        impulse = lib.ir[spec['ir']] if 'ir' in spec else None
        if impulse:
            automation.setdefault('reverb_wet', [[0, 0.2]])
        for param, points in automation.items():
            self.automate(param, points, impulse)
        self.audio *= gain(spec.get('gain_db', 0))


class Timeline:
    def __init__(self, duration):
        self.n = seconds(duration)
        self.tracks = {}
        self.gaps = []

    def track(self, name):
        if name in self.tracks:
            raise ValueError(f'Duplicate track: {name}')
        self.tracks[name] = Track(self.n)
        return self.tracks[name]

    def sidechain(self, trigger, target, depth_db=-3):
        if trigger == target or not -36 <= depth_db <= 0:
            raise ValueError('Expected distinct tracks, depth in [-36, 0]')
        src = self.tracks[trigger].audio
        env = np.maximum.reduceat(np.max(np.abs(src), axis=1), np.arange(0, self.n, 48))
        held = ndimage.maximum_filter1d(np.clip(env / 0.08, 0, 1), 100, origin=32)
        duck = ndimage.gaussian_filter1d(held, 12)
        self.tracks[target].audio *= np.repeat(gain(depth_db * duck), 48)[:self.n, None]

    def hard_silence(self, start_sec, end_sec, fade_ms=40):
        if start_sec >= end_sec or not 0 <= fade_ms <= 10000:
            raise ValueError('Invalid silence interval')
        self.gaps.append((seconds(start_sec), min(self.n, seconds(end_sec)), round(fade_ms*48)))

    def export(self, path, target_lufs=-14, true_peak_db=-1):
        if not (-36 <= target_lufs <= -8 and -12 <= true_peak_db <= -0.3):
            raise ValueError('Mastering target outside allowed range')
        mix = np.zeros((self.n, 2), np.float32)
        for track in self.tracks.values():
            mix += track.audio
        for start, end, fade in self.gaps:
            if start >= self.n:
                continue
            pre, post = min(start, fade), min(self.n-end, fade)
            mix[start-pre:start] *= np.linspace(1, 0, pre)[:, None]
            mix[start:end] = 0
            mix[end:end+post] *= np.linspace(0, 1, post)[:, None]
        if not np.isfinite(mix).all() or not peak(mix):
            raise ValueError('Empty or invalid mix')
        level = loudness(mix)
        if level is not None:
            mix *= 10 ** ((target_lufs - level) / 20)
        ceiling = gain(true_peak_db)
        knee = 0.85 * ceiling
        hot = np.abs(mix) > knee
        span = ceiling - knee
        mix[hot] = np.sign(mix[hot]) * (knee + span * np.tanh((np.abs(mix[hot])-knee) / span))
        mix *= min(1, ceiling / true_peak(mix))
        wavfile.write(path, RATE, mix)
        return mix


def tame_encoded_peaks(mix, encoded, ceiling_db):
    peaks = peak_windows(encoded)
    ceiling = gain(ceiling_db)
    scale = np.ones(len(peaks))
    hot = peaks > ceiling
    scale[hot] = gain(ceiling_db - 0.5) / peaks[hot]
    # Hold through the offending window, then interpolate in and out across its neighbours.
    scale = ndimage.minimum_filter1d(scale, 3)
    centers = (np.arange(len(scale)) + 0.5) * (RATE // 100)
    mix *= np.interp(np.arange(len(mix)), centers, scale)[:, None]


def balance_music(bus, music, source, offset_db=0):
    reference = source['dialogue_proxy_lufs']
    if reference is None or not music:
        return None
    if not -6 <= offset_db <= 6:
        raise ValueError('music_offset_db must be between -6 and 6')
    bed = np.zeros((bus.n, 2), np.float32)
    for name in music:
        bed += bus.tracks[name].audio
    level = loudness(bed)
    if level is None:
        return None
    # One common trim preserves orchestration and relative dynamics across the entire score.
    trim = float(np.clip(reference - 6 + offset_db - level, -30, 30))
    duck = np.ones(bus.n, np.float32)
    for row in source['shots']:
        if not row['dialogue'] or row['lufs'] is None or row['lufs'] <= -50:
            continue
        start, end = min(bus.n, seconds(row['start'])), min(bus.n, seconds(row['end']))
        attack, release = min(start, round(0.08 * RATE)), min(bus.n-end, round(0.3 * RATE))
        depth = gain(-6)
        duck[start:end] = depth
        for region, low, high in [(duck[start-attack:start], 1, depth), (duck[end:end+release], depth, 1)]:
            np.minimum(region, np.linspace(low, high, len(region)), out=region)
    bed.fill(0)
    for name in music:
        track = bus.tracks[name].audio
        track *= 10 ** (trim / 20)
        track *= duck[:, None]
        bed += track
    return {'dialogue_proxy_lufs': reference, 'before_lufs': level, 'after_lufs': loudness(bed),
            'trim_db': round(trim, 2), 'dialogue_duck_db': -6}


def render_score(score, lib, original, duration, output, *, source=None, report=None):
    bus = Timeline(duration)
    tracks = score['tracks']
    if not 1 <= len(tracks) <= 24 or len(tracks)*duration > 1800:
        raise ValueError('Use 1-24 tracks and at most 1800 track-seconds')
    if original is not None:
        bus.track('original').place(original, 0)
    audible = False
    music = []
    for spec in tracks:
        if spec['id'] == 'original':
            raise ValueError('original is reserved')
        track = bus.track(spec['id'])
        role = spec.get('role', 'music' if 'instrument' in spec and 'peak_sec' not in spec else 'sfx')
        if role not in ('music', 'sfx'):
            raise ValueError('Track role must be music or sfx')
        if role == 'music':
            music.append(spec['id'])
        if 'instrument' in spec:
            clip = render_notes(lib, spec, bus.n)
            if 'reverse_sec' in spec:
                clip = reverse_swell(clip, spec['reverse_sec'])
            if 'peak_sec' in spec:
                track.place_at_peak(clip, spec['peak_sec'])
            else:
                track.place(clip, seconds(spec.get('start_sec', 0)))
        for item in spec.get('clips', []):
            clip = read_sample(lib.sfx[item['sfx']])
            if 'trim' in item:
                start, end = item['trim']
                clip = clip[seconds(start):seconds(end)]
            if 'reverse_sec' in item:
                clip = reverse_swell(clip, item['reverse_sec'])
            clip = clip * np.float32(gain(item.get('gain_db', 0)))
            if 'peak_sec' in item:
                track.place_at_peak(clip, item['peak_sec'])
            else:
                track.place(clip, seconds(item['start_sec']))
        track.process(spec, lib)
        audible |= peak(track.audio) > 0
    if not audible:
        raise ValueError('The new tracks are silent')
    balancing = source and source['dialogue_proxy_lufs'] is not None and original is not None
    if balancing:
        balance = balance_music(bus, music, source, score.get('music_offset_db', 0))
        if report is not None:
            report['music_balance'] = balance
    for rule in score.get('sidechain', []):
        if balancing and rule[0] == 'original' and rule[1] in music:
            continue
        bus.sidechain(*rule)
    for gap in score.get('silence', []):
        bus.hard_silence(*gap)
    return bus.export(output, **score.get('master', {}))
