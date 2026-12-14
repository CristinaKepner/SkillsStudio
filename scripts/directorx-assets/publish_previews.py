"""Upload geometry previews, verify each image from private OSS, and publish the immutable catalog last."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess

import oss2
from keychain import SERVICE
from publish import Publisher, REGION, PREFIX, BUCKET, retry


def keychain_credentials():
    encoded = subprocess.check_output(
        ["/usr/bin/security", "find-generic-password", "-s", SERVICE, "-a", BUCKET, "-w"],
        stderr=subprocess.DEVNULL,
    )
    item = json.loads(base64.b64decode(encoded))
    if item.get("securityToken"):
        return oss2.StsAuth(item["accessKeyId"], item["accessKeySecret"], item["securityToken"], auth_version="v4")
    return oss2.AuthV4(item["accessKeyId"], item["accessKeySecret"])


def publish(release, index_file, workers, use_keychain):
    source = (release / "index.json").read_bytes()
    index = index_file.read_bytes()
    options = json.loads(index)
    index_sha = hashlib.sha256(index).hexdigest()
    expected_sha = "ab6fd61bb6ae6389f05b7c669698f64a91828d2afe25f84e42411a03bda2922e"
    if (hashlib.sha256(source).hexdigest() != expected_sha or options["sourceIndexSha256"] != expected_sha
            or options["format"] != "directorx.cinemap-previews/1" or index_file.name != index_sha + ".json"):
        raise ValueError("Unexpected catalog or release")
    entries = options["entries"]
    if set(entries) != {row["id"] for row in json.loads(source)["entries"]}:
        raise ValueError("Preview catalog does not cover the release")
    objects = {}
    for sha, size in entries.values():
        if not re.fullmatch(r"[0-9a-f]{64}", sha) or not isinstance(size, int) or not 0 < size <= 4 * 1024 * 1024:
            raise ValueError("Invalid preview descriptor")
        name = "previews/" + sha + ".webp"
        if objects.setdefault(name, (sha, size)) != (sha, size):
            raise ValueError("Conflicting thumbnail sizes")
    publisher = Publisher(workers, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION,
                          keychain_credentials() if use_keychain else None)
    listed = retry(publisher.existing)

    def publish_one(name):
        sha, size = objects[name]
        image = (index_file.parent / name).read_bytes()
        if image[:4] != b"RIFF" or image[8:12] != b"WEBP" or len(image) != size:
            raise ValueError(f"Invalid WebP: {name}")
        status = publisher.upload(name, image, sha, listed)
        remote = retry(lambda: publisher.bucket.get_object(PREFIX + "/" + name).read())
        if hashlib.sha256(remote).hexdigest() != sha or len(remote) != size:
            raise ValueError(f"Remote preview differs: {name}")
        return status

    counts = {"uploaded": 0, "unchanged": 0}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for n, result in enumerate(pool.map(publish_one, objects), 1):
            counts[result] += 1
            if n % 200 == 0:
                print(f"Verified {n}/{len(objects)} from OSS", flush=True)
    name = "preview-indexes/" + index_file.name
    publisher.upload(name, index, index_sha, listed)
    if retry(lambda: publisher.bucket.get_object(PREFIX + "/" + name).read()) != index:
        raise ValueError("Remote catalog differs")
    print(json.dumps({"objects": len(entries), "distinctImages": len(objects), **counts,
                      "file": name, "sha256": index_sha, "bytes": len(index)}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path)
    parser.add_argument("index", type=Path)
    parser.add_argument("--workers", type=int, default=16, choices=range(1, 65), metavar="1..64")
    parser.add_argument("--keychain", action="store_true", help="Use the configured macOS Keychain account for publishing")
    args = parser.parse_args()
    publish(args.release, args.index, args.workers, args.keychain)
