"""Read-only altool checks. Never write provider responses or Apple credentials to CI logs."""
import hashlib
import json
import os
import re
import subprocess
import sys

BUNDLE = 'studio.skillslab.scene'
APP_ID = '6851607773'


def rows(value):
    if isinstance(value, list):
        for node in value:
            yield from rows(node)
    elif isinstance(value, dict):
        yield {re.sub('[^a-z0-9]', '', str(k).lower()): v for k, v in value.items()}
        for v in value.values():
            yield from rows(v)


def team_provider(value, team):
    providers = [p for p in rows(value) if 'teamid' in p or 'wwdrteamid' in p]
    matches = [p for p in providers if team in (p.get('teamid'), p.get('wwdrteamid'))]
    if not providers:
        return 'unknown', None
    if len(matches) != 1:
        return 'unmatched', None
    row = matches[0]
    provider = row.get('publicid') or row.get('providerpublicid') or row.get('ascpublicid')
    return ('single' if len(providers) == 1 else 'multiple'), provider


def app_state(value):
    records = list(rows(value))
    if any(BUNDLE in (r.get('bundleid'), r.get('bundleidentifier')) for r in records):
        return 'found'
    if any(any(str(r.get(k)) == APP_ID for k in ('id','adamid','appleid','appappleid','appitemid','appid')) for r in records):
        return 'found-by-id'
    if BUNDLE in json.dumps(value):
        return 'unknown-bundle-format'
    if any(isinstance(r.get('apps'),list) or isinstance(r.get('applications'),list) or
           'bundleid' in r or 'bundleidentifier' in r for r in records) or value == []:
        return 'not-listed'
    return 'unknown-response'


def invoke(*args):
    # No shell, inherited output, temp files, or verbose mode. The app-specific
    # password reaches Apple's tool through the environment only.
    p = subprocess.run(['xcrun','altool',*args], capture_output=True,
                       timeout=120, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout.decode(errors='replace'), p.stderr.decode(errors='replace')


def query(action, *options):
    code, result, err = invoke(action, *options, '-u', os.environ['APPLE_ID'],
                               '-p', '@env:APPLE_APP_SPECIFIC_PASSWORD', '--output-format', 'json')
    if code:
        # Classify locally. Do not include the provider's message in the error.
        msg = (result + err).lower()
        if any(word in msg for word in ('unknown option', 'unrecognized option', 'invalid option', 'missing required', 'usage:')):
            return 'cli-options', None
        if 'provider' in msg and ('required' in msg or 'multiple' in msg):
            return 'provider-required', None
        if any(word in msg for word in ('authentication', 'unauthorized', 'password', 'credential', 'sign in')):
            return 'login-failed', None
        return 'unavailable', None
    try:
        parsed = json.loads(result)
    except ValueError:
        return 'unknown-response', None
    if any(r.get('producterrors') or r.get('errors') for r in rows(parsed)):
        return 'unavailable', None
    return 'ok', parsed


def main():
    if not all(os.environ.get(k) for k in ('APPLE_TEAM_ID','APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD')):
        return 'missing-account'
    expected = os.environ.get('SCENE_TEAM_CHECK')
    if expected:
        if hashlib.sha256(os.environ['APPLE_TEAM_ID'].encode()).hexdigest() != expected:
            return 'portal-team-conflict'
        print('Apple Developer portal matched.')
    _, info, extra = invoke('--help')
    help_text = info + extra
    status, providers = query('--list-providers')
    if status != 'ok':
        return 'provider-' + status
    kind, public_id = team_provider(providers, os.environ['APPLE_TEAM_ID'])
    if kind not in ('single','multiple'):
        return 'team-' + kind
    print('Configured developer team matched.')
    if '--list-apps' not in help_text:
        return 'app-lookup-unsupported'
    provider_args = []
    if '--provider-public-id' in help_text and isinstance(public_id,str) and re.fullmatch(r'[0-9A-Fa-f-]{36}',public_id):
        provider_args = ['--provider-public-id', public_id]
    elif kind == 'multiple':
        return 'app-lookup-ambiguous'
    status, apps = query('--list-apps', *provider_args)
    outcome = app_state(apps) if status == 'ok' else status
    if outcome == 'not-listed' and not any('bundleid' in r or 'bundleidentifier' in r for r in rows(apps)):
        return 'app-no-bundle-fields'
    return 'app-' + outcome


if __name__ == '__main__':
    try:
        outcome = main()
    except Exception:
        outcome = 'tool-unavailable'
    print('Apple check:', outcome)
    sys.exit(0 if outcome in ('app-found','app-found-by-id') else 1)
