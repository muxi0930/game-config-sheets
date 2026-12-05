import { connect } from "/_ohmygame/plugin-ui.js";

const host = await connect();
const $ = (id) => document.getElementById(id);

const state = {
  registry: {
    spreadsheetId: "",
    spreadsheetTitle: "",
    spreadsheetUrl: "",
    lastSyncedAt: "",
    tables: [],
  },
  auth: null,
  selectedTableId: "",
  tableQuery: "",
  pendingRows: [],
  deselectedPendingKeys: new Set(),
  syncingTableIds: new Set(),
  nativeBlocked: false,
};

const GAME_TERM_ZH = {
  item: "道具",
  items: "道具",
  buff: "增益",
  buffs: "增益",
  debuff: "减益",
  skill: "技能",
  skills: "技能",
  ability: "技能",
  effect: "效果",
  effects: "效果",
  random: "随机",
  event: "事件",
  events: "事件",
  system: "系统",
  module: "模块",
  modules: "模块",
  config: "配置",
  cfg: "配置",
  table: "表",
  data: "数据",
  weapon: "武器",
  weapons: "武器",
  equip: "装备",
  equipment: "装备",
  armor: "防具",
  monster: "怪物",
  enemy: "敌人",
  enemies: "敌人",
  boss: "首领",
  hero: "英雄",
  character: "角色",
  player: "玩家",
  level: "关卡",
  stage: "关卡",
  wave: "波次",
  drop: "掉落",
  loot: "战利品",
  reward: "奖励",
  rewards: "奖励",
  shop: "商店",
  store: "商店",
  quest: "任务",
  task: "任务",
  mission: "任务",
  achievement: "成就",
  talent: "天赋",
  rune: "符文",
  relic: "遗物",
  relics: "遗物",
  card: "卡牌",
  deck: "卡组",
  pet: "宠物",
  stat: "属性",
  stats: "属性",
  attr: "属性",
  attribute: "属性",
  upgrade: "强化",
  growth: "成长",
  craft: "合成",
  recipe: "配方",
  dialog: "对话",
  dialogue: "对话",
  story: "剧情",
  map: "地图",
  room: "房间",
  sound: "音效",
  audio: "音频",
  ui: "界面",
  localization: "本地化",
  lang: "多语言",
  global: "全局",
  const: "常量",
};

function resolveChineseTableTitle(tableId, rawTitle = "") {
  const candidate = String(rawTitle ?? "").trim();
  if (/[\u4e00-\u9fa5]/.test(candidate)) return candidate;
  const source = candidate || String(tableId ?? "").trim();
  if (!source) return "";
  const tokens = source
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (tokens.length === 0) return source;
  let matchedCount = 0;
  const parts = tokens.map((tok) => {
    const zh = GAME_TERM_ZH[tok.toLowerCase()];
    if (zh) {
      matchedCount++;
      return zh;
    }
    return tok;
  });
  if (matchedCount === 0) return candidate || source;
  const joined = parts.join("");
  return joined.endsWith("表") ? joined : `${joined}表`;
}

function showBanner(message, tone = "warning") {
  const banner = $("notice-banner");
  if (!message) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  banner.setAttribute("tone", tone);
  banner.textContent = message;
  banner.hidden = false;
}

async function toast(message, tone = "default") {
  try {
    await host.request("ui.toast", { message: String(message).slice(0, 500), tone });
  } catch {
    // ignore toast rate limit
  }
}

function isFeishuSheetUrl(url) {
  return /^https?:\/\/[^/]*(?:feishu\.cn|larksuite\.com)\//i.test(String(url || "").trim());
}

async function openInWorkspaceBrowser(url) {
  if (!url) {
    await toast("该表尚未关联飞书电子表格链接，请先绑定或新建工作簿并同步。", "danger");
    return;
  }
  if (!isFeishuSheetUrl(url)) {
    showBanner(
      "当前项目残留了旧版非飞书表格链接，请先点击上方「解绑」再新建或绑定飞书电子表格。",
      "warning",
    );
    return;
  }
  try {
    await host.request("browser.open", { url });
  } catch (err) {
    showBanner(`无法打开内置浏览器: ${err?.message || err}`, "bad");
  }
}

