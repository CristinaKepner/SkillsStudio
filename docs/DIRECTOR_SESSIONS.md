# Director 首次创作时的两个会话

**只有 A 会复用 Codex 对话线程。SkillsStudio 另行保存项目数据和跨项目偏好，A 和 B 都能使用。** 普通咨询只需 A。下图展示用户通过对话触发首次完整规划的流程。

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as SkillsStudio
    participant A as A · 持久导演会话
    participant B as B · 临时规划会话
    U->>S: 提出创作需求
    S->>A: 当前消息、最近对话、项目摘要与偏好
    A->>S: 通过 MCP 提交需求变更和规划请求
    A-->>S: 返回回复，本轮结束
    Note over S: 保存需求和账本，组装规划输入
    S->>B: 项目需求、账本、素材、技能与偏好
    B-->>S: 一次返回完整规划，临时会话结束
    Note over S: 校验并保存规划和对话
    S-->>U: 展示回复和规划
    S->>A: 下次对话恢复原线程，注入最新项目摘要
```

**会话之间靠项目数据衔接。** A 还负责追问、查阅素材和调用工具。B 不继承 A 的聊天记录或工具历史。它一次生成导演方案、角色与场景、分镜、运镜、灯光和声音。A 写回复时还没看到 B 的结果。

例如，用户追加“全片不要旁白”时，如果这句话只留在聊天里，B 就可能漏掉。当前完整规划路径也没有单独传入 `lab_replan.instruction`，因此这类约束应写入项目需求或需求账本。

实现见 [对话与规划调度](../src/main/lab/ipc.mjs#L1166)、[规划输入](../src/main/lab/plan.mjs#L94) 和 [线程恢复](../src/main/lab/director-session.mjs#L17)。

## 待解决问题

- [ ] **1. 统一 Session A 和 B 的创作流程**

  A 在 B 生成规划前就结束本轮，用户补充的要求可能在交接时丢失，A 也无法当场检查规划。拟让同一个 Director Thread 通过 MCP 提交完整规划或局部修改，由 SkillsStudio 校验、保存并返回结果。

  验收时，用“全片不要旁白”测试追加约束是否进入最终规划。提交校验失败时，Director 能在同一轮修正并重新提交，确认保存成功后再向用户报告完成。

## 已完成 · Director 对话迁移到 App Server

Session A 在每次对话执行期间通过标准输入输出连接 `codex app-server`，复用项目目录中的 Thread ID。对话结束后关闭进程、本轮模型代理和 MCP 服务。旧版 `codex exec` 创建的项目线程也通过 `thread/resume` 恢复。Session B 仍用 `codex exec --ephemeral` 生成结构化规划。

| 时机 | 发送消息后的行为 |
|---|---|
| 空闲 | 创建或恢复项目 Thread，调用 `turn/start` |
| 对话正在启动 | 先排队，收到本次请求的 Turn ID 后追加 |
| 对话执行中 | 调用 `turn/steer`，用 `expectedTurnId` 校验目标，保留本轮已有工具结果 |
| 原轮次已结束或明确拒绝追加 | 等当前请求结束后按顺序发起下一轮 |
| 连接异常，无法确认是否送达 | 提示错误并把文字放回草稿，避免自动重复执行 |
| 独立规划或 3D 搭建期间 | 排队等待，不向临时规划进程追加消息 |

停止活跃对话时调用 `turn/interrupt`，保留项目 Thread。追加要求影响后续决策，已执行的操作不会自动撤销。

实现见 [App Server 通信](../src/main/lab/director-server.mjs)、[模型代理](../src/main/codex-proxy.mjs) 和 [消息调度](../src/renderer/lab.js#L1190)。
