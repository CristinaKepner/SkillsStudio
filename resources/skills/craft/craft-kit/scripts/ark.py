"""Minimal Volcengine Ark client (craft-kit copy of travel-vlog/scripts/ark.py; adds Seedance 2.0 Fast, reference video, pricing) (stdlib only) for chat, Seedream images and Seedance videos.

Request shapes follow MOSS-Create's own adapters (packages/gateway/src/seedance.ts, seedream.ts, r55).
The key is read from $ARK_API_KEY_FILE or ~/.config/skillslab/ark-api-key and is never printed or logged.
System proxies are bypassed (Ark is reachable directly from the cluster).
"""
import base64, json, mimetypes, os, time, urllib.error, urllib.request

BASE = os.environ.get("ARK_BASE", "https://ark.cn-beijing.volces.com/api/v3")
CHAT_MODEL = "doubao-seed-2-1-pro-260915"
CHAT_LITE = "doubao-seed-2-1-lite-260915"
IMAGE_MODEL = "doubao-seedream-5-0-pro-260628"
VIDEO_MODEL = "doubao-seedance-2-5-260628"
VIDEO_FAST = "doubao-seedance-2-0-fast-260128"   # DirectorX default (seedance-2.0-fast)
# CNY per million tokens, ≤720p: [no video input, video input] (MOSS r55 pricebook.ts)
UNIT = {"doubao-seedance-2-5-260628": (70, 42), "doubao-seedance-2-0-260128": (46, 28),
        "doubao-seedance-2-0-fast-260128": (37, 22), "doubao-seedance-2-0-mini-260615": (23, 14)}

# Prices from MOSS r55 pricebook (CNY): Seedream 5.0 Pro 0.30/pic + 0.02 per extra ref; Seedance 2.5 70 CNY / M tokens (≤720p).
SEEDANCE_DIMS = {"480p": {"16:9": (854, 480), "9:16": (480, 854), "1:1": (640, 640)},
                 "720p": {"16:9": (1280, 720), "9:16": (720, 1280), "1:1": (960, 960), "21:9": (1470, 630)},
                 "1080p": {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1440, 1440)}}

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _key():
    p = os.environ.get("ARK_API_KEY_FILE") or os.path.expanduser("~/.config/skillslab/ark-api-key")
    raw = open(p).read().strip()
    try:
        j = json.loads(raw)
        return j.get("key") or j.get("apiKey")
    except ValueError:
        return raw


def _call(path, body=None, method=None, timeout=120, retries=3):
    data = json.dumps(body).encode() if body is not None else None
    last = None
    for i in range(retries):
        req = urllib.request.Request(BASE + path, data=data, method=method or ("POST" if data else "GET"),
                                     headers={"Authorization": "Bearer " + _key(), "Content-Type": "application/json"})
        try:
            with _opener.open(req, timeout=timeout) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read()[:600].decode("utf-8", "replace")
            last = RuntimeError(f"Ark HTTP {e.code} {path}: {msg}")
            if e.code in (400, 401, 403, 404):
                raise last
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = RuntimeError(f"Ark transport {path}: {type(e).__name__}")
            if data is not None and path.endswith("/tasks"):
                raise last  # a submit may have landed; never blindly resubmit a paid task
        time.sleep(2 * (i + 1))
    raise last


def data_uri(path):
    mime = mimetypes.guess_type(path)[0] or ("video/mp4" if path.endswith(".mp4") else "image/jpeg")
    return f"data:{mime};base64," + base64.b64encode(open(path, "rb").read()).decode()


def _ref(x):
    return x if x.startswith(("http://", "https://", "data:")) else data_uri(x)


def download(url, path):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".part"
    with _opener.open(urllib.request.Request(url), timeout=600) as r, open(tmp, "wb") as f:
        while True:
            b = r.read(1 << 20)
            if not b: break
            f.write(b)
    os.replace(tmp, path)
    return path


# ── chat ──
def chat(messages, model=CHAT_MODEL, max_tokens=2000, temperature=0.4, json_mode=False):
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": temperature,
            "thinking": {"type": "disabled"}}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    d = _call("/chat/completions", body, timeout=240)
    return d["choices"][0]["message"]["content"], d.get("usage", {})


def vision(prompt, images, model=CHAT_MODEL, max_tokens=1500, json_mode=True):
    content = [{"type": "image_url", "image_url": {"url": _ref(p)}} for p in images]
    content.append({"type": "text", "text": prompt})
    return chat([{"role": "user", "content": content}], model=model, max_tokens=max_tokens, json_mode=json_mode, temperature=0.1)


def parse_json(text):
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1].rsplit("```", 1)[0]
    s, e = t.find("{"), t.rfind("}")
    return json.loads(t[s:e + 1])


# ── images ──
def image(prompt, refs=(), size="2560x1440", model=IMAGE_MODEL):
    body = {"model": model, "prompt": prompt, "size": size, "response_format": "url", "watermark": False}
    refs = [_ref(r) for r in refs]
    if refs:
        body["image"] = refs[0] if len(refs) == 1 else refs
    d = _call("/images/generations", body, timeout=300)
    item = (d.get("data") or [{}])[0]
    if not item.get("url"):
        raise RuntimeError("Seedream returned no image: " + json.dumps(d)[:400])
    cost = 0.30 + 0.02 * max(0, len(refs) - 1)
    return item["url"], cost


# ── videos ──
def video_submit(prompt, refs=(), duration=5, ratio="16:9", resolution="720p", audio=True, model=VIDEO_FAST,
                 mode="reference", ref_video_secs=0.0):
    """refs: list of (path_or_url, role); role in first_frame / last_frame / reference_image / reference_video.
    A reference_video must be an http(s) URL. Returns (task_id, estimated CNY)."""
    content = [{"type": "text", "text": prompt}]
    for p, role in refs:
        if role == "reference_video":
            content.append({"type": "video_url", "video_url": {"url": _ref(p)}, "role": role})
        else:
            content.append({"type": "image_url", "image_url": {"url": _ref(p)}, "role": role})
    body = {"model": model, "content": content, "resolution": resolution, "ratio": ratio, "duration": duration,
            "generate_audio": audio, "watermark": False, "return_last_frame": True, "execution_expires_after": 3600}
    if mode == "reference" and "seedance-2-5" in model:
        body["omni_reference_task_type"] = "reference"
    d = _call("/contents/generations/tasks", body, timeout=180, retries=1)
    return d["id"], estimate(model, duration, ratio, resolution, ref_video_secs)


def estimate(model, duration, ratio="16:9", resolution="720p", ref_video_secs=0.0):
    w, h = SEEDANCE_DIMS[resolution].get(ratio, SEEDANCE_DIMS[resolution]["16:9"])
    unit = UNIT.get(model, (70, 42))[1 if ref_video_secs else 0]
    secs = max(duration, 4) + ref_video_secs
    return round(w * h * (round(24 * secs) + 1) / 1024 * unit / 1e6, 2)


def actual_cost(model, task, had_video_input=False):
    tok = (task.get("usage") or {}).get("completion_tokens") or 0
    return round(tok * UNIT.get(model, (70, 42))[1 if had_video_input else 0] / 1e6, 2)


def video_poll(task_id, every=15, timeout=3600):
    t0 = time.time()
    while True:
        d = _call(f"/contents/generations/tasks/{task_id}", timeout=60)
        st = d.get("status")
        if st in ("succeeded", "failed", "cancelled", "expired"):
            return d
        if time.time() - t0 > timeout:
            return d
        time.sleep(every)
