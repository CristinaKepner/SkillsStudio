"""Install GeneralUser GS and CC0 effects. Run with -I outside the library directory."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import os
import time
import gzip
import hashlib
from http.client import IncompleteRead
import io
import json
from pathlib import Path
import re
import tempfile
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile
from pedalboard.io import AudioFile

PACKS = {
    'editin': ('editin-labs/free-sound-effects-for-video/zip/c44b4dd66517521f74b8b5ebb508db2a459239f4', 'fdc1b7d5f154bea819e9c2d18a9adfb16f6a0b89d9c31d90b477bb58471dd956'),
    'interface': ('Calinou/kenney-interface-sounds/zip/4596a49eaf5a533948d49a47467f606bcdea70ff', '455fef659eac83c1acc90ec186a04f36fa3235066c8d15745f797801b34b94cc'),
    'kenney': ('ismetcabbar9-oss/kenney-audio-assets/zip/b7729283e47d38f203d85560cfda5b2c1fd6fc7e', 'e4325a91bc671e925ae975765f6dcf9ec5c22d5f03def5a1f8ad43052e64c161'),
    'foley': ('constructive-io/media-engine-library-foley/zip/34efd0022ff71510c8c8462722c5673a1f3d8aa3', 'b90ae0d56b346f7ae10b14c3b1bb7accba7d6555a248498d51a3fe576efb16dd'),
}
VSCO = 'sgossner/VSCO-2-CE'
REV = '440300901dfe9275fd84e0b7763af1f8443ae62e'
ZONES = {'keys/upright': 'Keys/Upright Nr1', 'strings/violin': 'Strings/Violin Section/susVib',
         'strings/cello-pizz': 'Strings/Cello Section/pizzT', 'strings/harp': 'Strings/Harp',
         'winds/flute': 'Woodwinds/Flute/susNV', 'brass/trumpet': 'Brass/Trumpet/sus'}


def fetch(url):
    for attempt in range(4):
        try:
            request = Request(url, headers={'Accept-Encoding': 'gzip'})
            with urlopen(request, timeout=35) as response:
                data = response.read(64 << 20)
                if int(response.headers.get('Content-Length', len(data))) != len(data):
                    raise OSError('Truncated asset')
                return gzip.decompress(data) if response.headers.get('Content-Encoding') == 'gzip' else data
        except (OSError, IncompleteRead) as error:
            if attempt == 3:
                print(url, error, flush=True)
                raise


def archive_data(name, url, checksum):
    data = fetch(url)
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f'Unexpected SHA256 for {name}')
    return io.BytesIO(data)


def install_pack(name):
    if name == 'voxengo':
        url = 'https://www.voxengo.com/files/impulses/IMreverbs.zip'
        checksum = '712e6baeca7a0ed04934d84a1a2cdbb6501c63bd851c33588ad0d3de22390588'
        target = root / 'ir' / name
    else:
        source, checksum = PACKS[name]
        url = 'https://codeload.github.com/' + source
        target = root / 'sfx' / name
    if target.is_dir():
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(archive_data(name, url, checksum)) as archive, tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        stage = Path(tmp) / name
        stage.mkdir()
        for file in archive.namelist():
            if name == 'voxengo':
                assert Path(file).name == file
                (stage / file).write_bytes(archive.read(file))
                continue
            if not file.endswith(('.ogg', '.flac', '.wav')) or 'Jingle sounds' in file:
                continue
            label = re.sub(r'[^a-z0-9]+', '-', re.sub(r'([a-z])([A-Z])', r'\1-\2', Path(file).stem).lower())
            if not label.strip('-'):
                continue
            with AudioFile(io.BytesIO(archive.read(file))) as src:
                with AudioFile(str(stage / (label + '.wav')), 'w', src.samplerate, src.num_channels) as dst:
                    dst.write(src.read(src.frames))
        count = len(list(stage.rglob('*.wav')))
        if not count:
            raise ValueError(f'Unexpected WAV count for {name}: {count}')
        stage.rename(target)
        print(name, count, flush=True)


def fetch_blob(blob):
    data = bytearray()
    for _ in range(4):
        headers = {'Accept': 'application/vnd.github.raw+json', 'Range': f'bytes={len(data)}-'}
        try:
            with urlopen(Request(blob['url'], headers=headers), timeout=25) as response:
                if response.status == 200:
                    data.clear()
                while chunk := response.read(65536):
                    data.extend(chunk)
        except (OSError, IncompleteRead):
            continue
        if len(data) == blob['size']:
            return data
    raise OSError('Incomplete sample: ' + blob['path'])


# GeneralUser GS 2.0.3, mrbumpy409/GeneralUser-GS@684543d5e5efaef08d02be50dcda8d552478fa60
GENERALUSER = (
    ('GeneralUser-GS.LICENSE.txt', 'f8fc9c58d7574f2b0ce6cea86ff49192540bcc33', 2317,
     '7b32efefdf95ce38a043799f0659853ddc00fbaa14d8c50f0aca16b9b8b405be'),
    ('GeneralUser-GS.sf2', '298b552d2e9d1307e03e5c5c99d2c046aaed9ec3', 32319396,
     '9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe'),
)


EDITIN = {name: digest for digest, name in (line.split('  ', 1) for line in
          Path(__file__).with_name('editin.sha256').read_text(encoding='ascii').splitlines())}
DEFAULTS = ('generaluser', 'editin')


def missing(target, checksum):
    if not target.exists():
        return True
    with target.open('rb') as file:
        if hashlib.file_digest(file, 'sha256').hexdigest() != checksum:
            raise ValueError(f'Refusing to overwrite a different file: {target}')
    return False


def publish(library, target, data, checksum):
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f'Unexpected SHA256 for {target.name}')
    target.parent.mkdir(parents=True, exist_ok=True)
    # Never expose partially written files to another project's library scan.
    with tempfile.TemporaryDirectory(dir=library) as tmp:
        staged = Path(tmp) / target.name
        staged.write_bytes(data)
        staged.rename(target)


@contextmanager
def download_lock(library):
    # Each project has its own Python worker. Closing the file also releases the lock on cancellation.
    library.mkdir(parents=True, exist_ok=True)
    with (library / '.download.lock').open('a+b') as file:
        if os.name == 'nt':
            import msvcrt
            deadline = time.monotonic() + 600
            while True:
                try:
                    file.seek(0)
                    msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except PermissionError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError('Timed out waiting for the sound library')
                    time.sleep(0.25)
        else:
            import fcntl
            fcntl.flock(file, fcntl.LOCK_EX)
        yield


def ensure_defaults(library, packs=DEFAULTS, notify=lambda name: None):
    instruments = library / 'instruments'
    effects = library / 'sfx' / 'editin'
    def pending():
        bank = [entry for entry in GENERALUSER if 'generaluser' in packs and missing(instruments / entry[0], entry[3])]
        wavs = [name for name, checksum in EDITIN.items() if 'editin' in packs and missing(effects / name, checksum)]
        return bank, wavs

    if not any(pending()):
        return
    with download_lock(library):
        bank, wavs = pending()
        if bank:
            notify('generaluser')
            for name, blob_id, size, checksum in bank:
                data = fetch_blob({'url': f'https://api.github.com/repos/mrbumpy409/GeneralUser-GS/git/blobs/{blob_id}',
                                   'size': size, 'path': name})
                publish(library, instruments / name, data, checksum)
        if wavs:
            notify('editin')
            source, checksum = PACKS['editin']
            with ZipFile(archive_data('editin', 'https://codeload.github.com/' + source, checksum)) as archive:
                entries = {file.partition('/sounds/')[2]: file for file in archive.namelist() if '/sounds/' in file}
                for name in wavs:
                    publish(library, effects / name, archive.read(entries[name]), EDITIN[name])


def install_instruments(starter):
    tree = json.loads(fetch(f'https://api.github.com/repos/{VSCO}/git/trees/{REV}?recursive=1'))['tree']
    def sample(item):
        key, blob = item
        path = root / 'instruments' / key
        if path.exists():
            return
        data = fetch_blob(blob) if starter else fetch(f'https://cdn.jsdelivr.net/gh/{VSCO}@{REV}/' + quote(blob['path']))
        if hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest() != blob['sha']:
            raise ValueError('Sample checksum mismatch: ' + key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
            temp = Path(tmp) / 'sample.wav'
            temp.write_bytes(data)
            temp.rename(path)
    samples = {}
    for instrument, folder in ZONES.items():
        for blob in tree:
            file = blob['path']
            match = re.search(r'_([A-G])(#?)(\d)_', file)
            if not file.startswith(folder + '/') or not file.endswith('.wav') or not match:
                continue
            letter, sharp, octave = match.groups()
            # VSCO piano and harp label middle C as C4. The other sections use C3.
            offset = 1 if instrument in ('keys/upright', 'strings/harp') else 2
            midi = (int(octave) + offset) * 12 + 'C D EF G A B'.index(letter) + bool(sharp)
            if instrument == 'keys/upright' and '_pp_' in file:
                samples.setdefault(f'keys/soft/{midi}.wav', blob)
            else:
                samples.setdefault(f'{instrument}/{midi}.wav', blob)
    if starter:
        samples = {k: v for k, v in samples.items() if Path(k).stem in ('48', '60', '72')}
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(sample, sorted(samples.items(), key=lambda item: abs(int(Path(item[0]).stem)-60))))
    print('VSCO', len(samples), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--library', type=Path, default=Path(__file__).parent / 'library')
    parser.add_argument('--voxengo', action='store_true', help='Also download IMreverbs under https://www.voxengo.com/impulses/ terms')
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--extras', action='store_true', help='Also fetch Kenney, Foley and VSCO samples')
    options.add_argument('--starter', action='store_true', help='Like --extras but only central C samples for VSCO')
    options.add_argument('--pack', choices=['generaluser', *PACKS], help='Install only this pack')
    args = parser.parse_args()
    root = args.library.resolve()
    if args.pack and args.voxengo:
        parser.error('--pack cannot be combined with --voxengo')
    packs = [args.pack] if args.pack else list(DEFAULTS)
    if args.extras or args.starter:
        packs.extend(name for name in PACKS if name not in packs)
    if args.voxengo:
        packs.append('voxengo')
    ensure_defaults(root, packs, notify=lambda name: print('Downloading', name, flush=True))
    with ThreadPoolExecutor(5) as pool:
        jobs = [pool.submit(install_pack, name) for name in packs if name not in DEFAULTS]
        if args.extras or args.starter:
            jobs.append(pool.submit(install_instruments, args.starter))
        for job in jobs:
            job.result()
