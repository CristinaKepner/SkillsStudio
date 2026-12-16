"""Exercise first use without contacting GitHub or using a developer's audio library."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'runtime/remotion/audio'))
import install_packs as packs


def digest(data):
    return hashlib.sha256(data).hexdigest()


class FirstUseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.bank = self.root / 'instruments/GeneralUser-GS.sf2'
        self.hit = self.root / 'sfx/editin/clicks/hit.wav'
        archive = io.BytesIO()
        with ZipFile(archive, 'w') as z:
            z.writestr('editin-revision/sounds/clicks/hit.wav', b'hit')
            z.writestr('editin-revision/sounds/whooshes/slide.wav', b'slide')
            z.writestr('editin-revision/sounds/../../other.wav', b'ignored')
        data = archive.getvalue()
        self.enterContext(patch.object(packs, 'GENERALUSER', [('GeneralUser-GS.sf2', 'id', 4, digest(b'bank'))]))
        self.enterContext(patch.object(packs, 'EDITIN', {'clicks/hit.wav': digest(b'hit'), 'whooshes/slide.wav': digest(b'slide')}))
        self.enterContext(patch.dict(packs.PACKS, {'editin': ('editin', digest(data))}))
        self.blob = self.enterContext(patch.object(packs, 'fetch_blob', return_value=b'bank'))
        self.zip = self.enterContext(patch.object(packs, 'fetch', return_value=data))

    def test_download_once_then_repair_only_the_missing_pack(self):
        events = []
        packs.ensure_defaults(self.root, notify=events.append)
        self.assertEqual(self.bank.read_bytes(), b'bank')
        self.assertEqual(self.hit.read_bytes(), b'hit')
        self.assertFalse((self.root / 'sfx/other.wav').exists())
        self.assertCountEqual(events, ['generaluser', 'editin'])
        events.clear()
        packs.ensure_defaults(self.root, notify=events.append)
        self.assertEqual(events, [])
        self.blob.assert_called_once()
        self.zip.assert_called_once()
        self.hit.unlink()
        packs.ensure_defaults(self.root, notify=events.append)
        self.assertEqual(events, ['editin'])
        self.assertEqual(self.hit.read_bytes(), b'hit')
        self.blob.assert_called_once()
        self.assertEqual(self.zip.call_count, 2)

    def test_concurrent_projects_share_downloads(self):
        with ThreadPoolExecutor(2) as pool:
            list(pool.map(packs.ensure_defaults, [self.root, self.root]))
        self.blob.assert_called_once()
        self.zip.assert_called_once()
        self.assertEqual(self.hit.read_bytes(), b'hit')

    def test_failure_does_not_publish_bad_audio_or_replace_local_files(self):
        self.zip.side_effect = [b'truncated', self.zip.return_value]
        with self.assertRaisesRegex(ValueError, 'SHA256'):
            packs.ensure_defaults(self.root)
        self.assertFalse(self.hit.exists())
        packs.ensure_defaults(self.root)
        self.assertEqual(self.hit.read_bytes(), b'hit')
        self.bank.write_bytes(b'custom')
        with self.assertRaisesRegex(ValueError, 'Refusing'):
            packs.ensure_defaults(self.root)
        self.assertEqual(self.bank.read_bytes(), b'custom')
