# FEAT-172 应用内置图片 MCP（本地候选）

整体迁移 `contract-impact=breaking`：旧原生入口停用、内置凭据改为运营方预置。固定 Runtime 协议不变，无产品过渡/历史迁移。Owner 为 Agent Runtime Team；用户已接受实施，并追加选定专家不可用不使用内置兜底。

`jsonschema/media-generation/v1.schema.json` 是 MCP 输入、封闭结果与私有 Host 桥接的源。Host 生成图片，应用自带 MCP 转接，Runtime 通过原生工具发现/执行；Host native display 消费同源 Go DTO。没有 Desktop 新 IPC 或专家提交变更。

`document-runtime/v1` 的 AdapterStartup 增加可选 `media` 对象，包含 MCP capability 和独立 Host bridge token；已有未带 media 的消息仍被新 adapter 接受。新消息只能发给同次构建的新 adapter。旧 tool/status DTO 保持，Artifact status 可在文档功能关闭时查询。

本地 generation/consumer checks：

```sh
node scripts/generate-media-generation.mjs --consumer=host --check
node scripts/generate-document-runtime.mjs --consumer=host --check
node scripts/generate-document-runtime.mjs --consumer=desktop --check
node --test tests/media-generation.test.mjs tests/document-runtime.test.mjs
```

锁记录 `local_worktree_candidate`、release=false，未发布 tag。实施前完整基线为 `d658a2bd5dd6ebd5ae5c79a547489eca205d6ede`，原支持窗口保持。该基线结构比较通过不等同于新应用对旧应用的行为兼容；当前直接切换由用户明确授权。

Host、adapter、launcher 按同源检查一起构建/激活；回退应整体回退该应用源码/构建，不能重新打开旧原生 producer。重复调用/未知结果不会授权重新派单，只有用户改变/移除专家后的新请求可恢复内置路由。

2026-11-12实现复审修订为 `contract-impact=semantic`：MCP HTTP与原生通知是独立连接，仅对Host已经准备的根轮次等待原生身份绑定，最多5000ms；未绑定超时返回既有`state_pending`，未占用本轮生成名额，供应商调用为0。取消或绑定不符仍拒绝。原生终态只能关闭匹配轮次；已发布的成功回执不因稍后的取消改写。字段、枚举、固定Runtime及专家选择协议不变，现有adapter无需新响应解析；新Host可直接使用现有adapter。上述语义修复复用同一未发布候选与比较基线，不新增发布版本。

## 2026-12-04 生图输入拒绝与轮次停止

MiniMax 直调和 Kimi 工具发现都使用此契约。两条路径的工具说明均明确 1,500 个 Unicode 字符上限、两个必填字段和纯文字生图的 `false` 取值。用户已经给出完整且符合上限的描述时，两条入口的说明都要求模型直接沿用原文。网关按字段、类型和长度给出原因。桌面接收的原生工具活动可以展示实际长度与上限。

本次修订为 `contract-impact=semantic`。参数拒绝后，适配器通过专用媒体凭据把原生线程与轮次标识送到 `reject-input`。宿主按权威绑定锁住该轮图片派单，调用原生 `turn/interrupt`，等待确认后才结束这次工具调用。并发拒绝共用一次停止结果。已派单的图片保留自身状态，已接纳的视频可以继续查询和交付。供应商调用返回终态失败或未知时保留原回执。成功暂存的图片继续走原有交付确认。下一条用户消息建立独立轮次。

账号启动器从同一工作树构建 Host 和媒体适配器，按二者内容校验值安装至版本目录。部署和回退使用配对的构建。该停止行为从新进程启动后生效。定向回环验收使用固定 Runtime、实际 MCP 适配器和本机供应商替身，覆盖两种模型入口、同轮命令停止及新一轮合法请求。

### 本机验收记录

| 检查 | 结果 |
| --- | --- |
| MiniMax 直调与 Kimi 工具发现 | 两种入口均可读到长度约束。1,737 字符输入触发一次生图调用、零供应商调用和零本地命令。Kimi 同一执行单元中排在拒绝之后的目录查询也未执行。 |
| 同一聊天的新一轮 | 两种入口均接受 1,500 个 Unicode 字符。测试供应商各生成一张 PNG，读取字节与发送的样本一致，Artifact 确认状态为 committed。 |
| 并发与已有任务 | 定向 Go 竞态检查覆盖同轮重复拒绝、请求已派单、已有图片、专家路由、视频操作和过期轮次。参考图正向路径及视频交付回归通过。 |
| 来源与构建 | 生图契约的六个既有类型与实施前提交 `b9ada312e80dc426e2a3727c3209b8741992d2a0` 的校验约束一致。Host 绑定、Rust 适配器与源契约的生成检查通过，账号入口已构建配对制品。 |
| 仓库级检查 | Contracts lint 与 Rust 产品目标的严格 Clippy 通过。全量安全生成检查仍报告已有的 `context-window`、`runtime-chat-models` 两份来源锁过期。Rust 全目标严格 Clippy 仍报告原有 `src/main.rs` 测试模块位置告警。 |

验证使用本机回环的模型回复和图片样本。真实模型及付费图片供应商未调用，外部服务状态与实际画质未验。按用户安全条款跳过包含强杀、权限破坏或攻击注入的整套验收，这些异常场景不计入结果。单独从 Runtime 重建历史时，原生协议可能省略已中断且未完成的工具项。桌面已收到的工具开始事件包含可保存的输入诊断。
