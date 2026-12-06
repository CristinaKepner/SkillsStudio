---
name: product-commercial
description: "产品广告 / TVC / Product commercial（题材形式）：产品是唯一英雄：先锁产品参考图（导演批准后随每个镜头自动携带），已提供的素材直接绑定，不重新生成。 当用户提到广告、TVC、产品、宣传片、带货、电商、新品、卖点、品牌片、commercial、advert、ad spot、product video、promo、brand film、tvc时使用。"
---

# 产品广告 / TVC · Product commercial

维度：题材形式 · 价值：high · 适用输入：idea、product-asset、reference-image

## 做法

- 产品是唯一英雄：先锁产品参考图（导演批准后随每个镜头自动携带），已提供的素材直接绑定，不重新生成。
- 结构：钩子→问题/场景→产品登场→细节微距→使用场景→英雄镜头+标语；每镜 3–5 秒；最后留 1 秒 hero frame。
- 产品在微距、手部接触和英雄镜头里都不能变形，标志与屏显文字用引号逐字写明；需要锁首帧的镜头先出一张关键帧。
- 光写明主光方向与反射控制（哑光/高光材质分别写），背景单一主色；摄影语言用具体术语（macro, slow push-in, top-down）。
- 元素图→（可选关键帧）→镜头视频→音轨→合成，每阶段确认。

## 节点配方

```text
image(产品图) → views(产品三视图) → light → camera → image-generate(场景 i2i) → video-generate ; if(产品形变) → image-edit
```

## 触发词

广告 · TVC · 产品 · 宣传片 · 带货 · 电商 · 新品 · 卖点 · 品牌片 · commercial · advert · ad spot · product video · promo · brand film · tvc

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown。由 SkillsLab 导出，规则经过整理。