async function readLocalRegistryAndPending() {
  try {
    const raw = await host.files.text("game-configs/registry.json");
    const parsed = JSON.parse(raw);
    state.registry = {
      spreadsheetId: parsed.spreadsheetId || "",
      spreadsheetTitle: parsed.spreadsheetTitle || "",
      spreadsheetUrl: parsed.spreadsheetUrl || "",
      lastSyncedAt: parsed.lastSyncedAt || "",
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
    };
  } catch {
    state.registry = {
      spreadsheetId: "",
      spreadsheetTitle: "",
      spreadsheetUrl: "",
      lastSyncedAt: "",
      tables: [],
    };
  }

  const pending = [];
  for (const t of state.registry.tables) {
    try {
      const tableText = await host.files.text(`game-configs/tables/${t.tableId}.json`);
      const doc = JSON.parse(tableText);
      const businessCols = (doc.columns || []).filter(
        (c) => c.key !== "id" && c.key !== "status",
      );
      for (const row of doc.rows || []) {
        if (row.status === "新增" || row.status === "有更新") {
          const previewPairs = businessCols
            .slice(0, 3)
            .map((c) => `${c.title}:${row[c.key] ?? ""}`)
            .join(" | ");
          pending.push({
            key: `${t.tableId}:${row.id}`,
            tableId: t.tableId,
            tableTitle: t.title,
            id: String(row.id),
            status: row.status,
            summary: previewPairs || "—",
          });
        }
      }
    } catch {
      // ignore missing table file
    }
  }
  state.pendingRows = pending;
  const activePendingKeys = new Set(pending.map((r) => r.key));
  for (const key of state.deselectedPendingKeys) {
    if (!activePendingKeys.has(key)) {
      state.deselectedPendingKeys.delete(key);
    }
  }

  if (
    state.selectedTableId &&
    !state.registry.tables.some((t) => t.tableId === state.selectedTableId)
  ) {
    state.selectedTableId = "";
  }
}

async function refreshAuthStatus() {
  try {
    const res = await host.request("command.run", { command: "status" });
    state.nativeBlocked = false;
    if (res?.auth) {
      state.auth = res.auth;
    }
  } catch (err) {
    const msg = String(err?.message || err || "");
    state.nativeBlocked = true;
    state.auth = {
      authenticated: false,
      error: msg,
    };
  }
}

