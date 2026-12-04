# Publishing a shared skill library

A shared library is two things on any HTTPS host: `catalog.json`, and one zip per skill under `packages/`. The app's **Library → Shared libraries** page reads the catalog, shows what is in it, and installs a package either into *My skills* (so you can edit and re-distill it) or straight into your Claude Code skills folder.

## Publish to Aliyun OSS

Put the credentials in a private file on your own machine — never in the repo, never on a command line:

```sh
mkdir -p ~/.config/skillslab
cat > ~/.config/skillslab/oss.json <<'JSON'
{
  "region": "oss-cn-shanghai",
  "bucket": "your-bucket",
  "accessKeyId": "...",
  "accessKeySecret": "...",
  "publicBase": "https://your-cdn.example.com/"
}
JSON
chmod 600 ~/.config/skillslab/oss.json
```

The RAM user needs list, put and get on the prefix you publish to. `publicBase` is optional: set it when a CDN fronts the bucket, and the printed catalog URL uses it.

```sh
# see what would be uploaded
node scripts/publish-oss.mjs --from resources --prefix skillslab/library/ --dry-run

# upload
node scripts/publish-oss.mjs --from resources --prefix skillslab/library/ --title "Our video skills"

# publish the skills you distilled yourself
node scripts/publish-oss.mjs --from "$HOME/Library/Application Support/SkillsLab Studio/workspace/skills" \
  --prefix skillslab/team/ --title "Team skills"
```

The script zips every folder that has a `SKILL.md` (text files only), uploads each one, and writes a catalog with each package's size, file count and sha256. It prints the catalog URL to paste into the app. The prefix has to be readable by whoever installs from it — public-read on that prefix, or served through the CDN.

The signing follows OSS V4 as documented: `x-oss-content-sha256: UNSIGNED-PAYLOAD` (OSS rejects a real payload hash), `host` as the only entry in `AdditionalHeaders`, and the `aliyun_v4` → date → region → `oss` → `aliyun_v4_request` key chain.

If OSS answers `SignatureDoesNotMatch`, its response body contains the `CanonicalRequest` and `StringToSign` it computed — compare them with what the script sent (they are the first thing it prints with `--dry-run`). If both match byte for byte, the request shape is right and the problem is the key itself: an Alibaba Cloud `AccessKeySecret` is 30 characters, so a short one has been truncated somewhere. A `403` with a *different* canonical request usually means a clock skew or a `region` that does not match the bucket.

### A private bucket

If the bucket must stay private (a production bucket you would rather not open to the public), publish with presigned URLs instead of changing its ACL:

```sh
node scripts/publish-oss.mjs --from resources --prefix skillslab/library/ --presign 180
```

Every package URL in the catalog, and the catalog URL the script prints at the end, are then signed GET URLs valid for that many days. Paste the printed catalog URL into the app. The URLs carry the AccessKeyId but never the secret; anyone holding one can download that object until it expires, so treat the catalog URL as semi-private and re-publish before the expiry date.

## Any other host

The catalog is plain JSON, so a GitHub raw path, S3, or a static site works the same way:

```json
{
  "title": "Our video skills",
  "built": "2026-12-03T10:00:00Z",
  "note": "Distilled from our own reference library.",
  "skills": [
    {
      "name": "plush-city-stroll",
      "pack": "genre",
      "description": "Use when the user wants a plush character touring a city…",
      "version": "v2",
      "updated": "2026-12-03",
      "files": 5,
      "size": 18233,
      "sha256": "…64 hex chars…",
      "zip": "packages/plush-city-stroll.zip"
    }
  ]
}
```

Relative `zip` paths resolve against the catalog URL. The app requires https for both, and refuses a package whose digest does not match when `sha256` is given — publish one.

## What the app accepts from a package

Text skill files only: `.md`, `.json`, `.txt`, `.yaml`, `.yml`, `.csv`, `.jsonl`. A package must contain `SKILL.md`, at most 400 entries, 8 MB per file and 64 MB in total, and no path above the skill folder or deeper than four segments. Anything else is refused before a byte is written, and an existing folder of the same name is kept as `<name>.bak-<timestamp>`.
