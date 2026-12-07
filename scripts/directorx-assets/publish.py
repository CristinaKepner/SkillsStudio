"""Publish an immutable, private Cinemap release, then commit its index last."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import os
from pathlib import Path
import re
import threading
import time

import oss2

PREFIX = "cinemap/releases/8cf146fc4a-v1"
BUCKET = "oss-ali-sh-directorx-prod-01"
REGION = "cn-shanghai"
OBJECT = re.compile(r"(?:blobs|previews|archives)/([a-f0-9]{64})\.(?:glb|json\.gz|webp|jpg|zip)\Z")


def records(root):
    index = (root / "index.json").read_bytes()
    manifest = json.loads(index)
    if manifest["format"] != "directorx.cinemap-library/1" or manifest["release"] != PREFIX.rsplit("/", 1)[1]:
        raise ValueError("Unexpected release format or version")
    result = {}
    for row in [*manifest["entries"], *manifest["attachments"]]:
        for item in (row, row.get("preview")):
            if not item:
                continue
            name, sha, count = item["file"], item["sha256"], item["bytes"]
            match = OBJECT.fullmatch(name)
            if not match or match[1] != sha or not isinstance(count, int) or count <= 0:
                raise ValueError(f"Invalid manifest reference: {name!r}")
            if name in result and result[name] != (sha, count):
                raise ValueError("Conflicting manifest references")
            result[name] = sha, count
    if not result:
        raise ValueError("Empty release")
    return result, index


def media_type(name):
    for suffix, content_type in [(".glb", "model/gltf-binary"), (".json.gz", "application/gzip"),
                                  (".webp", "image/webp"), (".jpg", "image/jpeg"), (".zip", "application/zip")]:
        if name.endswith(suffix):
            return content_type
    return "application/json; charset=utf-8"


def auth():
    key = os.environ.get("OSS_ACCESS_KEY_ID") or os.environ["ALIBABA_CLOUD_ACCESS_KEY_ID"]
    secret = os.environ.get("OSS_ACCESS_KEY_SECRET") or os.environ["ALIBABA_CLOUD_ACCESS_KEY_SECRET"]
    token = os.environ.get("OSS_SESSION_TOKEN") or os.environ.get("ALIBABA_CLOUD_SECURITY_TOKEN")
    return oss2.StsAuth(key, secret, token, auth_version="v4") if token else oss2.AuthV4(key, secret)


def retry(action):
    for attempt in range(5):
        try:
            return action()
        except (oss2.exceptions.OssError, OSError) as err:
            status = getattr(err, "status", 0)
            if attempt == 4 or (status > 0 and status not in (408, 429, 500, 502, 503, 504)):
                raise
            time.sleep(2 ** attempt)


class Publisher:
    def __init__(self, workers, endpoint, bucket_name, region, credentials=None):
        self.workers = workers
        self.endpoint = endpoint
        self.bucket_name = bucket_name
        self.region = region
        self.auth = credentials or auth()
        self.local = threading.local()

    @property
    def bucket(self):
        if not hasattr(self.local, "bucket"):
            self.local.bucket = oss2.Bucket(self.auth, self.endpoint, self.bucket_name, region=self.region,
                                          session=oss2.Session(pool_size=2), connect_timeout=30)
        return self.local.bucket

    def existing(self):
        # A missing object will also be protected by OSS's atomic no-overwrite on PUT.
        return {obj.key: (obj.etag, obj.size) for obj in
                oss2.ObjectIteratorV2(self.bucket, prefix=PREFIX + "/", max_keys=1000, max_retries=3)}

    def upload(self, name, data, sha, listed):
        key = PREFIX + "/" + name
        if hashlib.sha256(data).hexdigest() != sha:
            raise ValueError(f"Local object changed: {name}")
        md5 = hashlib.md5(data).digest()
        headers = {"Content-Type": media_type(name), "Content-MD5": base64.b64encode(md5).decode(),
                   "x-oss-meta-sha256": sha, "x-oss-forbid-overwrite": "true"}
        def verify_existing(etag, size):
            if size == len(data) and etag.strip('"').lower() == md5.hex():
                return
            # Multipart and encrypted OSS objects may not use MD5 as their ETag.
            if size != len(data) or hashlib.sha256(self.bucket.get_object(key).read()).hexdigest() != sha:
                raise ValueError(f"Immutable remote object differs: {key}")
        def action():
            found = listed.get(key)
            if found:
                verify_existing(*found)
                return "unchanged"
            try:
                uploaded = self.bucket.put_object(key, data, headers=headers)
            except oss2.exceptions.ServerError as err:
                if err.status not in (409, 412):
                    raise
                head = self.bucket.head_object(key)
                verify_existing(head.etag, head.content_length)
                return "unchanged"
            if uploaded.etag.lower() != md5.hex():
                head = self.bucket.head_object(key)
                verify_existing(head.etag, head.content_length)
            return "uploaded"
        return retry(action)

    def run(self, root):
        assets, index = records(root)
        listed = retry(self.existing)
        index_key = PREFIX + "/index.json"
        if index_key in listed and retry(lambda: self.bucket.get_object(index_key).read()) != index:
            raise ValueError("This release already has a different index; choose a new release prefix")
        def publish_one(item):
            name, (sha, size) = item
            data = (root / name).read_bytes()
            if len(data) != size:
                raise ValueError(f"Unexpected object size: {name}")
            return self.upload(name, data, sha, listed)
        counts = {"uploaded": 0, "unchanged": 0}
        print(f"Publishing {len(assets)} assets to oss://{self.bucket_name}/{PREFIX}/", flush=True)
        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            tasks = [pool.submit(publish_one, item) for item in assets.items()]
            try:
                for n, task in enumerate(as_completed(tasks), 1):
                    counts[task.result()] += 1
                    if n % 100 == 0 or n == len(assets):
                        print(n, counts, flush=True)
            except BaseException:
                for task in tasks:
                    task.cancel()
                raise
        sha = hashlib.sha256(index).hexdigest()
        index_result = self.upload("index.json", index, sha, listed)
        if retry(lambda: self.bucket.get_object(index_key).read()) != index:
            raise ValueError("Published index readback mismatch")
        print(f"Index {index_result}, readback SHA-256 {sha}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path)
    parser.add_argument("--workers", type=int, default=16, choices=range(1, 65), metavar="1..64")
    # Do not send account credentials to a configurable third-party host.
    args = parser.parse_args()
    Publisher(args.workers, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION).run(args.release)
