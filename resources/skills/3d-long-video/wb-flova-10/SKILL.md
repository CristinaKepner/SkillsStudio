---
name: wb-flova-10
description: "Flova · 余烬星海 白模轨迹与创作文本（原片 328.145s，对话 50 轮/97,244 字，提示词 97 条，L2 白模 1280×550/4 镜）：写实科幻动画带有东方武侠气息。广阔的金属平台和高大的舱门笼在烟尘里，铁灰、深蓝的暗部衬出天边炽亮的橙金色弧光。黑衣男子有一双机械小腿，身边伴着一台小巧的悬浮机器人。"
---

# Flova · 余烬星海 白模轨迹与创作文本

## 基本规格（视频 + Flova 创作文本）

- **Flova 作品名**：余烬星海（完整长视频 `328.145s`，切取 `53.34s–63.34s` 做 L2 白模）
- **白模规格**：L2（G2 关节白模，Blender 5.2.2 LTS `BLENDER_WORKBENCH`）· `1280×550` · `24 fps` · `240` 帧 · 4 镜 · 2 组空间锚点
- **Flova 文本数据**：末50条对话 `50` 轮（`97,244` 字）· 节点生成提示词 `97` 条（`214,655` 字）
- **随包附带文本文件**：`flova_dialogue_excerpt.md`（人机导演对话节选）、`flova_prompts_sample.json`（节点提示词样本）、`caption_v3.json`、`solution.py`

## Flova 原生用户需求与提示词精选

### 用户对话指令节选

1. 还有什么需要绑定
2. 赤红掠夺团飞船：  透明核桃：  赫利俄斯财团会议室：  以太侯爵：  白昼线：
3. 根据绑定的资产重新生成对话场景的故事板  其他的镜头之前就做好了
4. 先生成 s3-02 这个镜头看看

### 节点生成提示词节选（来自 `flova_prompts_sample.json`）

1. **`Shot_S3_01_Sharpening_video`** (`video`): First (0–3s): Extreme close-up, fixed camera, no character visible. Referencing the blade design and material texture of image_1 <<<869817c5c32f49af952ac80e9bffb588>>>, the Zhanyue blade edge — dark alloy steel with faint Chinese engravings…
2. **`Shot_S3_02_Azhao_Talks_video`** (`video`): Over-the-shoulder shot from directly behind Changsheng <<<37b63a5189df4ccbbca1315ccb8e5002>>>, his broad back and faded brown leather flight jacket filling the lower-center foreground in soft bokeh — only the silhouette of his shoulder and …
3. **`Shot_S3_02_Azhao_Talks_video`** (`video`): Inside the Raven's kitchen <<<d12c94360d7841249ed3035aad229c8e>>>, referencing the industrial sci-fi kitchen environment with warm amber practical lighting, dense hanging utensils, wooden chopping block, and the 'Raven' stellar furnace cast…

## 白模切片画面总览

写实科幻动画带有东方武侠气息。广阔的金属平台和高大的舱门笼在烟尘里，铁灰、深蓝的暗部衬出天边炽亮的橙金色弧光。黑衣男子有一双机械小腿，身边伴着一台小巧的悬浮机器人。

## 逐镜头分镜与时间轴

### 镜头 1（`0.00s – 0.38s`）

画面右上方斜向中央下缘的是一截厚重的钢灰色坡道，末端削成薄薄的斜角，与水平甲板相接。坡面嵌有成排的方孔格栅，侧边可见深色导轨、管件和方形卡箍。左下方的平板上也有一块长方形格栅。迎光的金属棱边泛着银白色，接缝周围有一层浅灰浮尘。

### 镜头 2（`0.38s – 3.04s`）

右侧斜坡前是男子的两条机械小腿，靠前的一只脚在中央偏右，另一只稍远，位于它的左后方。小腿由乌黑的纵向金属杆和银灰色棱面拼成，脚踝外侧有突出的圆盘关节。黑色厚底靴的鞋头圆钝，表面有磨痕，脚背横着宽带。左边的金属格栅与地面齐平，远处一弯淡金色的光映亮了靴尖和贴地的细尘。

### 镜头 3（`3.04s – 5.17s`）

空旷的金属长道贯穿画面中央，深色中缝两旁铺着大小不一的灰褐色板块，间杂微微凸起的方形舱盖和狭长的凹槽。沿两边排列的粗管道有一节节接头，外侧一道道深沟隔开低矮的平台。正前方尽头是一座扁平的放射状建筑，四周散布细塔。右上方巨大的橙白色光弧没入天边的烟云，左侧天空近乎漆黑，零星可见星点。

### 镜头 4（`5.17s – 10.00s`）

门内中央的成年男子背朝这边，右侧脸庞轮廓硬朗，下巴带短胡茬，神情严肃。黑发散落在宽檐金属斗笠下，颈间围着深灰布巾，黑褐色长皮衣有缝边和褶皱，肩部覆着硬片，上臂缀一方旧布章。衣摆下露出金属小腿和黑靴，脚边的浅水里有圈状波纹。他左肩后方悬着一台圆鼓鼓的灰黑色机器人，顶部有小圆盖，背侧装有细长的金属管，两侧是分节短臂和浅褐色吊牌，正面方屏上是青白色的生气表情。左侧是深蓝灰色的厚门框，门外栏杆隐在薄雾里，右上方蜂窝状穹顶透着橙金色逆光。

## 空间实体锚点（Spatial Grounding）

1. **右侧坡道前、靠近格栅的一双机械腿，门内中央偏左的背影**：成年男子，黑色散发，短胡茬，神情严肃，宽檐金属斗笠、深灰围巾、黑褐色长皮衣、机械小腿和厚底黑靴。
2. **门框内侧、男子左肩后方的半空中**：灰黑色圆壳小机器人，顶端圆盖，背侧金属管，短机械臂，褐色吊牌，深色方屏带青白色表情图案。

## 视频参考契约（L2 Reference Role）

> 白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。

## 近似与省略审计（Audit Notes）

- 臂章和吊牌的竖排字迹模糊，无法可靠辨认，未转写。

## 本地 Blender 5.2.2 复现

```bash
blender --background --factory-startup --python solution.py
```
