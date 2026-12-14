# 本地 Walking 动作源文件

`Walking.fbx` 由项目所有者从 `input/Walking.fbx` 提供，用于本次功能。文件含 Mixamo 命名的 `Beta_Surface` 与 `Beta_Joints` 人偶网格、65 个独立骨骼名称，以及时长 1.366667 秒的 `mixamo.com` 行走动画（53 条通道，动态通道各 42 个采样）。FBX 加载器为两个网格生成同名骨骼副本，运行时骨架按名称去重。空的 `Take 001` 动画会被忽略。

桌面 App 内置 `../../src/assets/walking-rig.json` 的精简、确定性动作数据；播放与导出时不解析 FBX、不加载贴图。在仓库根目录运行 `node tools/extract-walking-rig.mjs` 可重新生成数据。JSON 记录了源文件 SHA-256 和转换参数。运行时不需要远端下载。

位置统一归一化到 1.8 米人偶。去除根节点 X/Z 平移并保留髋部上下起伏，由用户规划的动线控制角色在场景内的移动。原始手指和脚趾关节全部保留。这里保留原 FBX 用于可复现转换，不将其声明为获得独立授权的素材库；该本地素材不代表拥有其他远端素材的使用权。

## 行走（短周期）

`Walking-31f.fbx` 是项目所有者补充提供的 `Walking.fbx`，SHA-256 为 `92df1e4e45d6394798e8ff5d28f4a99642de83ba84fd5c186df96eeddc194daf`。65 根原始骨骼与既有行走骨架一致。新增动作在 30 fps 下包含 32 个采样，跨 31 个帧间隔，时长 1.033333 秒。53 个动画通道中包含髋部位移，原片每周期水平前进 1.845 米。导演台保留髋部上下起伏，角色动线控制水平移动。

原有「行走」仍使用 `builtin.walking.v1`，新增「行走（短周期）」使用独立的 `builtin.walking-31f.v1`。在当前工作树根目录运行以下命令可重建短周期动作。

```sh
node tools/extract-walking-rig.mjs packages/previs/assets/walking/Walking-31f.fbx walking-31f
```

英文版：[README.md](README.md)