async function updateComposerContext() {
  try {
    const tables = state.registry.tables;
    if (!tables.length) {
      await host.context.clear();
      return;
    }
    const selected = tables.find((t) => t.tableId === state.selectedTableId);
    if (selected) {
      const c = selected.rowCounts || {};
      await host.context.set({
        label: `配置表: ${selected.title} (${selected.tableId})`,
        text: [
          `当前聚焦游戏配置表: ${selected.title} (${selected.tableId})，模块分类: ${selected.category}`,
          `状态统计: 新增 ${c.added ?? 0}，有更新 ${c.updated ?? 0}，已实现 ${c.implemented ?? 0}，规划中 ${c.planning ?? 0}`,
          `字段列表: ${(selected.columns || []).map((col) => `${col.title}(${col.key})`).join(", ")}`,
          `运行时数据文件: ${selected.runtimeFile || `./game-configs/runtime/${selected.tableId}.json`}`,
        ].join("\n"),
      });
    } else {
      const totalPending = state.pendingRows.length;
      const totalPlanning = tables.reduce((sum, t) => sum + (t.rowCounts?.planning ?? 0), 0);
      await host.context.set({
        label: `玩法配置表 (${tables.length} 张表, ${totalPending} 待实现)`,
        text: [
          `项目已创建配置表 (${tables.length} 张): ${tables.map((t) => `${t.title}[${t.category}]`).join("、")}`,
          `待实现总行数 (新增+有更新): ${totalPending}`,
          totalPlanning > 0 ? `规划中总行数 (仅规划，不实现): ${totalPlanning}` : "",
          state.registry.spreadsheetUrl ? `飞书电子表格: ${state.registry.spreadsheetUrl}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    }
  } catch {
    // ignore composer context errors in preview
  }
}

function renderAuthSection() {
  const statusEl = $("auth-status");
  const hasSheet = Boolean(state.registry.spreadsheetId);

  if (!state.auth) {
    statusEl.setAttribute("tone", "neutral");
    statusEl.textContent = "检查中…";
  } else if (state.nativeBlocked) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = "未就绪";
  } else if (!state.auth.authenticated) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = state.auth.feishuPartial ? "凭据不完整" : "待配置凭据";
  } else if (!hasSheet) {
    statusEl.setAttribute("tone", "neutral");
    statusEl.textContent = "待创建总表";
  } else if (!state.registry.lastSyncedAt) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = "待同步";
  } else {
    statusEl.setAttribute("tone", "good");
    statusEl.textContent = "已同步";
  }

  $("bound-sheet-box").hidden = !hasSheet;
  $("unbound-sheet-box").hidden = hasSheet;

  if (hasSheet) {
    const legacyLink =
      state.registry.spreadsheetUrl && !isFeishuSheetUrl(state.registry.spreadsheetUrl);
    if (legacyLink) {
      showBanner(
        "当前项目仍绑定着旧版非飞书链接，请点击「解绑」后重新新建或绑定飞书电子表格。",
        "warning",
      );
    }
    $("sheet-title").textContent =
      state.registry.spreadsheetTitle || `飞书表格 (${state.registry.spreadsheetId.slice(0, 12)}…)`;
    $("last-synced").textContent = state.registry.lastSyncedAt
      ? `上次同步：${new Date(state.registry.lastSyncedAt).toLocaleString()}`
      : "已绑定飞书电子表格，点击右上角「一键双向同步」拉取最新内容";
  }
}

function renderRegistrySection() {
  const tables = state.registry.tables;
  const totalPending = tables.reduce((sum, t) => sum + (t.rowCounts?.pending ?? 0), 0);
  const totalPlanning = tables.reduce((sum, t) => sum + (t.rowCounts?.planning ?? 0), 0);

  const totalBadge = $("total-pending-badge");
  totalBadge.setAttribute("tone", totalPending > 0 ? "warning" : "good");
  totalBadge.textContent =
    totalPending > 0
      ? `${totalPending} 条待实现`
      : totalPlanning > 0
        ? `0 条待实现 · ${totalPlanning} 规划中`
        : "全部已实现";

  $("empty-tables").hidden = tables.length > 0;
  $("tables-browser").hidden = tables.length === 0;

  const query = state.tableQuery.trim().toLowerCase();
  const filteredTables = query
    ? tables.filter((t) => {
        const chineseName = resolveChineseTableTitle(t.tableId, t.title);
        return [t.tableId, t.title, chineseName, t.category]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(query));
      })
    : tables;

  $("tables-match-count").textContent = query
    ? `${filteredTables.length} / ${tables.length} 张`
    : `共 ${tables.length} 张`;

  const listEl = $("tables-list");
  const emptySearchEl = $("empty-search-tables");
  listEl.hidden = filteredTables.length === 0;
  emptySearchEl.hidden = tables.length === 0 || filteredTables.length > 0;

  const items = filteredTables.map((t) => {
    const item = document.createElement("omg-list-item");
    const counts = t.rowCounts || {
      added: 0,
      updated: 0,
      implemented: 0,
      planning: 0,
      total: 0,
    };
    const chineseName = resolveChineseTableTitle(t.tableId, t.title);
    item.setAttribute("heading", t.tableId || chineseName);
    item.setAttribute(
      "description",
      `[${t.category || "未分类"}] ${chineseName} · 共 ${counts.total ?? 0} 行 · ${(t.columns || []).length} 列`,
    );
    if (state.selectedTableId === t.tableId) {
      item.classList.add("selected-item");
    }
    item.addEventListener("click", (e) => {
      if (e.target.closest("omg-button, button")) return;
      state.selectedTableId = state.selectedTableId === t.tableId ? "" : t.tableId;
      renderRegistrySection();
      void updateComposerContext();
    });

    const trailing = document.createElement("div");
    trailing.className = "table-row-actions";

    if (counts.added > 0) {
      const bAdd = document.createElement("omg-badge");
      bAdd.setAttribute("tone", "info");
      bAdd.textContent = `新增 ${counts.added}`;
      trailing.append(bAdd);
    }
    if (counts.updated > 0) {
      const bUpd = document.createElement("omg-badge");
      bUpd.setAttribute("tone", "warning");
      bUpd.textContent = `有更新 ${counts.updated}`;
      trailing.append(bUpd);
    }
    if (counts.planning > 0) {
      const bPlan = document.createElement("omg-badge");
      bPlan.setAttribute("tone", "neutral");
      bPlan.textContent = `规划中 ${counts.planning}`;
      trailing.append(bPlan);
    }
    if (!counts.added && !counts.updated && ((counts.implemented ?? 0) > 0 || !counts.planning)) {
      const bDone = document.createElement("omg-badge");
      bDone.setAttribute("tone", "good");
      bDone.textContent = `已实现 ${counts.implemented ?? 0}`;
      trailing.append(bDone);
    }

    const isSyncing = state.syncingTableIds.has(t.tableId);
    const syncBtn = document.createElement("omg-button");
    syncBtn.setAttribute("variant", "secondary");
    syncBtn.setAttribute("title", `仅双向同步「${chineseName}」`);
    syncBtn.setAttribute("aria-label", `仅同步 ${chineseName}`);
    syncBtn.textContent = "同步";
    syncBtn.busy = isSyncing;
    syncBtn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      if (state.syncingTableIds.has(t.tableId)) return;
      state.syncingTableIds.add(t.tableId);
      setButtonBusy(syncBtn, true);
      try {
        await runNativeWithBusy(syncBtn, "sync", { tableId: t.tableId });
        state.syncingTableIds.delete(t.tableId);
        renderRegistrySection();
        await toast(`已完成「${chineseName}」双向同步`, "success");
      } catch {
        // banner already shown
      } finally {
        if (state.syncingTableIds.delete(t.tableId)) {
          renderRegistrySection();
        }
      }
    });
    trailing.append(syncBtn);

    const openBtn = document.createElement("omg-button");
    openBtn.setAttribute("variant", "secondary");
    openBtn.textContent = "打开表 ↗";
    openBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const url = t.sheetUrl || state.registry.spreadsheetUrl;
      void openInWorkspaceBrowser(url);
    });
    trailing.append(openBtn);

    item.append(trailing);
    return item;
  });

  listEl.replaceChildren(...items);

  // Render scrollable pending preview table with row checkboxes
  const pendingSection = $("pending-section");
  const filteredPending = getFilteredPendingRows();

  pendingSection.hidden = tables.length === 0;
  $("pending-divider").hidden = tables.length === 0;
  const tableEl = $("pending-table");
  tableEl.columns = [
    { key: "select", heading: "", width: "36px" },
    { key: "tableTitle", heading: "表名" },
    { key: "id", heading: "ID" },
    { key: "status", heading: "状态" },
    { key: "summary", heading: "关键字段摘要" },
  ];
  tableEl.rows = filteredPending.map((r) => {
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "pending-row-check";
    check.dataset.rowKey = r.key;
    check.checked = !state.deselectedPendingKeys.has(r.key);
    check.setAttribute("aria-label", `选择 ${r.tableTitle} ${r.id}`);
    check.addEventListener("change", () => {
      if (check.checked) state.deselectedPendingKeys.delete(r.key);
      else state.deselectedPendingKeys.add(r.key);
      updatePendingActionButtons();
    });

    const badge = document.createElement("omg-badge");
    badge.setAttribute("tone", r.status === "新增" ? "info" : "warning");
    badge.textContent = r.status;
    return {
      key: r.key,
      cells: {
        select: check,
        tableTitle: r.tableTitle,
        id: r.id,
        status: badge,
        summary: r.summary,
      },
    };
  });

  updatePendingActionButtons();
}

function getFilteredPendingRows() {
  return state.selectedTableId
    ? state.pendingRows.filter((r) => r.tableId === state.selectedTableId)
    : state.pendingRows;
}

function updatePendingActionButtons() {
  const filteredPending = getFilteredPendingRows();
  const selectedCount = filteredPending.filter(
    (r) => !state.deselectedPendingKeys.has(r.key),
  ).length;
  const hasRows = filteredPending.length > 0;

  $("btn-pending-select-all").disabled = !hasRows;
  $("btn-pending-invert").disabled = !hasRows;

  const implBtn = $("btn-implement-pending");
  implBtn.textContent = hasRows ? `一键生成待办提示词 (${selectedCount})` : "一键生成待办提示词";
}

async function reloadAll() {
  await Promise.all([readLocalRegistryAndPending(), refreshAuthStatus()]);
  renderAuthSection();
  renderRegistrySection();
  await updateComposerContext();
}

function setButtonBusy(buttonEl, busy) {
  if (!buttonEl) return;
  if ("busy" in buttonEl) {
    buttonEl.busy = busy;
    return;
  }
  buttonEl.disabled = busy;
  buttonEl.classList.toggle("is-busy", busy);
  if (busy) buttonEl.setAttribute("aria-busy", "true");
  else buttonEl.removeAttribute("aria-busy");
}

async function runNativeWithBusy(buttonEl, command, input) {
  setButtonBusy(buttonEl, true);
  showBanner("");
  try {
    const params = input !== undefined ? { command, input } : { command };
    const res = await host.request("command.run", params);
    await reloadAll();
    if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
      showBanner(res.warnings.join("\n"), "warning");
    }
    return res;
  } catch (err) {
    const msg = err?.message || String(err);
    showBanner(msg, "bad");
    throw err;
  } finally {
    setButtonBusy(buttonEl, false);
  }
}

// Event bindings
$("btn-sync").addEventListener("click", async () => {
  try {
    const res = await runNativeWithBusy($("btn-sync"), "sync");
    const stats = res?.stats;
    if (stats && typeof stats.skippedTables === "number") {
      await toast(
        `双向同步完成（推送 ${stats.pushedTables} 张，无变化跳过 ${stats.skippedTables} 张）`,
        "success",
      );
    } else {
      await toast("飞书电子表格双向同步完成", "success");
    }
  } catch {
    // banner already shown
  }
});

$("btn-open-master").addEventListener("click", () => {
  void openInWorkspaceBrowser(state.registry.spreadsheetUrl);
});

$("btn-unbind-sheet").addEventListener("click", async () => {
  try {
    await runNativeWithBusy($("btn-unbind-sheet"), "bind", { mode: "unbind" });
    await toast("已解除当前工作簿绑定", "success");
  } catch {
    // banner already shown
  }
});

$("btn-create-sheet").addEventListener("click", async () => {
  try {
    const res = await runNativeWithBusy($("btn-create-sheet"), "bind", { mode: "create" });
    await toast("已创建并绑定飞书电子表格", "success");
    if (res?.spreadsheetUrl) {
      await openInWorkspaceBrowser(res.spreadsheetUrl);
    }
  } catch {
    // banner already shown
  }
});

async function handleBindSheet() {
  const url = $("input-bind-url").value.trim();
  if (!url) {
    showBanner("请先输入飞书电子表格链接或 Token。", "warning");
    return;
  }
  try {
    const res = await runNativeWithBusy($("btn-bind-sheet"), "bind", {
      mode: "bind",
      spreadsheetUrlOrId: url,
    });
    $("input-bind-url").value = "";
    await toast("已绑定并同步飞书电子表格", "success");
    if (res?.spreadsheetUrl) {
      await openInWorkspaceBrowser(res.spreadsheetUrl);
    }
  } catch {
    // banner already shown
  }
}

$("btn-bind-sheet").addEventListener("click", () => void handleBindSheet());
$("input-bind-url").addEventListener("keydown", (e) => {
  if (e.key === "Enter") void handleBindSheet();
});

const helpTipBtn = $("btn-help-tip");
helpTipBtn.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    helpTipBtn.blur();
  }
});

const tableSearchEl = $("input-table-search");
tableSearchEl.addEventListener("input", () => {
  state.tableQuery = tableSearchEl.value || "";
  renderRegistrySection();
});
tableSearchEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && tableSearchEl.value) {
    e.stopPropagation();
    tableSearchEl.value = "";
    state.tableQuery = "";
    renderRegistrySection();
  }
});

$("btn-pending-select-all").addEventListener("click", () => {
  const filteredPending = getFilteredPendingRows();
  for (const r of filteredPending) {
    state.deselectedPendingKeys.delete(r.key);
  }
  for (const check of $("pending-table").querySelectorAll(".pending-row-check")) {
    check.checked = true;
  }
  updatePendingActionButtons();
});

$("btn-pending-invert").addEventListener("click", () => {
  const filteredPending = getFilteredPendingRows();
  for (const r of filteredPending) {
    if (state.deselectedPendingKeys.has(r.key)) {
      state.deselectedPendingKeys.delete(r.key);
    } else {
      state.deselectedPendingKeys.add(r.key);
    }
  }
  for (const check of $("pending-table").querySelectorAll(".pending-row-check")) {
    check.checked = !state.deselectedPendingKeys.has(check.dataset.rowKey || "");
  }
  updatePendingActionButtons();
});

$("btn-implement-pending").addEventListener("click", async () => {
  const btn = $("btn-implement-pending");
  btn.busy = true;
  showBanner("");
  try {
    await readLocalRegistryAndPending();
    renderRegistrySection();
    const filteredPending = getFilteredPendingRows();
    const chosenRows = filteredPending.filter(
      (r) => !state.deselectedPendingKeys.has(r.key),
    );

    if (filteredPending.length > 0 && chosenRows.length === 0) {
      await toast("请至少勾选一条要实现的待办配置行", "warning");
      return;
    }

    const lines = [
      "请使用玩法配置表插件工具（config_rows_query / config_rows_upsert），仅读取并实现以下已勾选的「新增」或「有更新」配置行：",
    ];
    if (chosenRows.length > 0) {
      for (const r of chosenRows.slice(0, 50)) {
        lines.push(`- [${r.tableTitle} (${r.tableId})] id=${r.id} (${r.status})：${r.summary}`);
      }
      if (chosenRows.length > 50) {
        lines.push(`- …其余已勾选 ${chosenRows.length - 50} 条请调用 config_rows_query 查询`);
      }
    } else {
      lines.push(
        "- 请先调用 config_sheets_sync 和 config_rows_query（仅筛选 statuses: [\"新增\", \"有更新\"]）检查是否有待实现配置行；忽略状态为「规划中」的行。",
      );
    }
    lines.push(
      "要求：仅对上述列出的配置行在游戏代码中完成实现或更新，并接入 ./game-configs/runtime/ 下的配置数据；确认游戏内实际效果与表配置完全一致后，调用 config_rows_upsert(markImplementedIds) 将这些行标记为「已实现」并同步回飞书电子表格。",
      "注意：未在以上清单中的待办行以及状态为「规划中」的配置行，本次均暂不实现，也不要改动其状态。",
    );

    await host.request("composer.fill", { text: lines.join("\n") });
    await toast("已将已勾选的待实现清单填入对话框，按发送即可交由 Agent 执行", "success");
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  } finally {
    btn.busy = false;
  }
});

async function handleResetAndRegenerate() {
  const confirmed = await host.request("ui.confirm", {
    title: "确认删除所有配置并重新生成？",
    message:
      "警示：此操作将立即删除本地所有已创建的配置表与运行时配置，并清空已绑定飞书总表下的全部旧子表（保留总目录页），随后在总表上从头重新生成全套配置。此操作不可恢复，是否确认继续？",
    confirmLabel: "确认删除并重新生成",
  });
  if (!confirmed) return;

  const extra = $("input-plan-prompt").value.trim();
  const btn = $("btn-reset-regenerate");
  await runNativeWithBusy(btn, "reset");

  const sheetHint = state.registry.spreadsheetId
    ? `当前项目已保留并清空了飞书总表（${state.registry.spreadsheetTitle || state.registry.spreadsheetId}）的总目录页。`
    : "如尚未绑定飞书总表，请先创建或绑定总表后同步。";

  const lines = [
    "所有旧配置表及飞书旧子表已被清空。请对当前项目进行完整分析，并在总表上从头重新生成全套系统配置表：",
    `1. 全面扫描项目源码、游戏玩法循环、已有系统/功能模块与硬编码数值（${sheetHint}）。`,
    "2. 按游戏模块系统性拆解并规划所有需要的配置表（如全局/系统模块、角色/属性、技能/武器/装备、敌人/关卡/波次、道具/强化词条、随机事件/任务/成长系统等，完整覆盖全部所需系统、功能与玩法）。",
    "3. 调用 config_plan_tables 重新创建全部配置表：每张表必须填写中文 title（自动填入飞书总目录第 2 列）、语义化 tableId 与模块 category，并保留 id 与 status 列，自动推送到飞书总表生成对应子表。",
    "4. 准确标注行状态：源码中已实现且与数值一致的现有内容标记为「已实现」；需要立即接入实现的待办项标记为「新增」；仅做前期规划、暂不安排实现的功能/数值标记为「规划中」（「规划中」行仅记录规划，不要在代码中实现）。",
    "5. 引导/整理已有业务代码优先读取 ./game-configs/runtime/<tableId>.json 中的配置数据，最后汇总输出拆解后的系统配置清单与待办项。",
  ];
  if (extra) {
    lines.push(`补充需求：\n${extra}`);
  }

  await host.request("composer.fill", { text: lines.join("\n") });
  if (extra) $("input-plan-prompt").value = "";
  await toast("已删除所有旧配置表，并填入重新生成提示词", "success");
}

$("btn-reset-regenerate").addEventListener("click", () => void handleResetAndRegenerate());

async function handleInitPlanPrompt() {
  const extra = $("input-plan-prompt").value.trim();
  const existingSummary =
    state.registry.tables.length > 0
      ? `\n当前已登记配置表：${state.registry.tables
          .map((t) => `${resolveChineseTableTitle(t.tableId, t.title)}(${t.tableId})`)
          .join("、")}。`
      : "";

  const lines = [
    "请对当前已有游戏项目进行完整分析，并按照「游戏玩法配置表 (飞书表格)」工作流一键初始化全套系统配置表：",
    "1. 全面扫描项目源码、游戏玩法循环、已有系统/功能模块与硬编码数值，并先调用 config_registry_list 查看当前已建配置表（避免重复建表）。" +
      existingSummary,
    "2. 按游戏模块系统性拆解并规划所有需要的配置表（如全局/系统模块、角色/属性、技能/武器/装备、敌人/关卡/波次、道具/强化词条、随机事件/任务/成长系统等，按项目实际玩法覆盖全部核心系统与功能）。",
    "3. 调用 config_plan_tables 批量创建或补全所有配置表：每张表必须填写中文 title（同步至飞书总目录第 2 列）、语义化 tableId 与模块 category，并保留 id 与 status 列。",
    "4. 准确标注行状态：源码中已实现且与数值一致的现有内容填入配置表并标记为「已实现」；待实现的功能/数值标记为「新增」；仅做前期规划、暂不安排实现的内容标记为「规划中」（「规划中」行仅记录规划，不要在代码中实现），并自动同步到飞书电子表格。",
    "5. 引导/整理已有业务代码优先读取 ./game-configs/runtime/<tableId>.json 中的配置数据，最后汇总输出拆解后的系统配置清单与待办项。",
  ];
  if (extra) {
    lines.push(`补充需求：\n${extra}`);
  }

  await host.request("composer.fill", { text: lines.join("\n") });
  if (extra) $("input-plan-prompt").value = "";
  await toast("已将项目初始化提示词填入对话框，按发送即可交由 Agent 执行", "success");
}

$("btn-init-plan").addEventListener("click", () => void handleInitPlanPrompt());

async function handleFillPlanPrompt() {
  const idea = $("input-plan-prompt").value.trim();
  const selected = state.registry.tables.find((t) => t.tableId === state.selectedTableId);
  const focusNote = selected ? `（当前选中表：${selected.title} [${selected.tableId}]）` : "";
  const prompt = idea
    ? `请根据以下需求${focusNote}，调用 config_plan_tables / config_schema_update / config_rows_upsert 新增或对已有系统配置表重新生成与拆解（确保每张表包含中文 title、id 列与状态列：新增/有更新/已实现/规划中；仅做规划暂不实现的内容可标为「规划中」，切勿在代码中实现「规划中」的功能）并同步到飞书电子表格：\n${idea}`
    : `请分析当前项目的游戏玩法${focusNote}，自动按模块分类拆解、创建或更新游戏配置表（确保每张表包含中文 title、id 列与状态列：新增/有更新/已实现/规划中；仅做规划暂不实现的内容可标为「规划中」，切勿在代码中实现「规划中」的功能），并同步到飞书电子表格。`;
  await host.request("composer.fill", { text: prompt });
  $("input-plan-prompt").value = "";
  await toast("已将配置表改动提示词填入对话框", "success");
}

$("btn-fill-plan").addEventListener("click", () => void handleFillPlanPrompt());

// Live reactivity on project file updates, toolbar commands, and panel reopen
host.on("files", ({ paths }) => {
  if (!paths || paths.some((p) => p.startsWith("game-configs/"))) {
    void readLocalRegistryAndPending().then(() => {
      renderAuthSection();
      renderRegistrySection();
      void updateComposerContext();
    });
  }
});

host.on("command", ({ command, error }) => {
  if (error) {
    showBanner(error, "bad");
    return;
  }
  if (command === "sync") {
    void reloadAll();
  }
});

host.on("open", ({ state: openState }) => {
  if (openState && typeof openState === "object" && openState.tableId) {
    state.selectedTableId = String(openState.tableId);
    renderRegistrySection();
    void updateComposerContext();
  }
});

window.addEventListener("focus", () => {
  void reloadAll();
});

await reloadAll();
