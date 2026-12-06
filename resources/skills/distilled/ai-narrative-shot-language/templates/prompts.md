# 提示词模板库

规则：一条提示 = 一条动作链 + 一种运镜 + 一个主光源 + 画幅与质感。占位符用花括号，替换时保持英文。模板不指定真实人物或既有 IP。

## 通用后缀

```
{aspect} cinematic film still, naturalistic motivated lighting, shallow depth of field, fine film grain, {grade}
```

## 1. 前景遮挡揭示推镜

```
Cinematic {aspect}, {weather} day at {location}. Two {foreground_objects} fill the extreme left and right foreground symmetrically, forming a narrow gap. Far behind, out of focus, {protagonist} stands alone holding {prop}. The {foreground_objects} slowly {exit_motion} out of frame as the camera pushes in through the gap, ending on a close-up of {protagonist}'s still, restrained face. {cold_grade}, soft diffuse light, shallow depth of field, film grain.
```

## 2. 同步后拉崩溃

```
Cinematic {aspect}, {protagonist} in {costume}, tears on face, starts in close-up; camera slowly dollies back as {pronoun} collapses to {pronoun_possessive} knees on {ground_surface} and throws head back crying out at the sky; {environment} revealed behind, wide empty space around the figure, {light_condition} soft diffused light, muted {palette}, film grain, shallow depth of field deepening as the frame widens.
```

## 3. 符号场俯拍

```
Cinematic {aspect}, high overhead extreme wide shot of {enclosed_space} covered with hundreds of {symbol_objects} arranged in a {pattern}, more {symbol_objects} drifting down through the air, {protagonist} entering small in frame, soft overcast daylight, {warm_grade}, grain.
```

## 4. 符号场跟随（角色视线高度）

```
Cinematic {aspect}, camera at {protagonist_height} eye level following {protagonist} in {costume} through {enclosed_space} carpeted with {symbol_objects}, {protagonist} turning in wonder and looking up at the falling {symbol_objects}, {secondary_figure} blurred at the entrance behind, soft overcast daylight, {warm_grade}, grain.
```

## 5. 同场景肢体情绪下坠

```
Cinematic {aspect} frontal symmetrical shot, {space} carpeted with {symbol_objects}, {dark_background} behind. {protagonist} runs toward camera, slows, stops with arms limp staring down, then sinks to sit among the {symbol_objects}, hugging knees and burying face. A few {symbol_objects} keep drifting down. Camera at eye level, static or slow push in, soft overcast light, {warm_grade}, melancholic stillness, film grain.
```

## 6. 威胁剪影 + 遮黑

```
{style} animation, {weather} night at {location}, {victim} sitting alone in a small pool of warm light, a tall black silhouette of {threat} slowly rising behind them unnoticed, cold blue-grey palette, static camera, {duration}s, ends on a hard cut to black.
```

## 7. 尖叫对冲大特写

```
{style} extreme close-up of {bystander} screaming with eyes shut and mouth wide open, arms raised, warm {light_source} light, exaggerated comedic expression, slight camera shake, under 1 second.
```

## 8. 暗场聆听

```
Near-darkness interior, extreme close-up of {character}'s hand pressed flat against {barrier_surface}, face in profile leaning on it, listening intently, faint cool rim light on knuckles and cheek, static camera, almost no movement, {aspect} film look, heavy shadows.
```

## 9. 坠物慢镜代替反应

```
Floor-level low angle, slow motion, {prop} already lying fallen on {floor_material} in the foreground, {residual_detail} rising from it, out of focus in the background {character} in {costume_color} running toward {exit}, {interior_details}, cold muted grade with {accent_color} accents, {aspect}.
```

## 10. 觉醒蓄力（单镜三段）

```
{style} close-up of {hero}, first frightened with wide eyes, then frowning with determination while gripping {weapon}, then eyes and {weapon} igniting with glowing {power_color} energy, {environment_color} {interior} background, static camera, {duration}s.
```

## 11. 四拍动作链

```
Over-the-shoulder shot of {protagonist} in {costume} firing {weapon}, {projectile} trailing toward {target_location}, {environment}, warm backlight, mist, cinematic motion.
```

```
Close-up in {dark_location}: {projectile} strikes and embeds into {target_object}, single hard side light, black background, dust particles, macro detail.
```

```
High-angle aerial view of {connecting_element} stretched across {vast_terrain}, a line of small figures {traversal_action}, swirling mist below, epic scale, rim light on rocks.
```

```
Medium shot of {protagonist} in {costume} holding {weapon}, {companion} {traversal_action} in the background, hazy {light_color} backlight, epic atmosphere, photoreal texture.
```

## 12. 微距一击 + 击飞倒地

```
Macro close-up of {protagonist} with eyes shut in effort, driving {signature_prop} into a crack in {opponent_surface}, debris flying, side light, dark background, impact moment.
```

```
{protagonist} violently knocked back and tumbling across {floor_surface}, heavy motion blur, dust; ending ground-level low angle of {protagonist} lying unconscious, {weapon} behind them, lens flare with chromatic aberration, stillness.
```

## 13. 过肩逆光单镜头张力

```
Over-the-shoulder shot from behind {hero} in dark silhouette occupying the right third of frame, holding {weapon}, watching {target} in {setting} with {atmosphere} and god rays streaming through, backlit golden haze, sparkling highlights; {hero} slowly raises and readies {weapon}, {target} startles and {escape_action}, single continuous shot, cinematic {aspect}.
```

## 14. 收束大远景落幅

```
Extreme wide shot of {main_structure} {disaster_state} under {sky_condition}, tall smoke plume, small silhouettes of {survivors} in the foreground, cold surroundings with one hot focal point, static camera, {aspect}.
```

## 15. 参数 UI → 成片（片尾 CTA）

```
Motion graphics on black: {brand} title in glossy metallic {title_color} with {decor} slides in; dark UI grid of rounded cards labeled {option_list}, selected cards glowing with {highlight_color} outlines; then a {highlight_color} dot-matrix vignette opens revealing a fast, motion-blurred shot of {action_scene}.
```

## 常见负向约束

- 不要：extra limbs, warped face, floating objects, text artifacts, watermark（水印除非确实需要）。
- 卡通必须写 flat 2D, thick clean outlines, no 3D shading。
- 逆光必须写 silhouette, deep shadow, rim light only。
- 慢镜必须写 slow motion, object already fallen, only smoke moving（避免烛台悬浮）。
