"""Build fixed DirectorX scene templates from a normalized library. Publish only with --publish."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile

SCENES = ["in_room_classroom", "in_room_office", "in_room_meeting", "in_room_living",
          "in_room_bedroom", "in_room_cafe", "city_shanghai", "city_american_small_town"]
LEGACY_SCENES = ["meadow", "coast", "river_valley", "lake_island", "desert_oasis", "snow_foothills",
                 "farm_plain", "city_base", "rural_terraced_valley", "city_roman_city", "city_tokyo_shitamachi"]
STUDIO = Path(__file__).resolve().parents[2]
CATALOG = STUDIO / "vendor/directorx/apps/desktop/src/main/cinemap/cloud-scenes.json"


def pack(root, row):
    files = {}
    def include(descriptor, name):
        if descriptor["file"] != name:
            raise ValueError("Unexpected scene package path")
        source = (root / name).resolve()
        if root not in source.parents:
            raise ValueError("File outside the library")
        data = source.read_bytes()
        if len(data) != descriptor["bytes"] or hashlib.sha256(data).hexdigest() != descriptor["sha256"]:
            raise ValueError(f"Corrupt scene resource: {name}")
        files[name] = data
        return data
    scene_id = row["entry"]["id"]
    scene = json.loads(gzip.decompress(include(row["scene"], f"scenes/{scene_id}.json.gz")))
    if scene["templateId"] != scene_id or scene["format"] != "moss.cinemap-bundled-scene/1":
        raise ValueError("Invalid template")
    for mesh in scene["meshes"]:
        digest = mesh["hash"].removeprefix("sha256:")
        if not re.fullmatch("[0-9a-f]{64}", digest):
            raise ValueError("Invalid mesh ID")
        include(mesh, f"meshes/{digest}.json.gz")
    files["index.json"] = json.dumps({"format":"moss.cinemap-bundle-index/1", "entries":[row]},
                                     separators=(",", ":"), ensure_ascii=False).encode()
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        for name, content in sorted(files.items()):
            archive.writestr(zipfile.ZipInfo(name, (1980,1,1,0,0,0)), content)
    return output.getvalue()


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("library", type=Path)
    args.add_argument("--legacy-library", type=Path, help="Public templates normalized by prepare-legacy-scenes.mjs")
    args.add_argument("--publish", action="store_true")
    args.add_argument("--update-catalog", action="store_true", help="Write the reviewed selection to the app's pinned catalog")
    options = args.parse_args()
    source = options.library.resolve()
    selections = [(source, SCENES)]
    if options.legacy_library:
        selections.append((options.legacy_library.resolve(), LEGACY_SCENES))
    rows = {}
    for root, selection in selections:
        available = {r["entry"]["id"]: r for r in json.loads((root / "index.json").read_text())["entries"]}
        rows.update({scene_id: (root, available[scene_id]) for scene_id in selection})
    if options.publish:
        from publish import Publisher, REGION, BUCKET
        publisher = Publisher(1, f"https://oss-{REGION}.aliyuncs.com", BUCKET, REGION)
    current = json.loads(CATALOG.read_text()) if CATALOG.exists() else []
    pinned = {row["id"]: row for row in current}
    catalog = []
    for scene_id, (root, row) in rows.items():
        data = pack(root, row)
        sha = hashlib.sha256(data).hexdigest()
        name = "scene-packages/" + sha + ".zip"
        catalog.append({"id":scene_id,"name":row["entry"]["name"],"nameEn":row["entry"]["nameEn"],"kind":row["entry"]["kind"],
                        "objects":row["objects"],"meshes":row["meshes"],"file":name,"bytes":len(data),"sha256":sha})
        if not options.update_catalog and catalog[-1] != pinned.get(scene_id):
            raise ValueError("Catalog drift; review and explicitly update the pins.")
        if options.publish:
            result = publisher.upload(name, data, sha, {})
            from publish import PREFIX
            actual = publisher.bucket.get_object(PREFIX + "/" + name).read()
            if hashlib.sha256(actual).hexdigest() != sha:
                raise ValueError("Remote readback mismatch")
            print(scene_id, result, len(data), flush=True)
    if options.update_catalog:
        kept = [entry for entry in current if entry["id"] not in rows]
        CATALOG.write_text(json.dumps(catalog + kept, indent=2, ensure_ascii=False)+"\n")


if __name__ == "__main__":
    main()
