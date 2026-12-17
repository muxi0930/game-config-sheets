# 游戏玩法配置表 (飞书表格) / Game Config Sheets (Feishu)

尝试探索结合 Agent 和面向系统配置的游戏开发模式：按玩法/模块/系统自动拆解或创建游戏配置表，双向同步飞书电子表格，并追踪每行数据的「新增 / 有更新 / 已实现 / 规划中」状态闭环，驱动 Agent 系统性实现需求并导出运行时 JSON。

An [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) v3 plugin (`muxi0930/game-config-sheets`).

## 安装 / Install

```bash
omg plugin add muxi0930/game-config-sheets
```

## 飞书应用配置 / Feishu Setup

1. 打开 OhMyGame **设置 › 插件 › 飞书配置**（`Settings › Plugins › Feishu Config`）。
2. 在飞书开放平台（`open.feishu.cn`）创建企业自建应用，开通 `sheets:spreadsheet` 与 `drive:drive` 相关权限并发布应用版本。
3. 填入 **App ID**、**App Secret**（可选协作者邮箱 / `open_id`、服务区域 `feishu` / `lark`、默认工作簿链接），点击 **保存配置** 并可点击 **测试连接** 验证。

> 说明：由于飞书 `tenant_access_token` 接口要求将 `app_id` 与 `app_secret` 放入 JSON 请求体，非敏感配置（App ID、协作者、区域、默认工作簿链接）通过 OhMyGame 内置 `omg.store` 保存在 `<home>/plugin-data/game-config-sheets/store.json`，而 `App Secret` 单独隔离在 `0600` 权限的 `<home>/plugin-data/game-config-sheets/feishu-secret.json` 中（`omg plugin store` 不可见），既不进入游戏项目仓库，也永不向界面或 Agent 回显明文。

## 使用方式 / Usage

### 项目面板

在项目工作区点击 `+` 打开 **玩法配置表**（`Config Sheets`）右侧面板：

- 一键创建总表或绑定已有飞书电子表格，并在内置浏览器中直接打开编辑；
- 搜索并查看所有已建配置表、状态徽章与待实现行预览；
- 勾选待实现行后一键附加提示词到聊天框，交由 Agent 实现并自动回写「已实现」。

### CLI / Agent 命令

```bash
omg game-config-sheets status
omg game-config-sheets bind create --title "My Game - 游戏玩法配置表"
omg game-config-sheets registry-list
omg game-config-sheets rows-query --input '{"statuses":["新增","有更新"]}'
omg game-config-sheets sync
```

完整命令列表：`status`, `bind`, `sync`, `reset`, `registry-list`, `plan-tables`, `schema-update`, `rows-query`, `rows-upsert`。

## 本地开发与发布 / Develop & Publish

```bash
# 校验 manifest、页面、Skill 与只读 examples
omg plugin check .

# 链接本地目录热重载调试
omg plugin dev . --yes

# 渲染亮/暗色页面截图检查
omg plugin shot game-config-sheets

# 发布新版本到 GitHub Release（生成 .tar.gz，v3 市场会自动收录）
omg plugin publish .
```
