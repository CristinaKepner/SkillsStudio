import math
from pathlib import Path
import re
import subprocess
import tempfile

import mido
import numpy as np
from pedalboard.io import AudioFile
from scipy import signal
from tinysoundfont import Synth

from analysis import RATE, MAX_SECONDS, spectral


def read_sample(file):
    with AudioFile(str(file)) as src:
        if src.duration > MAX_SECONDS or src.num_channels > 2:
            raise ValueError('Expected mono or stereo sample up to 5 minutes')
        x = src.read(src.frames).T
        if src.samplerate != RATE:
            x = signal.resample_poly(x, RATE, int(src.samplerate), axis=0)
        return np.broadcast_to(x, (len(x), 2))


def peak_index(x):
    return int(np.argmax(np.max(np.abs(x), axis=1)))


def files(root, extensions):
    return {p.relative_to(root).with_suffix('').as_posix(): p for p in sorted(root.rglob('*'))
            if p.suffix.lower() in extensions and p.is_file() and p.resolve().is_relative_to(root.resolve())}


class Library:
    def __init__(self, root):
        self.sfx = files(root / 'sfx', {'.wav', '.flac', '.ogg'})
        self.ir = files(root / 'ir', {'.wav'})
        self.midi = files(root / 'midi', {'.mid', '.midi'})
        self.banks = files(root / 'instruments', {'.sf2', '.sf3', '.sfz'})
        self.multisamples = {}
        for name, file in files(root / 'instruments', {'.wav'}).items():
            group, _, key = name.rpartition('/')
            if group and key.isdecimal():
                self.multisamples.setdefault(group, {})[int(key)] = file

    def list_instruments(self):
        presets = {}
        general = self.banks.get('GeneralUser-GS')
        if general and general.suffix.lower() == '.sf2':
            synth = Synth(samplerate=RATE)
            sf = synth.sfload(str(general))
            presets['GeneralUser-GS'] = [
                {'bank': bank, 'program': program, 'name': name}
                for bank in range(129) for program in range(128)
                if (name := synth.sfpreset_name(sf, bank, program))
            ]
        return {'presets': presets, 'synth': ['saw', 'pulse', 'fm', 'sub', 'granular'],
                'samples': {name: sorted(keys) for name, keys in self.multisamples.items()},
                'banks': {name: file.suffix for name, file in self.banks.items()},
                'midi': list(self.midi), 'ir': list(self.ir)}

    def search_sfx(self, query=''):
        synonyms = {'keyboard': 'typing', 'mouse': 'click', 'paper': 'page-turn card', 'camera': 'shutter',
                    'swipe': 'whoosh', 'wood': 'knock', 'hit': 'impact', 'ocean': 'sea',
                    'transition': 'whoosh swipe riser impact glitch', 'ui': 'interface click notification menu beep pop'}
        aliases = {'转场': 'transition', '界面': 'ui', '点击': 'click', '滑动': 'swipe', '通知': 'notification'}
        terms = {aliases.get(term, term) for term in re.findall(r'\w+', query.lower())}
        for term in list(terms):
            terms.update(synonyms.get(term, '').split())
        for name, file in self.sfx.items():
            if terms and not any(term in name.lower() for term in terms):
                continue
            audio = read_sample(file)
            freq, power = spectral(audio)
            category = file.parent.name if name.startswith('editin/') else re.sub(r'[-_]?\d+$', '', file.stem)
            yield {'id': name, 'category': category,
                   'duration_ms': round(len(audio) / 48, 2), 'peak_offset_ms': round(peak_index(audio) / 48, 3),
                   'brightness': round(float(power[freq > 3000].sum()), 3)}


def poly_blep(t, dt):
    return np.maximum(1 - (1 - t) / dt, 0)**2 - np.maximum(1 - t / dt, 0)**2


