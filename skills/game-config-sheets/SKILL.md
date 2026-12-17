---
name: game-config-sheets
description: 将游戏玩法需求按模块分类自动拆解为配置表（如技能表、强化效果表、随机事件表、系统模块表等），支持自定义表字段结构、与飞书电子表格双向同步，并在游戏代码中实现状态为「新增」或「有更新」的配置行后回写为「已实现」。当需要创建、修改、同步或落地实现游戏玩法配置表时使用。
---

# 游戏玩法配置表 (飞书表格) 工作流规范

本插件维护当前项目的所有游戏玩法配置表，总目录存储在 `./game-configs/registry.json`，单表定义在 `./game-configs/tables/<tableId>.json`，游戏运行时直接读取的 JSON 导出在 `./game-configs/runtime/<tableId>.json`，并与绑定的**飞书电子表格**双向同步。

## 命令速查 (OhMyGame v3)

- `omg game-config-sheets status` — 检查飞书凭据状态与当前项目绑定的工作簿
- `omg game-config-sheets registry-list` — 查看总目录、表字段与各状态行数统计
- `omg game-config-sheets plan-tables` — 按模块拆解并新建/更新一张或多张配置表
- `omg game-config-sheets schema-update <tableId>` — 新增、更新或移除非固定业务字段
- `omg game-config-sheets rows-query` — 按 `statuses` / `tableId` / `ids` / `search` 查询配置行
- `omg game-config-sheets rows-upsert <tableId>` — 批量写入配置行或通过 `markImplementedIds` 标记「已实现」
- `omg game-config-sheets sync` — 与飞书电子表格执行双向/拉取/推送同步
- `omg game-config-sheets bind <create|bind|unbind>` — 创建、绑定或解绑飞书电子表格
- `omg game-config-sheets reset` — 清空本地配置表并清理远端旧子表（保留 `_Registry` 总目录页）

## 1. 模块分类与建表规则

1. **先查总表**：开始建表或修改前，先运行 `omg game-config-sheets registry-list`（或调用 `game_config_sheets_registry_list`）查看当前项目已创建的所有配置表、字段结构与待办统计，避免重复建表。
2. **按玩法模块自动归类**：根据用户的玩法描述或现有代码结构，自动将配置拆解为合理模块分类，常见标准表包括：
   - **技能模块**（如 `skill_config` 技能表：冷却、伤害倍率、施法距离、元素类型、关联强化 ID）
   - **强化效果**（如 `buff_effect` 强化效果表：触发条件、持续时间、叠加上限、数值修正 JSON）
   - **随机事件**（如 `random_event` 随机事件表：触发权重、前置条件、选项文本、奖惩效果）
   - **系统模块**（如 `system_module` 系统模块表：模块开关、解锁等级、核心全局参数）
   - 玩家指定的任意自定义表或自定义字段（通过 `plan-tables` 或 `schema-update` 增改）。
3. **中文表名与总目录同步**：
   - 调用 `plan-tables` 或 `schema-update` 时，`title` **必须填写中文表名**（如 `技能表`、`道具增益表`），不要只填英文 `tableId`；插件会自动将中文表名同步到飞书总目录表 `_Registry` 第 2 列（`表名称`）并在面板展示，也支持在飞书 `_Registry` 第 2 列直接修改中文名并同步回本地。
4. **固定必填列不可省略或删除**：
   - `id`：行唯一主键（建议使用清晰的语义前缀，如 `sk_fireball`、`bf_atk_up`、`ev_shrine_01`）。
   - `status`：仅允许枚举值 `新增`、`有更新`、`已实现`、`规划中`。

## 2. 状态流转与代码实现闭环（严禁跳步）

- **严禁实现「规划中」**：`规划中` 仅作前期设计规划，**严禁在游戏代码中实现「规划中」的功能或改动其状态**。
- **拆解与改表阶段**：
  - Agent 新建的待落地配置行，状态必须保持为 `新增`。
  - 仅作前期设计规划、暂不安排实现的功能或数值配置行，状态应设为 `规划中`。
  - 修改已为 `已实现` 行的数值或字段内容时，状态必须置于 `有更新`（插件会自动比对已实现快照并降级为 `有更新`）。
- **拉取玩家改动阶段**：
  - 当玩家在飞书电子表格网页端编辑了配置或新增了字段列后，先调用 `omg game-config-sheets sync`（`direction: "both"`）拉取最新内容。插件会自动保留玩家新增的自定义列，并将改动过的行识别为 `新增` 或 `有更新`；若玩家将某行标记为 `规划中`，同步后会保留其 `规划中` 状态。
- **代码实现与回写阶段**：
  1. 调用 `omg game-config-sheets rows-query`（**务必传入 `statuses: ["新增", "有更新"]`**，切勿把 `规划中` 当作待实现项）获取所有待处理行。
  2. 游戏运行时代码优先读取 `./game-configs/runtime/<tableId>.json` 中的结构化数据，避免在业务代码中硬编码重复数值，确保后续改表同步即可生效；对于新增机制（如新技能行为、新事件逻辑、新强化公式），在游戏源码中补全对应实现（忽略 `_status === "规划中"` 的行）。
  3. **仅在代码修改完成、构建/校验通过且确认游戏内实际效果与表行完全一致后**，调用 `omg game-config-sheets rows-upsert` 传入 `markImplementedIds` 将已完成的行状态更新为 `已实现`（会自动更新快照并同步回飞书电子表格）。
  4. 若某行因条件不足暂未实现，保留其 `新增` 或 `有更新` 状态并在回复中明确说明，切勿提前标为 `已实现`；状态为 `规划中` 的行保持原状，不在代码实现流程中修改。
