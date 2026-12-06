# 提示词模板集

通用约定：

- {ASPECT} 默认 vertical 9:16；
- 所有提示词末尾加约束：no on-screen text, clean frame（文字全部后期加）；
- 同一主体的描述整段复用，不要每镜改写；
- 生成后先看首帧，首帧不合格就重生成，别指望剪辑救。

## 视觉设定前缀（多镜复用）

```
{ASPECT}, {TIME_OF_DAY}, {SUBJECT_FIXED_DESCRIPTION}, {KEY_LIGHT_COLOR} backlight with {ACCENT_COLOR} accent lights, haze and smoke, high contrast, motion blur, high-speed camera feel, no on-screen text
```

## 1. 大字卡

```
Kinetic typography card, solid {BG_COLOR} background, one bold {CASE} word {KEYWORD} in {ACCENT_COLOR} centered, flat clean design, wide margins, 9:16
```

## 2. 意象底字卡

```
Full-frame {MOTION_BACKGROUND}, one white bold word layered center, high contrast, cinematic, deep background space reserved for text overlay, 9:16
```

## 3. 真人主口播

```
{ASPECT} medium shot of {PRESENTER} in a plain {WARDROBE_COLOR} top, sitting in {LOCATION}, holding {PROP}, speaking directly to camera with {EMOTION}, {LIGHTING} lighting, clean empty space above head and to both sides, shallow depth of field, static or slow push-in, no on-screen text
```

## 4. 高角度俯拍工作镜

```
{ASPECT} high-angle top-down shot, {PRESENTER} at a {DESK_SURFACE} desk doing {TASK}, foreground {SMALL_PROP}, soft top light, clean and bright, static camera, no on-screen text
```

## 5. 屏幕/道具焦点特写

```
{ASPECT} close-up on {DEVICE}, screen showing {SCREEN_CONTENT}, the real person behind heavily blurred into a silhouette, dark surroundings, screen glow as key light, very shallow depth of field, no on-screen text
```

## 6. 有/无前景对比镜（成对生成）

```
Shot A: camera on the floor behind blurred {FOREGROUND_OBJECTS} framing all edges.
Shot B: identical framing, no foreground.
Same subject, same pose both shots: {PRESENTER} lying on {SURFACE} holding {PROP}, {ROOM}, natural window light, static.
```

## 7. 分屏证据钩子

```
{ASPECT} vertical split screen, top half: {EVIDENCE_SCREEN} with one large readable figure {BIG_NUMBER}; bottom half: presenter at a desk with {MIC} talking to camera, {WARM_KEY} key and {COOL_FILL} background; 1:1 split, no on-screen text
```

## 8. 等轴测剖面

```
Isometric 3D cutaway diorama of {SYSTEM}, floating on a dark {BG_COLOR} gradient, cross-section revealing {LAYERS_AND_PARTS}, bold glowing {ARROW_COLOR} arrows showing {FLOW}, clean studio lighting, high-detail educational render, no text labels, 9:16
```

## 9. 剖面推近高亮

```
Closer isometric view of the same {SYSTEM} cutaway, {KEY_ZONE} highlighted with a glowing {HIGHLIGHT_COLOR} overlay, arrows tracing the path through {COMPONENTS}, dark background, slow push-in, no text
```

## 10. 剖面下潜到写实特写（图生视频首尾帧）

```
Start frame: isometric cutaway of {SYSTEM}. End frame: realistic side cross-section close-up of {MICRO_DETAIL}. Camera smoothly pushes in and dives into the model, photorealistic macro texture, bright natural light
```

## 11. 理想成品大景（收束用）

```
{ASPECT} high-angle photo of a stunning {IDEAL_VERSION} at {ASPIRATIONAL_LOCATION}, vivid {SEASON} sunlight, saturated colours, inviting postcard look, space at bottom for caption
```

## 12. 八字幕与版式规范（交给剪辑或自动化）

```
Captions: 1–3 words per group; appear on the spoken word (sync <= 3 frames); hold {0.4-0.9}s; base {BASE_FONT} {BASE_COLOR}; one keyword per sentence in {ACCENT_FONT} at {1.5-2}x uppercase; anchor {ANCHOR_POSITION}; never overlap face, hands, bottom 15% or right 10% safe area.
Titles: {TITLE_LINES} in {ACCENT_COLOR} bold, locked from {T_START}s to end of hook; no more than one title layer on screen at a time.
```

## 13. 清单网格版式

```
{ASPECT} collage: full-frame {GRID_RxC} grid of four {ITEM_NAME} example photos; centered cut-out of {PRESENTER} chest-up, fixed position; huge {ACCENT_COLOR} number {INDEX} above the head; {LABEL} centered below the face; flat, no borders, no shadows
```

## 14. 白底 UI 推焦

```
{ASPECT} pure white background, centered {PLATFORM} profile UI with {THUMBNAILS}, grey label reading {PIVOT_WORD} at bottom; digital push-in on thumbnail {N}, seamlessly scaling into a rounded video card
```
