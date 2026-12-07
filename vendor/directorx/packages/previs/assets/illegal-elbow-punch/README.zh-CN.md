# 本地肘击动作源文件

`Illegal Elbow Punch.fbx` 由项目所有者从 `input/Illegal Elbow Punch.fbx` 提供，包含 65 个 Mixamo 命名骨骼，以及 53 条通道、时长 2.266667 秒的 `mixamo.com` 动画。动作库显示名称为 **肘击 / Illegal Elbow Punch**，稳定 ID 为 `builtin.illegal-elbow-punch.v1`。

桌面应用运行时加载 `../../src/assets/illegal-elbow-punch-rig.json` 中提取的确定性数据，包括原始骨骼变换与四元数动画轨道。可在仓库根目录重新生成：

```sh
node tools/extract-walking-rig.mjs "packages/previs/assets/illegal-elbow-punch/Illegal Elbow Punch.fbx" illegal-elbow-punch
```

JSON 中记录源文件 SHA-256、缩放比例与提取设置。保留原始 65 个关节，额外添加应用稳定根节点，与行走动作使用相同的语义 ID 和 1.8 米身高归一化。去除根节点 X/Z 位移，保留髋部上下起伏及原始全身动作，因此空间移动仍由规划动线控制。循环速度和按事件时长拉伸均使用同一采样逻辑，编辑视窗、预演与导出结果一致。运行时无需联网或解析 FBX。

白模几何由应用生成，角色颜色保持不变。原始 FBX 仅作为项目所有者提供的可复现源文件留存，不构成独立素材库授权声明。

英文：[README.md](README.md)
