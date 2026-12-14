# L2 Alpha 人偶

源文件 `Zombie Stand Up.fbx` 由项目所有者提供，SHA-256 为 `60574723052b231fb669f8b06570e27424e395ff19b7a843efcd2841dc78e705`。

L2 角色使用文件中的 `Alpha_Surface` 和 `Alpha_Joints` 两个网格，共 55,320 个三角面。52 根蒙皮骨骼覆盖躯干、四肢与十根手指的各三个指节。导演台另有头顶、指尖和脚趾末端供编辑定位。场次中的既有动作按 Alpha 自身的关节轴心驱动人偶，材质沿用角色的识别色。

在工作树根目录运行以下命令，即可重新生成只含蒙皮模型的 GLB。

```sh
node tools/extract-l2-mannequin.mjs
```

英文版：[README.md](README.md)