def voice(lib, track, key, length):
    name = track['instrument']
    if name in lib.multisamples:
        samples = lib.multisamples[name]
        root = min(samples, key=lambda k: abs(k-key))
        x = read_sample(samples[root])
        ratio = 2**((key-root)/12)
        if ratio > 4 or ratio < 0.25:
            raise ValueError('Note too far from recorded instrument range')
        return signal.resample_poly(x[:math.ceil(length*ratio)], 1000, round(1000*ratio), axis=0)[:length]
    f = 440 * 2**((key-69)/12)
    dt = f / RATE
    t = np.arange(length) * dt
    phase = t % 1
    if name == 'granular':
        x = read_sample(lib.sfx[track['grain']])
        size = min(len(x), 3840)
        out = np.zeros((length+size, 2), np.float32)
        rng = np.random.default_rng(key)
        for start in range(0, length, max(1, size//3)):
            pos = rng.integers(len(x)-size+1)
            out[start:start+size] += x[pos:pos+size] * np.hanning(size)[:, None]
        return out[:length]
    if name == 'saw':
        wave = 2 * phase - 1 - poly_blep(phase, dt)
    elif name == 'pulse':
        wave = np.where(phase < 0.5, 1, -1) + poly_blep(phase, dt) - poly_blep((phase + 0.5) % 1, dt)
    elif name == 'fm':
        wave = np.sin(2*np.pi*t + 2*np.sin(4*np.pi*t) * np.exp(-t/f*16))
    elif name == 'sub':
        wave = np.sin(2*np.pi*t)
    else:
        raise ValueError(f'Unknown instrument {name}')
    return np.repeat(wave.astype(np.float32)[:, None], 2, axis=1)


def score_events(lib, track):
    if 'midi' in track:
        elapsed = 0
        for event in mido.MidiFile(lib.midi[track['midi']]):
            elapsed += event.time
            if event.type in ('note_on', 'note_off', 'control_change'):
                yield round(elapsed*RATE), event
        return
    for ms, key, duration, velocity in track['notes']:
        if not (0 <= ms <= MAX_SECONDS*1000 and 0 < duration <= 60000):
            raise ValueError('Note time/duration in ms out of range')
        yield round(ms*48), mido.Message('note_on', note=key, velocity=velocity)
        yield round((ms+duration)*48), mido.Message('note_off', note=key)
    for ms, number, value in track.get('cc', []):
        if not 0 <= ms <= MAX_SECONDS*1000:
            raise ValueError('CC time in ms out of range')
        yield round(ms*48), mido.Message('control_change', control=number, value=value)


def render_bank(path, track, events, n):
    preset, bank = track.get('program', 0), track.get('bank', 0)
    if path.suffix.lower() == '.sf2':
        synth = Synth(samplerate=RATE)
        sf = synth.sfload(str(path))
        if synth.sfpreset_name(sf, bank, preset) is None:
            raise ValueError(f'Unknown {path.stem} bank={bank}, program={preset}. Check the preset catalog.')
        output = np.zeros((n, 2), np.float32)
        cursor = 0
        synth.program_select(0, sf, bank, preset)
        for at, event in events:
            if at >= n:
                break
            if at > cursor:
                output[cursor:at] = np.frombuffer(synth.generate(at-cursor), np.float32).reshape(-1, 2)
                cursor = at
            if event.type == 'control_change':
                synth.control_change(0, event.control, event.value)
            elif event.type == 'note_on' and event.velocity:
                synth.noteon(0, event.note, event.velocity)
            else:
                synth.noteoff(0, event.note)
        if n > cursor:
            output[cursor:] = np.frombuffer(synth.generate(n-cursor), np.float32).reshape(-1, 2)
        return output
    with tempfile.TemporaryDirectory() as tmp:
        mid, wav = Path(tmp, 'score.mid'), Path(tmp, 'audio.wav')
        midi = mido.MidiFile(ticks_per_beat=500)
        part = midi.add_track()
        part.append(mido.Message('control_change', control=0, value=bank))
        part.append(mido.Message('program_change', program=preset))
        last = 0
        for at, event in events:
            tick = round(at / 48)
            part.append(event.copy(time=tick-last, channel=0))
            last = tick
        midi.save(mid)
        command = (['sfizz_render', '--sfz', path, '--midi', mid, '--wav', wav, '--samplerate', str(RATE)]
                   if path.suffix.lower() == '.sfz' else ['fluidsynth', '-ni', '-r', str(RATE), '-F', wav, path, mid])
        subprocess.run(command, check=True, timeout=90, stdout=subprocess.DEVNULL)
        return read_sample(wav)[:n]


def render_notes(lib, track, n):
    events = sorted(score_events(lib, track), key=lambda pair: pair[0])
    if not events or len(events) > 8192:
        raise ValueError('Expected 1 to 8192 score events')
    name = track['instrument']
    if name in lib.banks:
        return render_bank(lib.banks[name], track, events, n)
    out = np.zeros((n, 2), np.float32)
    active = {}
    attack, release = track.get('envelope_ms', [5, 80])
    if not (0 <= attack <= 60000 and 0 <= release <= 60000):
        raise ValueError('Invalid envelope')
    volume = [(0, 1)]
    for at, event in events:
        if event.type == 'control_change':
            if event.control not in (7, 11):
                raise ValueError('Use a SoundFont for CC other than volume/expression')
            volume.append((at, event.value / 127))
            continue
        key = (event.channel, event.note)
        if event.type == 'note_on' and event.velocity:
            active.setdefault(key, []).append((at, event.velocity))
        elif active.get(key):
            start, velocity = active[key].pop(0)
            length = min(at + round(release * 48), n) - start
            if length <= 0:
                continue
            audio = voice(lib, track, event.note, length)
            end = len(audio)
            if end:
                sustain_end = min(end-1, at-start)
                env = np.interp(np.arange(end), [0, min(sustain_end, attack*48), sustain_end, end-1], [0, 1, 1, 0])
                out[start:start+end] += audio * env[:, None] * velocity / 127
    if len(volume) > 1:
        out *= np.interp(np.arange(n), *zip(*volume))[:, None]
    return out
