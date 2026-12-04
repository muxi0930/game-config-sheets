<img width="223" height="154" alt="image" src="https://github.com/user-attachments/assets/67773880-d118-4695-822f-80e49ec23259" /># 游戏玩法配置表 (飞书表格)

尝试探索结合 Agent 和面向系统配置的游戏开发模式，按玩法/模块/系统自动拆解或创建游戏配置，双向同步云表格（飞书表格），并追踪表内数据行状态，命令 Agent 系统性实现需求。

An [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) plugin, `muxi0930/game-config-sheets`.

<img width="1662" height="2760" alt="image" src="https://github.com/user-attachments/assets/5fbab790-bd4a-45b9-8a76-20e204c771e2" />

## Develop

1. `npm install`
2. In OhMyGame, open **Plugins › Add plugin › This computer**, choose this
   folder and turn on **Develop**. The app reloads the plugin when a file
   changes, with the files a release includes.
3. `npm run check` checks the package the way OhMyGame does when it's added.

Translate `locales/zh-CN.json`; until then it repeats `locales/en.json`.

## Publish

OhMyGame's market lists plugins released on GitHub, in a public repository
with the topic `ohmygame-plugin` owned by the user or organization whose
name, lowercased, is the publisher `muxi0930`. For each release:

1. Raise `version` in both `package.json` and
   `.ohmygame-plugin/plugin.json`.
2. Publish it from OhMyGame's Plugin Builder (**Publish to GitHub**), or push
   the tag `v<version>`: in a folder exported from OhMyGame,
   `.github/workflows/release.yml` packs the plugin and attaches it to the
   tag's release as a `.zip`, making the release if there isn't one.

Add a license before publishing.
