"""Run with the audio environment's Python and -I. No API or sample downloads."""
import sys
from pathlib import Path
import tempfile
import unittest
import mido
import numpy as np
from scipy.io import wavfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'runtime/remotion/audio'))
from analysis import RATE, analyze_reference_audio, diagnose_audio, true_peak, loudness, measure_source
from instruments import Library, render_notes
from mix import Timeline, reverse_swell, render_score, balance_music, tame_encoded_peaks


class SoundtrackTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        x = np.zeros(RATE, dtype=np.float32)
        x[2400] = 0.1
        x[37440] = 0.8
        for name in ('sfx/camera/shutter', 'ir/room', 'instruments/keys/test/60'):
            path = self.root / (name + '.wav')
            path.parent.mkdir(parents=True)
            wavfile.write(path, RATE, x)
        self.lib = Library(self.root)

    def test_installed_generaluser_catalog_drives_melodic_and_percussion_tracks(self):
        library = Path(__file__).resolve().parents[1] / 'runtime/remotion/audio/library'
        if not (library / 'instruments/GeneralUser-GS.sf2').is_file():
            self.skipTest('Install the optional GeneralUser GS bank')
        lib = Library(library)
        presets = lib.list_instruments()['presets']['GeneralUser-GS']
        for bank, program, name, key in [(0, 4, 'Tine Electric Piano', 60), (128, 25, '808/909', 36)]:
            self.assertIn({'bank': bank, 'program': program, 'name': name}, presets)
            track = {'instrument': 'GeneralUser-GS', 'bank': bank, 'program': program,
                     'notes': [[100, key, 300, 96]]}
            audio = render_notes(lib, track, RATE)
            self.assertFalse(audio[:4800].any())
            self.assertGreater(np.max(np.abs(audio[4800:])), 0.01)
        with self.assertRaisesRegex(ValueError, 'bank=128, program=99'):
            render_notes(lib, {**track, 'program': 99}, RATE)

    def test_default_packs_render_in_separate_windows_of_one_mix(self):
        root = Path(__file__).resolve().parents[1] / 'runtime/remotion/audio/library'
        if not (root / 'instruments/GeneralUser-GS.sf2').is_file() or not (root / 'sfx/editin').is_dir():
            self.skipTest('Install the default soundtrack packs')
        score = {'tracks': [
            {'id': 'keys', 'instrument': 'GeneralUser-GS', 'bank': 0, 'program': 4,
             'notes': [[1200, 60, 400, 96]]},
            {'id': 'ui', 'clips': [{'sfx': 'editin/whooshes/swipe-clean', 'peak_sec': 0.4}]},
        ]}
        mix = render_score(score, Library(root), None, 2, self.root / 'default.wav')
        self.assertGreater(np.max(np.abs(mix[:RATE])), 0.01)
        self.assertFalse(mix[RATE:RATE+9600].any())
        self.assertGreater(np.max(np.abs(mix[RATE+9600:])), 0.01)

    def test_ui_and_transition_queries_find_grouped_one_shots(self):
        for name in ('whooshes/swipe-fast', 'clicks/menu-select', 'risers/drop-short'):
            path = self.root / 'sfx' / 'editin' / (name + '.wav')
            path.parent.mkdir(parents=True)
            path.write_bytes(self.lib.sfx['camera/shutter'].read_bytes())
        lib = Library(self.root)
        for term in ('transition', '转场'):
            self.assertEqual({s['id'] for s in lib.search_sfx(term)},
                             {'editin/whooshes/swipe-fast', 'editin/risers/drop-short'})
        self.assertEqual([(s['category'], s['peak_offset_ms']) for s in lib.search_sfx('ui')], [('clicks', 780)])

    def test_peak_placement_crops_preroll_and_preserves_the_tail_clock(self):
        self.assertEqual(next(self.lib.search_sfx('camera'))['peak_offset_ms'], 780)
        score = {'tracks': [{'id': 'fx', 'clips': [{'sfx': 'camera/shutter', 'peak_sec': 0.2}]}]}
        audio = render_score(score, self.lib, None, 1, self.root / 'mix.wav')
        self.assertEqual(np.abs(audio[:, 0]).argmax(), 9600)
        self.assertEqual(len(audio), RATE)
        self.assertEqual(diagnose_audio(audio, [200, 900])['sync'],
                         [{'cut_ms': 200, 'error_ms': 0}, {'cut_ms': 900, 'error_ms': None}])
        self.assertLessEqual(true_peak(audio), 10**(-1/20) + 1e-6)

    def test_sidechain_silence_and_automation(self):
        bus = Timeline(2)
        trigger = bus.track('sfx')
        trigger.audio[24000] = 0.6
        music = bus.track('music')
        music.audio[:] = 0.1
        bus.sidechain('sfx', 'music', -6)
        self.assertAlmostEqual(music.audio[24600, 0], 0.05, delta=0.002)
        self.assertAlmostEqual(music.audio[48000, 0], 0.1)
        music.automate('gain_db', [[0, 0], [1, -6]])
        self.assertAlmostEqual(music.audio[48000, 0], 0.05, delta=0.001)
        bus.hard_silence(1.1, 1.5)
        audio = bus.export(self.root / 'bus.wav')
        self.assertFalse(audio[52800:72000].any())
        self.assertGreater(abs(audio[48000, 0]), 0)
        self.assertGreater(abs(audio[80000, 0]), 0)

    def test_dialogue_proxy_balances_music_without_boosting_effects_or_filling_silence(self):
        bus = Timeline(4)
        tone = np.sin(440 * 2 * np.pi * np.arange(RATE) / RATE)[:, None]
        original = bus.track('original').audio
        original[:RATE] = 0.12 * tone
        music = bus.track('piano').audio
        music[:3*RATE] = 0.004 * np.tile(tone, (3, 1))
        fx = bus.track('hit').audio
        fx[2*RATE] = 0.5
        levels = measure_source(original, [{'n': 1, 'start': 0, 'end': 1, 'dialogue': True},
                                           {'n': 2, 'start': 1, 'end': 4, 'dialogue': False}])
        reference = levels['dialogue_proxy_lufs']
        self.assertAlmostEqual(reference, loudness(original[:RATE]), delta=0.1)
        report = balance_music(bus, ['piano'], levels)
        self.assertGreater(report['trim_db'], 20)
        self.assertAlmostEqual(reference - loudness(music[:RATE]), 12, delta=0.5)
        self.assertAlmostEqual(reference - loudness(music[2*RATE:3*RATE]), 6, delta=0.5)
        self.assertFalse(music[3*RATE:].any())
        self.assertEqual(fx[2*RATE, 0], 0.5)
        silent = measure_source(None, levels['shots'])
        self.assertIsNone(silent['dialogue_proxy_lufs'])
        self.assertIsNone(balance_music(bus, ['piano'], silent))

    def test_encoder_peak_at_start_does_not_reduce_the_entire_film(self):
        pcm = np.full((RATE, 2), 0.1, np.float32)
        decoded = pcm.copy()
        decoded[600, 0] = 1.6
        tame_encoded_peaks(pcm, decoded, -1)
        self.assertLess(pcm[600, 0], 0.06)
        self.assertEqual(pcm[600, 0], pcm[600, 1])
        np.testing.assert_array_equal(pcm[RATE//10:], decoded[RATE//10:])

    def test_master_lifts_quiet_recordings_past_the_track_gain_limit(self):
        bus = Timeline(1)
        audio = bus.track('quiet').audio
        audio[:] = 0.002 * np.sin(2*np.pi*440*np.arange(RATE)/RATE)[:, None]
        result = bus.export(self.root / 'quiet.wav')
        self.assertAlmostEqual(diagnose_audio(result, [])['lufs'], -14, delta=0.1)

    def test_midi_drives_real_sample_and_fx(self):
        mid = mido.MidiFile(ticks_per_beat=500)
        track = mid.add_track()
        track.append(mido.Message('note_on', note=60, time=100))
        track.append(mido.Message('note_off', note=60, time=880))
        (self.root / 'midi').mkdir()
        mid.save(self.root / 'midi' / 'phrase.mid')
        lib = Library(self.root)
        spec = {'instrument': 'keys/test', 'midi': 'phrase'}
        clip = render_notes(lib, spec, RATE)
        self.assertEqual(np.abs(clip[:, 0]).argmax(), 42240)
        self.assertAlmostEqual(float(np.max(clip)), 0.8 * 64 / 127, places=5)
        pad = Timeline(2).track('pad')
        pad.place(clip, 0)
        pad.automate('reverb_wet', [[0, 1]], lib.ir['room'])
        self.assertEqual(np.abs(pad.audio[:, 0]).argmax(), 79680)
        self.assertEqual(reverse_swell(clip, 1.5).shape, (72000, 2))

    def test_reference_distinguishes_silence_pulse_and_tone(self):
        silence = np.zeros((RATE*4, 2), np.float32)
        info = analyze_reference_audio(silence)
        self.assertIsNone(info['bpm_estimate'])
        self.assertIsNone(info['key_estimate'])
        self.assertEqual(info['lufs_per_second'], [None]*4)
        silence[::24000] = 0.5
        self.assertEqual(analyze_reference_audio(silence)['bpm_estimate'], 120)
        tone = np.sin(440 * 2 * np.pi * np.arange(RATE)/RATE)
        info = analyze_reference_audio(np.stack([tone, tone], axis=1))
        self.assertAlmostEqual(info['centroid_hz'], 440, delta=2)
        self.assertIsNone(info['key_estimate'])


if __name__ == '__main__':
    unittest.main()
