"""Offline batch driver. Needs the standard library and a Blender executable."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess

from assemble import assemble


def jobs(args):
    result = []

    def add(folder, name, segment=None):
        stem = 'wb-' + name.lower().replace('_', '-')
        if segment is None:
            out = args.output / 'programs' / (stem + '.json')
        else:
            out = args.output / 'segments' / stem / (segment + '.json')
        result.append(dict(folder=str(folder), out=str(out),
                           id=name.lower().replace('_', '') + (segment or ''),
                           step=args.step, budget=1000*(args.segment_kb if segment else args.preview_kb)))

    if args.film:
        for folder in sorted((args.film/'tasks').glob('CASE_*')):
            add(folder, folder.name)
    if args.flova:
        for folder in sorted((args.flova/'tasks').glob('FLOVA_*')):
            add(folder, folder.name)
        for folder in sorted((args.flova/'full_longform').glob('*_segments/SEG_*')):
            meta = json.loads((folder/'meta.json').read_text())
            if (not re.fullmatch(r'FLOVA_[0-9]+', meta['case_id']) or
                    not re.fullmatch(r'SEG_[0-9]+', folder.name) or meta['seg_id'] != folder.name):
                raise ValueError('Invalid case or segment ID')
            add(folder, meta['case_id'], meta['seg_id'])
    return result


def run(args, queue):
    script = Path(__file__).with_name('bake.py').resolve()

    def batch(items):
        log = args.output / 'logs' / (items[0]['id'] + '.log')
        before = [Path(j['out']).stat().st_mtime_ns if Path(j['out']).exists() else None for j in items]
        with log.open('w') as stream:
            cmd = [args.blender, '-b', '--factory-startup', '--disable-autoexec',
                   '-t', '1', '--python-exit-code', '1', '-P', str(script), '--', json.dumps(items)]
            env = dict(os.environ, OMP_NUM_THREADS='1', OPENBLAS_NUM_THREADS='1',
                       PYTHONDONTWRITEBYTECODE='1')
            code = subprocess.call(cmd, cwd=args.output, env=env,
                                   stdout=stream, stderr=subprocess.STDOUT)
        failures = []
        for item, previous in zip(items, before):
            file = Path(item['out'])
            if not file.exists() or file.stat().st_mtime_ns == previous:
                failures.append(item['id'])
            elif file.stem == 'SEG_01':
                (args.output/'full'/file.parent.with_suffix('.json').name).write_bytes(file.read_bytes())
        if code or failures:
            print('Batch failed', code, failures, log, flush=True)
            return False
        return True

    success = True
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for wave in ([j for j in queue if 'SEG_01' in j['id'] or 'SEG' not in j['id']],
                     [j for j in queue if 'SEG' in j['id'] and 'SEG_01' not in j['id']]):
            n = 1 if len(wave) <= 30 else 6
            batches = [wave[i:i+n] for i in range(0, len(wave), n)]
            for ok in pool.map(batch, batches):
                success &= ok
    if not success:
        raise SystemExit('Some clips failed. Inspect the batch logs before assembling.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--blender', default='blender')
    parser.add_argument('--film', type=Path)
    parser.add_argument('--flova', type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--workers', default=2, type=int)
    parser.add_argument('--step', default=4, type=int)
    parser.add_argument('--segment-kb', default=85, type=int)
    parser.add_argument('--preview-kb', default=190, type=int)
    parser.add_argument('--assemble-only', action='store_true')
    parser.add_argument('--resume', action='store_true')
    args = parser.parse_args()
    if min(args.workers, args.step, args.segment_kb, args.preview_kb) < 1:
        parser.error('Use positive integer arguments')
    for field in ('film', 'flova', 'output'):
        if getattr(args, field):
            setattr(args, field, getattr(args, field).resolve())
    for name in ('logs', 'full', 'longform'):
        (args.output/name).mkdir(parents=True, exist_ok=True)
    queue = jobs(args)
    if not queue:
        parser.error('No input clips found')
    if not args.assemble_only:
        run(args, [j for j in queue if not args.resume or not Path(j['out']).exists()])
    assemble(args.output, queue)


if __name__ == '__main__':
    main()
