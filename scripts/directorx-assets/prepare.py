"""Build the immutable DirectorX asset release from the Cinemap evidence folder."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import struct
import zipfile

BUILD = "8cf146fc4a"
FORMAT = "directorx.cinemap-library/1"
EXPECTED = {"model": 3237, "road": 13, "wall": 14, "interior": 12, "vegetation": 152, "terrain": 125}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_json(path):
    return json.loads(path.read_bytes())


def safe_path(root, name):
    path = (root / name).resolve()
    if PurePosixPath(name).is_absolute() or not path.is_relative_to(root.resolve()):
        raise ValueError(f"Invalid archive path: {name}")
    return path


def verify(data, expected):
    actual = digest(data)
    if actual != expected:
        raise ValueError(f"Content hash mismatch: expected {expected}, got {actual}")
    return actual


def write_once(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        verify(path.read_bytes(), digest(data))
        return
    # The index appears only after a complete write.
    part = path.with_suffix(path.suffix + ".part")
    part.write_bytes(data)
    part.replace(path)


def metadata_archive(scene):
    """Only explicitly listed asset data belongs here. Never package capture code or profiles."""
    names = ["index.json", "current-native/index.json", "current-native/named-presets.json",
             "picker-snapshot.json", "road-wall-editor-recipes.json", "roads/index.json",
             "walls/index.json", "interiors/index.json", "interiors/assembled-current/index.json",
             "interiors/referenced-kits.json", "interiors/referenced-native-kinds.json"]
    for group in ["roads/params", "walls/params", "interiors/presets", "interiors/rooms", "interiors/raw-exports"]:
        names.extend(p.relative_to(scene).as_posix() for p in (scene / group).glob("*.json"))
    blob = io.BytesIO()
    with zipfile.ZipFile(blob, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name in sorted(names):
            content = (scene / name).read_bytes()
            json.loads(content)
            info = zipfile.ZipInfo(name, (2026, 11, 17, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system, info.external_attr = 3, 0o644 << 16
            archive.writestr(info, content)
    return blob.getvalue()


class Release:
    def __init__(self, destination):
        self.destination = destination
        self.entries = []
        self.ids = set()
        self.attachments = []
        self.counts = {k: 0 for k in EXPECTED}

    def file(self, data, suffix, section="blobs"):
        sha = digest(data)
        name = f"{section}/{sha}.{suffix}"
        write_once(self.destination / name, data)
        return {"file": name, "sha256": sha, "bytes": len(data)}

    def model(self, asset_id, name, category, kind, data, expected, extra=None):
        verify(data, expected)
        if len(data) < 20 or struct.unpack_from("<4sII", data) != (b"glTF", 2, len(data)):
            raise ValueError(f"Invalid GLB: {asset_id}")
        self.entry(asset_id, name, category, kind, self.file(data, "glb"), extra)

    def entry(self, asset_id, name, category, kind, file, extra):
        if asset_id in self.ids:
            raise ValueError(f"Duplicate asset id: {asset_id}")
        self.ids.add(asset_id)
        self.counts[kind] += 1
        self.entries.append({"id": asset_id, "name": name, "category": category, "kind": kind,
                             **file, **{k: v for k, v in (extra or {}).items() if v is not None}})

    def supplement(self, name, content):
        self.attachments.append({"name": name, **self.file(content, "zip", "archives")})

    def finish(self):
        if self.counts != EXPECTED:
            raise ValueError(f"Incomplete {BUILD} capture: {self.counts}")
        index = {"format": FORMAT, "release": BUILD + "-v1", "build": BUILD,
                 "unit": "metre", "upAxis": "Y", "counts": self.counts,
                 "entries": self.entries, "attachments": self.attachments}
        content = (json.dumps(index, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n").encode()
        write_once(self.destination / "index.json", content)
        print(f"{len(self.entries)} entries, index SHA-256 {digest(content)}, {len(content)} bytes")


def prepare(evidence, destination):
    scene = evidence / "scene-assets-20261117"
    release = Release(destination)
    vegetation_file = evidence / "Cinemap-植被资产.zip"
    terrain_file = evidence / "Cinemap-地形模板与资产.zip"
    plants = vegetation_file.read_bytes()
    terrain_bytes = terrain_file.read_bytes()
    verify(plants, "c811d0fd9a515c8046e0dc5b5d55d1e6cca43bd3debd5bc2d3c133598a402244")
    verify(terrain_bytes, "cd50e9a995cb361c05f25b5e7a0ce013d27cc68a9ea4995e78ca162eb001dd15")
    release.supplement("vegetation-models-and-mixes.zip", plants)
    release.supplement("terrain-cards-and-recipes.zip", terrain_bytes)
    release.supplement("scene-model-metadata-and-recipes.zip", metadata_archive(scene))

    with zipfile.ZipFile(io.BytesIO(terrain_bytes)) as terrain, zipfile.ZipFile(io.BytesIO(plants)) as flora:
        groups = json.loads(terrain.read("cards/index.json"))["groups"]
        preview = {}
        for rows in groups.values():
            for row in rows:
                path = row["thumbnail"]
                if path:
                    preview[row["id"]] = release.file(terrain.read(path), "webp", "previews")

        model_index = read_json(scene / "index.json")
        if model_index["build"] != BUILD:
            raise ValueError("Unexpected source version")
        for row in model_index["models"]:
            meta = row.get("metadata", {})
            source = read_json_model(scene, row)
            size = [meta.get(k) for k in ("w", "h", "d")]
            picture = preview.get(f"{row['id']}|{row['name']}") or preview.get(row["id"])
            road_pic = scene / "roads/thumbnails" / (row["id"] + ".webp")
            if road_pic.is_file():
                picture = release.file(road_pic.read_bytes(), "webp", "previews")
            release.model(row["id"], row["name"], meta.get("category") or "构件", "model", source, row["sha256"],
                          {"nameEn": meta.get("en"), "aliases": meta.get("aliases"), "sourceType": row["type"],
                           "sizeMeters": size if all(isinstance(v, (int, float)) and v > 0 for v in size) else None,
                           "preview": picture})

        for folder, kind, category in [("roads", "road", "道路"), ("walls", "wall", "墙体")]:
            group = scene / folder
            for row in read_json(group / "index.json")["cards"]:
                release.model(kind + ":" + row["cardKey"], row["name"], category, kind, read_json_model(group, row),
                              row["sha256"], {"boundsMeters": row.get("boundsMeters"), "description": row.get("tip")})

        rooms = scene / "interiors/assembled-current"
        room_meta = {m["id"]: m for m in read_json(scene / "interiors/index.json")["rooms"]}
        for row in read_json(rooms / "index.json")["rooms"]:
            thumbnail = room_meta[row["id"]].get("thumbnail")
            picture = release.file(safe_path(scene / "interiors", thumbnail).read_bytes(), "jpg", "previews") if thumbnail else None
            release.model("interior:" + row["id"], row["name"], "室内整屋", "interior", read_json_model(rooms, row),
                          row["sha256"], {"boundsMeters": row["boundsMeters"], "preview": picture})

        for card in json.loads(flora.read("index.json"))["cards"]:
            if not card["geometry"]:  # mix-tool entries are weighted brushes; see the vegetation recipes.
                continue
            asset_id = "flora:" + digest(card["cardKey"].encode())[:20]
            release.model(asset_id, card["name"], "植被/" + card["group"], "vegetation", flora.read(card["geometry"]),
                          card["sha256"], {"sizeMeters": card.get("sizeMeters"), "preview": preview.get(card["cardKey"]),
                                           "sourceId": card["cardKey"]})

        for row in json.loads(terrain.read("native/catalog.json"))["entries"]:
            mesh_sha = row["hash"].removeprefix("sha256:")
            data = terrain.read(f"native/meshes/{mesh_sha}.json.gz")
            verify(gzip.decompress(data), mesh_sha)
            release.entry("terrain:" + row["id"], row["name"], "地形/" + row["category"], "terrain",
                          release.file(data, "json.gz"), {"nameEn": row.get("nameEn"), "sizeMeters": row["size"],
                          "meshSha256": mesh_sha, "preview": preview.get(row["id"]), "sourceId": row["id"]})
    # Keep available brush and picker thumbnails discoverable even for cards without standalone geometry.
    release.attachments.extend({"name": "preview/" + key, **value} for key, value in sorted(preview.items())
                               if value["file"] not in {e.get("preview", {}).get("file") for e in release.entries})
    release.finish()


def read_json_model(root, row):
    data = safe_path(root, row["file"]).read_bytes()
    if len(data) != row["bytes"]:
        raise ValueError(f"Unexpected model size: {row['file']}")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    prepare(args.evidence, args.destination)
