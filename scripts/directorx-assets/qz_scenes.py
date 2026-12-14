"""Pin QZ's scene GLBs, original card images, and a normalized blank terrain to a private OSS release."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import struct

from scene_packages import CATALOG, pack


def descriptor(data, folder, extension):
    sha = hashlib.sha256(data).hexdigest()
    return {"file": f"{folder}/{sha}{extension}", "sha256": sha, "bytes": len(data)}


def source_file(root, name, folder, extensions):
    if not isinstance(name, str) or not re.fullmatch(folder + r"/[A-Za-z0-9_-]+\.(?:" + extensions + ")", name):
        raise ValueError("Unexpected QZ file name")
    path = (root / name).resolve()
    if root not in path.parents:
        raise ValueError("Resource outside QZ data directory")
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path, help="Directory containing the source catalog.json, models and thumbnails")
    parser.add_argument("blank", type=Path, help="Normalized one-scene blank terrain library")
    parser.add_argument("blank_preview", type=Path, help="WebP preview rendered from the blank terrain mesh")
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--update-catalog", action="store_true")
    args = parser.parse_args()
    root, blank = args.data.resolve(), args.blank.resolve()
    source = json.loads((root / "catalog.json").read_bytes())["assets"]
    if not source:
        raise ValueError("Empty QZ scene catalog")
    if args.publish:
        from publish import Publisher, REGION, BUCKET, PREFIX
        pub = Publisher(8, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION)
        existing = pub.existing()

    def put(data, folder, ext):
        item = descriptor(data, folder, ext)
        if args.publish:
            pub.upload(item["file"], data, item["sha256"], existing)
        return item

    def qz_row(row):
        path = source_file(root, row["file"], "models", "glb")
        data = path.read_bytes()
        magic, version, size, length, block = struct.unpack("<4sIIII", data[:20])
        if (magic, version, size, block) != (b"glTF", 2, len(data), 0x4e4f534a) or size != row["bytes"]:
            raise ValueError("Invalid QZ GLB: " + path.name)
        gltf = json.loads(data[20:20+length])
        if any("uri" in item for item in gltf.get("buffers", []) + gltf.get("images", [])):
            raise ValueError("External GLB resource: " + path.name)
        if row.get("sha256") and hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("QZ catalog hash mismatch: " + path.name)
        model = put(data, "scene-models", ".glb")
        thumb = source_file(root, row["thumbnail"], "thumbnails", "webp|jpg")
        image = thumb.read_bytes()
        if not ((thumb.suffix == ".webp" and image[0:4] == b"RIFF" and image[8:12] == b"WEBP") or
                (thumb.suffix == ".jpg" and image.startswith(b"\xff\xd8\xff"))):
            raise ValueError("Invalid QZ preview: " + thumb.name)
        # The source catalog uses indoor-* for the same rooms which DirectorX has always called in_room_*.
        scene_id = row["id"].replace("indoor-", "in_room_", 1) if row["id"].startswith("indoor-") else row["id"]
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,127}", scene_id):
            raise ValueError("Invalid QZ scene ID")
        exclusions = row.get("exclusions", {})
        notes = []
        for key, noun in [("omittedObjects", "个源对象"), ("omittedScatter", "处地表散布")]:
            count = sum(exclusions.get(key, {}).values())
            if count:
                notes.append(f"原归档缺少 {count} {noun}")
        scope = row.get("previewScope") or "完整静态场景"
        if scene_id == "western_backlot":
            notes.append(scope)
            scope = "原导出与目录复原"
        result = {"id": scene_id, "name": row["name"],
                  "nameEn": next((tag for tag in reversed(row.get("tags", [])) if tag.isascii()), "") or scene_id.replace("_", " ").title(),
                  "kind": {"城市": "city", "室内": "interior", "自然": "landscape"}[row["category"]],
                  "scope": scope, "description": row.get("description", ""), "limitations": "。".join(notes),
                  "objects": row.get("sceneScale", {}).get("objects", row.get("objectCount")),
                  "model": model, "preview": put(image, "scene-previews", thumb.suffix)}
        if row.get("camera"):
            result["camera"] = {k: row["camera"][k] for k in ("position", "target", "fov", "near", "far")}
        return result

    with ThreadPoolExecutor(max_workers=8) as pool:
        rows = list(pool.map(qz_row, source))
    if len({row["id"] for row in rows}) != len(rows):
        raise ValueError("Duplicate QZ scene ID")
    blank_row, = json.loads((blank / "index.json").read_bytes())["entries"]
    if blank_row["entry"]["id"] != "blank_terrain":
        raise ValueError("Expected editable blank terrain template")
    blank_package = put(pack(blank, blank_row), "scene-packages", ".zip")
    blank_image = args.blank_preview.read_bytes()
    if blank_image[:4] != b"RIFF" or blank_image[8:12] != b"WEBP":
        raise ValueError("Invalid blank terrain preview")
    blank_entry = {"id": "blank_terrain", "name": "空白地形", "nameEn": "Blank Terrain", "kind": "landscape",
                   "description": "可绘制、塑形的空白地形。", "scope": "可编辑地形", "limitations": "", "objects": 1,
                   "package": blank_package, "preview": put(blank_image, "scene-previews", ".webp")}
    catalog = [blank_entry, *rows]
    encoded = (json.dumps(catalog, indent=2, ensure_ascii=False) + "\n").encode()
    target = CATALOG.with_name("qz-scenes.json")
    if args.publish:
        index = put(encoded, "scene-indexes", ".json")
        if pub.bucket.get_object(PREFIX + "/" + index["file"]).read() != encoded:
            raise ValueError("Scene catalog readback mismatch")
        print("OSS verified", index, flush=True)
    if args.update_catalog:
        target.write_bytes(encoded)
    elif target.read_bytes() != encoded:
        raise ValueError("Scene catalog changed; review and update the pins explicitly")
    print(f"{len(rows)} source models, {len(catalog)} scene cards")


if __name__ == "__main__":
    main()
