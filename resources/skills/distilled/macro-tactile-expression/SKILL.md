---
name: macro-tactile-expression
description: "运用极浅景深和微距镜头，将绒毛、水滴、皮肤或金属纹理等物理细节极限放大，把抽象的情感传递或产品卖点转化为观众可见的“物理触感”。当用户要求“展现极致质感”、“放大材质细节”、“用触感表达情绪”、“让画面看起来能摸到”，或需要制作高保真微距特写（如微小生物互动、电子产品高级感展示、微观生长过程）时触发。本技能提供跨题材的通用微距镜头语汇、光影设计（如侧逆轮廓光）、微动态生成管线与拟音建议，利用微观视角有效拉近观众的心理距离。"
---

## 概述
本技能旨在通过极微观视角（Macro / Extreme Close-up）和极浅景深（Shallow Depth of Field），将任何对象（无论是微型生物、手工艺品还是3C电子产品）的表面肌理极限放大。通过结合光影流动、物理交互（触碰、形变）与定制拟音，将抽象的情感、科普概念或商业卖点，转化为观众能够直接共情的“视觉触感”。

## 何时使用
- **展现高级质感**：需要突出产品的材质（如金属光泽、织物纹理、玻璃透光）与精细做工时。
- **抽象概念具象化**：需要将情绪（治愈、恐惧）或科学名词翻译为身体感受（如通过指尖按压绒毛传达柔软与安心）时。
- **制造尺度反差奇观**：表现微小生物/物件与巨大现实环境或人物的交互时。
- **呈现连续微观变化**：如种子破壳、水滴滑落、怀旧物件的无缝形变等。

## 核心输入
- **主体与核心材质**：需要放大的对象及其最显著的物理特征（如绒毛、纹理、水滴、划痕）。
- **传达目标**：希望转化为触感的抽象情绪或产品卖点。
- **交互或微动态**：主体在微观环境下的动作（如呼吸、舒展、光影流转、手指触碰）。
- **光照与氛围**：确立基调的灯光设计（如高键柔光棚拍、黄昏侧逆光）。

## 标准工作流

### 1. 材质锚定与关键帧生成
- 确定核心材质并提炼为固定的**材质提示词前缀**（例如：“可见的纤维与绒毛边缘”、“高分辨率金属拉丝纹理”）。
- 设定极浅景深参数，确保画面中只有极少部分（如眼球、水滴、接触点）在焦段内，背景彻底虚化（奶油般散景）。
- 优先使用图像模型生成一致性极高的关键帧，确保多次抽卡中光向、色温、材质纹理高度统一。

### 2. 光影与构图设计
- **透光与轮廓**：大量使用侧逆光（Side-backlight）或透射光，勾勒绒毛的“金边”或生物组织的半透明感。
- **动态光斑**：对静态工业产品，设计流动的柔光箱高光（Dynamic soft light moving across），赋予静物生命力。
- **尺度参照**：若需表现微小感，必须在前景或背景引入已知尺寸的参照物（如指尖、巨大猫脸、毛线球）。

### 3. 微动态图生视频
- 将关键帧导入视频生成大模型，**严格限制运动幅度**。微距镜头下的剧烈运动极易导致画面形变或失焦。
- 指令仅限于微动：光影流转、毛发/睫毛微颤、缓慢推镜头（Push in）、极慢的呼吸起伏或水滴滑落。
- 跨镜头交互时（如手指抚摸），利用动作顺接（Match on action）在动作加速段进行剪辑掩盖生成瑕疵。

### 4. 声音与BGM设计
- 触觉的建立有一半来自声音。必须设计**贴脸的拟音（Foley）**：如织物摩擦的窸窣声、指尖触碰的低沉闷响、清脆的晶体碰撞声。
- 环境音尽量干净（如纯白噪音），BGM应留白或使用极简拨弦/环境电子乐，切忌喧宾夺主。

## 提示词模板

**1. 材质与光影特写 (静物/产品)**
> Extreme macro close-up of {subject} surface, showing ultra-detailed {material_texture}. Dynamic soft studio lighting moving across the surface, casting elegant highlights. Extremely shallow depth of field, minimalist {background_color} background, 100mm macro lens, high-end commercial photography, highly tactile.

**2. 触感交互揭示 (生物/情感)**
> Macro photography, a {anchor_object_like_finger} gently pressing against {soft_subject}, pressing a visible dent into the {material_e.g._fur_or_petals}. Backlit by warm golden hour light, illuminating the fibers and edges. Shallow depth of field, dust motes in the air, cinematic and intimate, photorealistic.

**3. 尺度反差奇观 (微缩互动)**
> Low-angle macro shot, a miniature {tiny_subject} standing on {everyday_object_as_ground}. In the background, a giant out-of-focus {giant_reference_subject} looms. Shallow depth of field separating the sharp foreground from the soft creamy background. Cinematic lighting, highly detailed textures, surreal scale contrast.

**4. 连续微观演变 (生长/形变)**
> Macro close-up, smooth continuous transformation of {subject_state_A} slowly shifting into {subject_state_B}. High texture visibility, {lighting_condition} highlighting the structural changes. Fixed camera perspective, shallow depth of field, maintaining environment anchors.

## 验收清单 (QA Checklist)
- [ ] **景深控制**：画面是否有明确的焦平面？背景是否形成了奶油般的柔和散景（Bokeh）且无杂乱信息？
- [ ] **触感可信度**：绒毛、水滴、孔隙等纹理细节是否足够锐利、清晰且未糊成一块？
- [ ] **光影塑形**：是否利用了侧逆光或流动的柔光突出了材质的边缘与起伏？
- [ ] **动作幅度**：视频生成是否保持了微距特有的宁静感，无剧烈的镜头漂移或主体结构崩坏？
- [ ] **尺度参照**：若表达微缩世界，画面中是否有易于感知大小的现实锚点物件？

## 避坑指南 (Pitfalls)
1. **AI 自动加戏**：图生视频时，若不明确限制运镜，AI 会默认加上大范围环绕或推拉，导致微距景深逻辑崩溃和材质融化。务必在提示词中强调“static camera, subtle movement”。
2. **景深过浅导致不可辨认**：为了追求微距感将景深推至极端，导致连主体的核心特征（如眼睛、产品Logo）都被虚化。需确保最重要的视觉锚点始终在焦段内。
3. **缺乏材质一致性**：在连续特写或形变镜头中，前后镜头的色彩、纹理密度发生漂移。解决方案：在所有提示词中锁定同一套固定“环境常量与材质后缀”描述。

## 案例示例
1. **情绪具象化拉镜**：从指尖按压绒毛花瓣的特写开始，绒毛在逆光下发亮；随后镜头缓慢一镜拉远，揭示出整个微缩环境。把“治愈感”转换为可见的物理触觉。
2. **工业产品高级感揭示**：连续3个不同视角的极微距特写（边缘曲线、透光材质、底座倒影），光影在表面流转，刻意隐藏全貌制造悬念；最后一个镜头跳切至全景，完成产品的高级感亮相。
3. **虚实尺度反差**：极近距离拍摄一只微缩生物在真实人类掌心上的舒展，通过手掌的皮肤纹理与微缩生物的半透明材质对比，强化真实感与奇观感。
