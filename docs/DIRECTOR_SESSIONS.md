# Director 的持久会话

每个项目使用一条持久的 Codex Thread（原 Session A）。首次创作、后续聊天、整片重做和各环节的「重做」按钮都复用这条线程。导演在自己的工具循环里提交规划、处理校验反馈，再向用户回复。应用不再启动临时规划会话 B。

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as SkillsStudio
    participant A as Director · 项目 Thread
    U->>S: 聊天或点击重做
    S->>A: 创建或恢复 Thread，开始新 Turn
    A->>S: lab_plan_context 读取规则和项目资料
    S-->>A: 最新规划、素材、技能、需求和待应用修改
    opt 用户中途追加
        U->>S: 全片不要旁白
        S->>A: turn/steer 追加到当前 Turn
    end
    loop 按校验反馈修改
        A->>S: lab_submit_plan 提交方案
        S-->>A: 返回错误，或保存并返回回执
    end
    A-->>U: 说明结果
    U->>S: 继续修改
    S->>A: 同一 Thread 的下一轮
```

## 保存与恢复

- Thread ID 保存在项目的 `director/thread`，会话数据位于 `director/home`。App Server 随调用启动和关闭。重开项目后用 `thread/resume` 恢复，项目分支使用独立 Thread。
- SkillsStudio 在 `project.json` 保存聊天记录、需求账本、规划和资产信息。每轮注入最新项目摘要、近期对话和偏好。历史工具输出和截图会被过滤，导演可以重新读取当前项目。
- 普通咨询不需要提交规划。单镜微调等操作暂存到本轮完成。成功提交规划时，应用同时保存此前暂存的修改，返回 `saved: true`、环节、标题、镜头数和时长。此时即使用户中止剩余回复，已保存的规划仍会保留。
- 通过环节按钮重做时，工具只允许提交该环节。比如重做运镜只应用各镜头的运镜字段。付费生成仍由用户另行确认。

## 追加和停止

| 时机 | 行为 |
|---|---|
| 空闲 | 创建或恢复项目 Thread，调用 `turn/start` |
| 对话正在启动 | 先排队，收到本次请求的 Turn ID 后追加 |
| 聊天或规划执行中 | 调用 `turn/steer`，用 `expectedTurnId` 校验目标，保留本轮工具结果 |
| 原轮次已结束或明确拒绝追加 | 等当前请求结束后按顺序发起下一轮 |
| 连接异常，无法确认是否送达 | 提示错误并把文字放回草稿，避免自动重复执行 |
| 独立 3D 搭建期间 | 排队等待 |
| 停止活跃对话 | 调用 `turn/interrupt`，保留项目 Thread |

实现见 [对话与保存](../src/main/lab/ipc.mjs)、[项目工具](../src/main/lab/director-tools.mjs)、[规划合并](../src/main/lab/plan.mjs) 和 [App Server 通信](../src/main/lab/director-server.mjs)。
