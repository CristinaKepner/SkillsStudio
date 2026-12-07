# assistant-ui UI Adaptations

The Director thread, Markdown text, ToolFallback and ghost ToolGroup adapt the official assistant-ui examples and registry components, pinned to revision `997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2`:

- https://github.com/assistant-ui/assistant-ui/blob/997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2/apps/docs/components/pages/examples/chatgpt.tsx
- https://github.com/assistant-ui/assistant-ui/blob/997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2/packages/ui/src/components/react/assistant-ui/elements/thread.aui.tsx
- https://github.com/assistant-ui/assistant-ui/blob/997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2/packages/ui/src/components/react/assistant-ui/elements/markdown-text.tsx
- https://github.com/assistant-ui/assistant-ui/blob/997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2/packages/ui/src/components/react/assistant-ui/elements/tool-fallback.aui.tsx
- https://github.com/assistant-ui/assistant-ui/blob/997bd84b6d2fc8ddfb42260b030ee3e2e56a2bd2/packages/ui/src/components/react/assistant-ui/elements/tool-group.aui.tsx

Adaptations use project CSS tokens instead of Tailwind, localized text, and the project's existing tooltip component. Tool details omit raw arguments; canvas approvals retain the project's explicit paid-run authorization. Decorative animations and unsupported demo actions are not included.

## License

MIT License

Copyright (c) 2026 AgentbaseAI Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Three.js

The 3D stage bundles Three.js 0.187.0 locally, including its official OrbitControls and TransformControls. The Three.js MIT license applies:

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Cinemap scene resources

The separately hosted scene templates and optional private cloud asset library contain scene data originally obtained from Cinemap (www.cinemap.video). These are loaded on explicit selection, using authenticated, checksum-verified reads. Original Cinemap source code and editor bundles are not distributed with this app. The 64 × 64 metre blank terrain uses the native DirectorX brush grid. The terrain editor includes brush recipes and picker artwork. Terrain geometry, scene packages and asset previews are retrieved from the private cloud library. Meshoptimizer (MIT) decodes compressed scenes and simplifies dense geometry. PNGJS (MIT) reads embedded terrain textures. Their licenses are included in the desktop resources.

The 3D stage and example room, performer and props are independently authored; no Director or MiniMax source code or assets are redistributed.

## FFmpeg and FFprobe

DirectorX invokes FFmpeg and FFprobe as separate programs to encode and inspect videos. The app uses compatible local tools when available. If either is missing or incompatible, setup downloads a platform-specific pair from Jellyfin and verifies the archive and both executable files with SHA-256. The application installer contains the download client and license notice. The executables come from [Jellyfin-FFmpeg release v8.1.3-2](https://github.com/jellyfin/jellyfin-ffmpeg/releases/tag/v8.1.3-2) or [Jellyfin's distribution mirror](https://repo.jellyfin.org/files/ffmpeg/).

The downloaded FFmpeg 8.1.3-Jellyfin and FFprobe binaries for Windows x64 and macOS arm64/x64 are copyright the FFmpeg developers and contributors. These GPL builds include the x264 encoder and carry the GNU General Public License version 3 or later. Setup writes the license and source information alongside the tools as `COPYING.GPLv3` and `SOURCE.txt`. Consult the [pinned Jellyfin source and build recipes](https://github.com/jellyfin/jellyfin-ffmpeg/tree/v8.1.3-2), [license text](https://github.com/jellyfin/jellyfin-ffmpeg/blob/v8.1.3-2/COPYING.GPLv3), [FFmpeg licensing details](https://ffmpeg.org/legal.html) and [x264 source](https://code.videolan.org/videolan/x264). System installations and user-supplied binaries carry their own distributors' licenses.

## Local word alignment

- `onnxruntime-node` / `onnxruntime-common` 1.23.2, Microsoft, MIT: https://github.com/microsoft/onnxruntime . Native CPU runtime is staged under `out/node_modules` for macOS/Windows; its license is included there.
- Chinese model: `onnx-community/wav2vec2-large-xlsr-53-chinese-zh-cn-ONNX`, revision `269b21c2b6ea9bebaa5d6b17bfeebf5a23beaa7b`, Apache-2.0. Source: https://huggingface.co/onnx-community/wav2vec2-large-xlsr-53-chinese-zh-cn-ONNX ; original: https://huggingface.co/jonatasgrosman/wav2vec2-large-xlsr-53-chinese-zh-cn .
- English model: `Xenova/wav2vec2-base-960h`, revision `a19f851b3d42865797e410752b4c570c871e4825`, Apache-2.0. Source: https://huggingface.co/Xenova/wav2vec2-base-960h ; original: https://huggingface.co/facebook/wav2vec2-base-960h .

Models are downloaded on first explicit alignment use and cached in the application profile; they are not included in installers. Model files are pinned and SHA-256 verified. Inference receives local project audio only; no transcript/audio is sent to the model host.

The runtime is pinned to 1.23.2 to retain Intel macOS binaries alongside Apple Silicon and Windows. Its installer-only `adm-zip` dependency is overridden to 0.6.1; installer helpers are not staged into the application runtime. Later package builds omit Intel macOS: https://github.com/microsoft/onnxruntime/issues/27961 .

## YuNet face detector

The reference-video analyzer uses the March 2023 YuNet ONNX model from [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet). The bundled weights have SHA-256 `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`. The model's MIT notice accompanies the weights in `assets/reference-analysis/LICENSE`.
