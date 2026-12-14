"""Pin normalized terrain brush geometry. Pass --publish to copy it to the private release."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[2]
PACKAGES = STUDIO / "vendor/directorx/packages/previs/src"
PINS = STUDIO / "vendor/directorx/apps/desktop/src/main/cinemap/terrain-files.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefabs", type=Path)
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--update-pins", action="store_true")
    args = parser.parse_args()
    hashes = set()
    for name in ("terrain-prefabs", "terrain-companion-models", "terrain-plant-models"):
        for entry in json.loads((PACKAGES / (name + ".json")).read_text())["entries"]:
            hashes.add(entry["hash"].removeprefix("sha256:"))
    if args.publish:
        from publish import BUCKET, PREFIX, REGION, Publisher, retry
        publisher = Publisher(8, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION)
        listed = retry(publisher.existing)

    def pin(raw_hash):
        data = (args.prefabs / (raw_hash + ".json.gz")).read_bytes()
        if hashlib.sha256(gzip.decompress(data)).hexdigest() != raw_hash:
            raise ValueError("Incorrect terrain geometry: " + raw_hash)
        sha = hashlib.sha256(data).hexdigest()
        if args.publish:
            path = "terrain-prefabs/" + sha + ".json.gz"
            publisher.upload(path, data, sha, listed)
            remote = retry(lambda: publisher.bucket.get_object(PREFIX + "/" + path).read())
            if hashlib.sha256(remote).hexdigest() != sha:
                raise ValueError("OSS readback mismatch: " + path)
        return raw_hash, {"sha256": sha, "bytes": len(data)}

    with ThreadPoolExecutor(max_workers=8) as pool:
        pins = dict(pool.map(pin, sorted(hashes)))
    if args.update_pins:
        PINS.write_text(json.dumps(pins, indent=2) + "\n")
    elif json.loads(PINS.read_text()) != pins:
        raise ValueError("Terrain geometry differs from the application pins")
    print(f"{len(pins)} unique terrain meshes verified" + (" on OSS" if args.publish else ""))


if __name__ == "__main__":
    main()
