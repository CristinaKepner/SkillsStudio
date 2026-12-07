"""Verify or publish the pinned geometry used by older Sand3D scenes."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGES = ROOT / "vendor/directorx/packages"
ORIGINAL = "a404fca32599d5ab1d92ff993d9f6b3af6aab1bd:vendor/directorx/packages/previs/assets/props/meshes.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Original geometry JSON (defaults to the pinned previous revision in Git)")
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--keychain", action="store_true")
    args = parser.parse_args()
    pin = json.loads((PACKAGES / "local-core/src/legacy-prop-pack.json").read_bytes())
    data = args.source.read_bytes() if args.source else subprocess.check_output(["git", "show", ORIGINAL], cwd=ROOT)
    sha = hashlib.sha256(data).hexdigest()
    if pin != {"file": f"legacy-props/{sha}.json", "sha256": sha, "bytes": len(data)}:
        raise ValueError("Unexpected legacy geometry")
    if args.publish:
        from publish import BUCKET, PREFIX, REGION, Publisher, retry
        auth = None
        if args.keychain:
            from publish_previews import keychain_credentials
            auth = keychain_credentials()
        publisher = Publisher(1, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION, auth)
        publisher.upload(pin["file"], data, sha, {})
        if retry(lambda: publisher.bucket.get_object(PREFIX + "/" + pin["file"]).read()) != data:
            raise ValueError("Published geometry differs from the source")
    print(f'{len(json.loads(data))} legacy meshes verified' + (" on OSS" if args.publish else ""))


if __name__ == "__main__":
    main()
