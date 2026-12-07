# 情绪物理化技术 (Physicalization of Emotion)
在 AI 视频生成中，抽象情感指令容易导致生成结果不可控。本技术要求将所有情绪降级为物理事件描述：
- 错误（抽象）：She looks very sad and starts crying.
- 正确（物理）：A single tear crosses the lower lash line and travels down the right cheek. Her lips tremble slightly.

通过锁定其余身体部位（no head turning, no blinking unless specified），并配合浅景深（Shallow DoF）与极缓推镜，可以最大化利用 AI 模型对静态画面的微调能力，实现毫米级的高质感表情演变。