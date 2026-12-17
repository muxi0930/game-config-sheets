// Game Config Sheets project panel (OhMyGame v3 window.omg bridge)
const $ = (id) => document.getElementById(id);
const textDecoder = new TextDecoder();

const IS_ZH = (document.documentElement.lang || "zh-CN").toLowerCase().startsWith("zh");

const TEXT = IS_ZH
  ? {
      syncBtn: "一键双向同步",
      helpLabel: "使用指南",
      helpTitle: "如何使用？",
      helpSteps: [
        "在「设置 › 插件 › 飞书配置」填写 App ID 与 App Secret；",
        "点击下方「一键创建总表」或绑定已有飞书电子表格；",
        "在飞书电子表格编辑数据并将状态标为「新增」或「有更新」，回到面板点击「一键双向同步」；",
        "勾选待实现配置行并点击「一键生成待办提示词」；",
        "在聊天框按发送，交由 Agent 实现并自动回写「已实现」。",
      ],
      registryHeading: "已创建配置表",
      registryEmptyHeading: "当前项目暂无配置表",
      registryEmptyDesc: "在下方输入玩法构想让 Agent 自动拆解建表，或绑定已有飞书配置表。",
      searchPlaceholder: "搜索表名、ID 或分类…",
      searchAria: "搜索已创建配置表",
      emptySearchHeading: "未找到匹配的配置表",
      emptySearchDesc: "请尝试其他表名、英文 ID 或分类关键词。",
      pendingHeading: "待实现行预览（新增 / 有更新）",
      pendingEmpty: "暂无待实现配置行（仅展示 新增 / 有更新）",
      selectAll: "全选",
      invert: "反选",
      implementBtn: (n, has) => (has ? `一键生成待办提示词 (${n})` : "一键生成待办提示词"),
      planHeading: "新增(或对已有)系统/配置表重新生成或拆解",
      planPlaceholder:
        "例如：这是一个肉鸽幸存者游戏，请帮我拆解技能表、强化词条表、随机奇遇事件表和局外成长系统表…",
      planAria: "玩法配置拆解需求",
      fillPlanBtn: "生成配置表改动提示词",
      workbookHeading: "状态与总表配置",
      sheetBadge: "飞书表格",
      openMaster: "打开总表 ↗",
      unbind: "解绑",
      resetRegenerate: "删除所有配置并重新生成",
      initPlan: "一键生成初始化提示词",
      createSheet: "一键创建总表",
      bindPlaceholder: "绑定已有：粘贴飞书表格链接或 Token",
      bindAria: "绑定已有飞书电子表格链接或 Token",
      bindBtn: "绑定",
      settingsHint: "飞书 App ID / App Secret 可在「设置 › 插件 › 飞书配置」中配置。",
      checking: "检查中…",
      notReady: "未就绪",
      credIncomplete: "凭据不完整",
      credMissing: "待配置凭据",
      sheetUnbound: "待创建总表",
      needSync: "待同步",
      synced: "已同步",
      lastSynced: (ts) => `上次同步：${new Date(ts).toLocaleString()}`,
      neverSynced: "已绑定飞书电子表格，点击右上角「一键双向同步」拉取最新内容",
      allDone: "全部已实现",
      pendingCount: (n) => `${n} 条待实现`,
      planningOnly: (n) => `0 条待实现 · ${n} 规划中`,
      matchCount: (shown, total, filtered) => (filtered ? `${shown} / ${total} 张` : `共 ${total} 张`),
      tableDesc: (cat, name, rows, cols) => `[${cat || "未分类"}] ${name} · 共 ${rows} 行 · ${cols} 列`,
      statusLabels: { 新增: "新增", 有更新: "有更新", 已实现: "已实现", 规划中: "规划中" },
      syncOne: "同步",
      openOne: "打开表 ↗",
      colTable: "表名",
      colId: "ID",
      colStatus: "状态",
      colSummary: "关键字段摘要",
      confirmResetHeading: "确认删除所有配置并重新生成？",
      confirmResetMsg:
        "警示：此操作将立即删除本地所有已创建的配置表与运行时配置，并清空已绑定飞书总表下的全部旧子表（保留总目录页），随后在聊天框填入全套重新生成提示词。此操作不可恢复，是否确认继续？",
      cancel: "取消",
      confirmResetBtn: "确认删除并重新生成",
      noSheetUrl: "该表尚未关联飞书电子表格链接，请先绑定或新建工作簿并同步。",
      browserErr: (m) => `无法打开内置浏览器: ${m}`,
      needBindUrl: "请先输入飞书电子表格链接或 Token。",
      needSelectRow: "请至少勾选一条要实现的待办配置行。",
      syncDoneStats: (p, s) => `双向同步完成（推送 ${p} 张，无变化跳过 ${s} 张）`,
      syncDone: "飞书电子表格双向同步完成",
      syncOneDone: (name) => `已完成「${name}」双向同步`,
      unboundDone: "已解除当前工作簿绑定",
      createdDone: "已创建并绑定飞书电子表格",
      boundDone: "已绑定并同步飞书电子表格",
      attachedImpl: "已将已勾选的待实现清单附加到聊天框，按发送即可交由 Agent 执行。",
      attachedReset: "已删除所有旧配置表，并将重新生成提示词附加到聊天框。",
      attachedInit: "已将项目初始化提示词附加到聊天框，按发送即可交由 Agent 执行。",
      attachedPlan: "已将配置表改动提示词附加到聊天框。",
      promptImplSelected: (count, sample) =>
        `请读取 \`omg panels\` 中的 \`selectedPending\`（共 ${count} 条${sample}），用 \`omg game-config-sheets rows-query\` 获取详情后仅实现这些配置行并接入 \`./game-configs/runtime/\`，验证无误后调用 \`omg game-config-sheets rows-upsert\`（markImplementedIds）标为「已实现」并同步飞书；忽略未勾选及「规划中」行。`,
      promptImplCheck:
        "请运行 `omg game-config-sheets sync` 和 `omg game-config-sheets rows-query`（筛选 新增/有更新），若有待实现行则在代码中实现并接入 `./game-configs/runtime/`，完成后调用 `rows-upsert`（markImplementedIds）标为「已实现」；忽略「规划中」行。",
      promptReset: (extra) =>
        `旧配置表已清空。请扫描项目玩法与源码，按模块调用 \`omg game-config-sheets plan-tables\` 重建全套配置表（中文 title、id/status 列并同步飞书），区分「已实现/新增/规划中」并接入 \`./game-configs/runtime/\`。${extra ? `\n补充：${extra}` : ""}`,
      promptInit: (extra) =>
        `请分析当前项目源码与玩法，先运行 \`omg game-config-sheets registry-list\` 检查已有表，再调用 \`omg game-config-sheets plan-tables\` 初始化各模块配置表并同步飞书，准确标注「已实现/新增/规划中」并接入 \`./game-configs/runtime/\`。${extra ? `\n补充：${extra}` : ""}`,
      promptPlan: (focus, idea) =>
        `请${focus ? `针对 ${focus} ` : ""}调用 \`omg game-config-sheets plan-tables\` / \`schema-update\` / \`rows-upsert\` 新增或更新游戏配置表（含中文 title 与状态列，勿实现「规划中」行）并同步飞书${idea ? `：\n${idea}` : "。"}`,
    }
  : {
      syncBtn: "Sync Sheets",
      helpLabel: "How to use",
      helpTitle: "How to use",
      helpSteps: [
        "Configure Feishu App ID & App Secret in Settings › Plugins › Feishu Config.",
        "Click Create Workbook below or bind an existing Feishu Sheet URL.",
        "Edit rows in Feishu Sheets and mark them New (新增) or Updated (有更新), then click Sync Sheets.",
        "Select pending rows and click Attach Pending Prompt.",
        "Send the prompt in chat so the Agent implements changes and marks rows Implemented (已实现).",
      ],
      registryHeading: "Config Tables",
      registryEmptyHeading: "No config tables yet",
      registryEmptyDesc:
        "Describe your game design below to generate tables with AI, or bind an existing Feishu spreadsheet.",
      searchPlaceholder: "Search table name, ID, or category…",
      searchAria: "Search config tables",
      emptySearchHeading: "No matching tables",
      emptySearchDesc: "Try another title, tableId, or category keyword.",
      pendingHeading: "Pending Rows (New / Updated)",
      pendingEmpty: "No pending rows (only New and Updated rows are shown)",
      selectAll: "Select all",
      invert: "Invert",
      implementBtn: (n, has) => (has ? `Attach Pending Prompt (${n})` : "Attach Pending Prompt"),
      planHeading: "Plan or Update Config Tables",
      planPlaceholder:
        "e.g. Roguelike survivor game: decompose skill, buff, random event, and meta progression config tables…",
      planAria: "Gameplay config table design prompt",
      fillPlanBtn: "Attach Plan Prompt",
      workbookHeading: "Feishu Workbook",
      sheetBadge: "Feishu Sheet",
      openMaster: "Open Sheet ↗",
      unbind: "Unbind",
      resetRegenerate: "Reset & Regenerate All",
      initPlan: "Attach Init Prompt",
      createSheet: "Create Workbook",
      bindPlaceholder: "Paste existing Feishu Sheet URL or token",
      bindAria: "Existing Feishu spreadsheet URL or token",
      bindBtn: "Bind",
      settingsHint: "Configure Feishu App ID & App Secret under Settings › Plugins › Feishu Config.",
      checking: "Checking…",
      notReady: "Not ready",
      credIncomplete: "Incomplete credentials",
      credMissing: "Credentials needed",
      sheetUnbound: "No workbook bound",
      needSync: "Not synced",
      synced: "Synced",
      lastSynced: (ts) => `Last synced: ${new Date(ts).toLocaleString()}`,
      neverSynced: "Bound to Feishu Sheets. Click Sync Sheets to pull latest edits.",
      allDone: "All implemented",
      pendingCount: (n) => `${n} pending`,
      planningOnly: (n) => `0 pending · ${n} planning`,
      matchCount: (shown, total, filtered) => (filtered ? `${shown} / ${total}` : `${total} tables`),
      tableDesc: (cat, name, rows, cols) => `[${cat || "General"}] ${name} · ${rows} rows · ${cols} cols`,
      statusLabels: { 新增: "New", 有更新: "Updated", 已实现: "Implemented", 规划中: "Planning" },
      syncOne: "Sync",
      openOne: "Open ↗",
      colTable: "Table",
      colId: "ID",
      colStatus: "Status",
      colSummary: "Summary",
      confirmResetHeading: "Reset all config tables?",
      confirmResetMsg:
        "This immediately deletes all local config tables and runtime JSON files, and clears sub-sheets in the bound Feishu workbook (keeping _Registry). This cannot be undone.",
      cancel: "Cancel",
      confirmResetBtn: "Delete & Regenerate",
      noSheetUrl: "This table is not linked to a Feishu spreadsheet yet. Create or bind a workbook first.",
      browserErr: (m) => `Failed to open built-in browser: ${m}`,
      needBindUrl: "Enter a Feishu spreadsheet URL or token first.",
      needSelectRow: "Select at least one pending row to implement.",
      syncDoneStats: (p, s) => `Sync complete (pushed ${p}, skipped ${s} unchanged).`,
      syncDone: "Two-way Feishu Sheets sync complete.",
      syncOneDone: (name) => `Synced "${name}" two-way.`,
      unboundDone: "Unbound Feishu spreadsheet from this project.",
      createdDone: "Created and bound Feishu spreadsheet.",
      boundDone: "Bound and synced Feishu spreadsheet.",
      attachedImpl: "Attached pending rows prompt to chat composer.",
      attachedReset: "Cleared all old tables and attached regeneration prompt to chat composer.",
      attachedInit: "Attached initialization prompt to chat composer.",
      attachedPlan: "Attached table design prompt to chat composer.",
      promptImplSelected: (count, sample) =>
        `Read \`selectedPending\` (${count} row(s)${sample}) via \`omg panels\` and query details with \`omg game-config-sheets rows-query\`. Implement only those rows using \`./game-configs/runtime/\`, then mark them Implemented via \`omg game-config-sheets rows-upsert\` (\`markImplementedIds\`). Ignore unselected and 规划中 rows.`,
      promptImplCheck:
        "Run `omg game-config-sheets sync` and `omg game-config-sheets rows-query` for 新增/有更新 rows. Implement any pending rows using `./game-configs/runtime/`, then mark them Implemented with `rows-upsert` (`markImplementedIds`). Ignore 规划中 rows.",
      promptReset: (extra) =>
        `All old config tables were cleared. Scan this project's gameplay and code, rebuild tables by module via \`omg game-config-sheets plan-tables\` (with Chinese title, id/status, and Feishu sync), mark 已实现/新增/规划中 accurately, and wire code to \`./game-configs/runtime/\`.${extra ? `\nNotes: ${extra}` : ""}`,
      promptInit: (extra) =>
        `Analyze this project's gameplay and code. Check existing tables with \`omg game-config-sheets registry-list\`, then run \`omg game-config-sheets plan-tables\` to initialize tables by module (marking 已实现/新增/规划中), sync to Feishu, and wire code to \`./game-configs/runtime/\`.${extra ? `\nNotes: ${extra}` : ""}`,
      promptPlan: (focus, idea) =>
        `Use \`omg game-config-sheets plan-tables\` / \`schema-update\` / \`rows-upsert\`${focus ? ` for ${focus}` : ""} to create or update config tables (with Chinese title, status column, never implementing 规划中 rows) and sync to Feishu${idea ? `:\n${idea}` : "."}`,
    };

const EMPTY_REGISTRY = {
  spreadsheetId: "",
  spreadsheetTitle: "",
  spreadsheetUrl: "",
  lastSyncedAt: "",
  tables: [],
};

const state = {
  registry: { ...EMPTY_REGISTRY },
  auth: null,
  selectedTableId: "",
  tableQuery: "",
  pendingRows: [],
  deselectedPendingKeys: new Set(),
  loadError: "",
};

const statusLabel = (status) => TEXT.statusLabels[status] || status;

function initStaticText() {
  $("btn-sync").textContent = TEXT.syncBtn;
  $("help-popover").setAttribute("label", TEXT.helpLabel);
  $("help-title").textContent = TEXT.helpTitle;
  $("help-list").replaceChildren(
    ...TEXT.helpSteps.map((step) => {
      const li = document.createElement("li");
      li.textContent = step;
      return li;
    }),
  );
  $("registry-section").setAttribute("heading", TEXT.registryHeading);
  $("empty-tables").setAttribute("heading", TEXT.registryEmptyHeading);
  $("empty-tables").setAttribute("description", TEXT.registryEmptyDesc);
  $("input-table-search").setAttribute("placeholder", TEXT.searchPlaceholder);
  $("input-table-search").setAttribute("aria-label", TEXT.searchAria);
  $("empty-search-tables").setAttribute("heading", TEXT.emptySearchHeading);
  $("empty-search-tables").setAttribute("description", TEXT.emptySearchDesc);
  $("pending-section").setAttribute("heading", TEXT.pendingHeading);
  $("pending-table").setAttribute("label", TEXT.pendingHeading);
  $("pending-table").setAttribute("empty-label", TEXT.pendingEmpty);
  $("btn-pending-select-all").textContent = TEXT.selectAll;
  $("btn-pending-invert").textContent = TEXT.invert;
  $("plan-section").setAttribute("heading", TEXT.planHeading);
  $("input-plan-prompt").setAttribute("placeholder", TEXT.planPlaceholder);
  $("input-plan-prompt").setAttribute("aria-label", TEXT.planAria);
  $("btn-fill-plan").textContent = TEXT.fillPlanBtn;
  $("workbook-section").setAttribute("heading", TEXT.workbookHeading);
  $("sheet-provider-badge").textContent = TEXT.sheetBadge;
  $("btn-open-master").textContent = TEXT.openMaster;
  $("btn-unbind-sheet").textContent = TEXT.unbind;
  $("btn-reset-regenerate").textContent = TEXT.resetRegenerate;
  $("btn-init-plan").textContent = TEXT.initPlan;
  $("btn-create-sheet").textContent = TEXT.createSheet;
  $("input-bind-url").setAttribute("placeholder", TEXT.bindPlaceholder);
  $("input-bind-url").setAttribute("aria-label", TEXT.bindAria);
  $("btn-bind-sheet").textContent = TEXT.bindBtn;
  $("settings-hint").textContent = TEXT.settingsHint;
  $("confirm-reset-dialog").setAttribute("heading", TEXT.confirmResetHeading);
  $("confirm-reset-message").textContent = TEXT.confirmResetMsg;
  $("btn-cancel-reset").textContent = TEXT.cancel;
  $("btn-confirm-reset").textContent = TEXT.confirmResetBtn;
}

let bannerTimer = null;
function showBanner(message, tone = "info", autoClearMs = 0) {
  clearTimeout(bannerTimer);
  const banner = $("notice-banner");
  if (!message) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  banner.setAttribute("tone", tone);
  banner.textContent = message;
  banner.hidden = false;
  if (autoClearMs > 0) {
    bannerTimer = setTimeout(() => {
      banner.hidden = true;
      banner.textContent = "";
    }, autoClearMs);
  }
}

async function readProjectJson(filePath, fallback = null) {
  try {
    const { bytes } = await omg.file(filePath);
    return JSON.parse(textDecoder.decode(bytes));
  } catch (err) {
    if (/no file/i.test(String(err?.message || err))) return fallback;
    throw err;
  }
}

async function openInWorkspaceBrowser(url) {
  if (!url) {
    showBanner(TEXT.noSheetUrl, "warning", 5000);
    return;
  }
  try {
    await omg.call("browser_open", { url });
  } catch (err) {
    showBanner(TEXT.browserErr(err?.message || String(err)), "bad");
  }
}

async function fetchProjectState({ includeAuth = false } = {}) {
  try {
    const needAuth = includeAuth || !state.auth;
    const [regDoc, authData] = await Promise.all([
      readProjectJson("game-configs/registry.json", null),
      needAuth
        ? Promise.all([omg.store.get(), omg.call("game_config_sheets_status")]).then(
            ([store, statusRes]) => {
              const appId = typeof store.feishuAppId === "string" ? store.feishuAppId.trim() : "";
              const hasSecret = Boolean(statusRes?.data?.auth?.hasSecret);
              const configured = Boolean(appId && hasSecret);
              return {
                authenticated: configured,
                feishuPartial: Boolean(appId || hasSecret) && !configured,
              };
            },
          )
        : Promise.resolve(state.auth),
    ]);

    state.loadError = "";
    state.auth = authData;

    const reg = regDoc && typeof regDoc === "object" ? regDoc : EMPTY_REGISTRY;
    const tables = Array.isArray(reg.tables) ? reg.tables : [];
    state.registry = {
      spreadsheetId: reg.spreadsheetId || "",
      spreadsheetTitle: reg.spreadsheetTitle || "",
      spreadsheetUrl: reg.spreadsheetUrl || "",
      lastSyncedAt: reg.lastSyncedAt || "",
      tables,
    };

    const pendingTables = tables.filter((t) => !t.rowCounts || (t.rowCounts.pending ?? 0) > 0);
    const tableDocs = await Promise.all(
      pendingTables.map((t) => readProjectJson(`game-configs/tables/${t.tableId}.json`, null)),
    );

    const pending = [];
    for (const table of tableDocs) {
      if (!table || !Array.isArray(table.rows)) continue;
      const businessCols = (table.columns || []).filter((c) => c.key !== "id" && c.key !== "status");
      for (const row of table.rows) {
        if (row.status !== "新增" && row.status !== "有更新") continue;
        const preview = businessCols
          .slice(0, 3)
          .map((c) => `${c.title}:${row[c.key] ?? ""}`)
          .join(" | ");
        pending.push({
          key: `${table.tableId}:${row.id}`,
          tableId: table.tableId,
          tableTitle: table.title || table.tableId,
          id: String(row.id),
          status: row.status,
          summary: preview || "—",
        });
      }
    }
    state.pendingRows = pending;

    const activePendingKeys = new Set(pending.map((r) => r.key));
    for (const key of state.deselectedPendingKeys) {
      if (!activePendingKeys.has(key)) state.deselectedPendingKeys.delete(key);
    }
    if (state.selectedTableId && !tables.some((t) => t.tableId === state.selectedTableId)) {
      state.selectedTableId = "";
    }
  } catch (err) {
    state.loadError = err?.message || String(err);
    state.auth = { authenticated: false, error: state.loadError };
  }
}

function getFilteredPendingRows() {
  return state.selectedTableId
    ? state.pendingRows.filter((r) => r.tableId === state.selectedTableId)
    : state.pendingRows;
}

function getSelectedPendingRows() {
  return getFilteredPendingRows().filter((r) => !state.deselectedPendingKeys.has(r.key));
}

function publishPanelState() {
  const tables = state.registry.tables;
  const selectedPending = getSelectedPendingRows().map((r) => r.key);
  if (!tables.length) {
    omg.state(
      state.registry.spreadsheetId
        ? `Bound Feishu workbook "${state.registry.spreadsheetTitle || state.registry.spreadsheetId}" (0 tables)`
        : "No gameplay config tables yet",
      {
        spreadsheetId: state.registry.spreadsheetId || null,
        tableCount: 0,
        pendingCount: 0,
        selectedPending,
      },
    );
    return;
  }

  const selected = tables.find((t) => t.tableId === state.selectedTableId);
  const summary = selected
    ? `Selected config table ${selected.title} (${selected.tableId}, ${selected.rowCounts?.pending ?? 0} pending, ${selectedPending.length} checked)`
    : `${tables.length} config table(s), ${state.pendingRows.length} pending row(s), ${selectedPending.length} checked`;

  omg.state(summary, {
    spreadsheetUrl: state.registry.spreadsheetUrl || null,
    totalTables: tables.length,
    totalPending: state.pendingRows.length,
    selectedTableId: selected?.tableId || null,
    selectedPending,
    ...(selected
      ? {
          selectedTable: {
            tableId: selected.tableId,
            title: selected.title,
            category: selected.category,
            runtimeFile: selected.runtimeFile,
            rowCounts: selected.rowCounts || {},
          },
        }
      : {
          tables: tables.map((t) => ({
            tableId: t.tableId,
            title: t.title,
            category: t.category,
            pending: t.rowCounts?.pending ?? 0,
          })),
        }),
  });
}

function renderAuthSection() {
  const statusEl = $("auth-status");
  const hasSheet = Boolean(state.registry.spreadsheetId);

  if (!state.auth) {
    statusEl.setAttribute("tone", "neutral");
    statusEl.textContent = TEXT.checking;
  } else if (state.loadError) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = TEXT.notReady;
  } else if (!state.auth.authenticated) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = state.auth.feishuPartial ? TEXT.credIncomplete : TEXT.credMissing;
  } else if (!hasSheet) {
    statusEl.setAttribute("tone", "neutral");
    statusEl.textContent = TEXT.sheetUnbound;
  } else if (!state.registry.lastSyncedAt) {
    statusEl.setAttribute("tone", "warning");
    statusEl.textContent = TEXT.needSync;
  } else {
    statusEl.setAttribute("tone", "good");
    statusEl.textContent = TEXT.synced;
  }

  $("bound-sheet-box").hidden = !hasSheet;
  $("unbound-sheet-box").hidden = hasSheet;

  if (hasSheet) {
    $("sheet-title").textContent =
      state.registry.spreadsheetTitle ||
      `${TEXT.sheetBadge} (${state.registry.spreadsheetId.slice(0, 12)}…)`;
    $("last-synced").textContent = state.registry.lastSyncedAt
      ? TEXT.lastSynced(state.registry.lastSyncedAt)
      : TEXT.neverSynced;
  }
}

function updatePendingActionButtons() {
  const filteredPending = getFilteredPendingRows();
  const selectedCount = getSelectedPendingRows().length;
  const hasRows = filteredPending.length > 0;

  $("btn-pending-select-all").disabled = !hasRows;
  $("btn-pending-invert").disabled = !hasRows;
  $("btn-implement-pending").textContent = TEXT.implementBtn(selectedCount, hasRows);
}

function createStatusBadge(tone, statusKey, count) {
  const badge = document.createElement("omg-badge");
  badge.setAttribute("tone", tone);
  badge.textContent = count === undefined ? statusLabel(statusKey) : `${statusLabel(statusKey)} ${count}`;
  return badge;
}

function renderRegistrySection() {
  const tables = state.registry.tables;
  const totalPending = tables.reduce((sum, t) => sum + (t.rowCounts?.pending ?? 0), 0);
  const totalPlanning = tables.reduce((sum, t) => sum + (t.rowCounts?.planning ?? 0), 0);

  const totalBadge = $("total-pending-badge");
  totalBadge.setAttribute("tone", totalPending > 0 ? "warning" : "good");
  totalBadge.textContent =
    totalPending > 0
      ? TEXT.pendingCount(totalPending)
      : totalPlanning > 0
        ? TEXT.planningOnly(totalPlanning)
        : TEXT.allDone;

  $("empty-tables").hidden = tables.length > 0;
  $("tables-browser").hidden = tables.length === 0;

  const query = state.tableQuery.trim().toLowerCase();
  const filteredTables = query
    ? tables.filter((t) =>
        [t.tableId, t.title, t.category]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(query)),
      )
    : tables;

  $("tables-match-count").textContent = TEXT.matchCount(
    filteredTables.length,
    tables.length,
    Boolean(query),
  );

  const listEl = $("tables-list");
  listEl.hidden = filteredTables.length === 0;
  $("empty-search-tables").hidden = tables.length === 0 || filteredTables.length > 0;

  listEl.replaceChildren(
    ...filteredTables.map((t) => {
      const item = document.createElement("omg-list-item");
      const counts = t.rowCounts || { added: 0, updated: 0, implemented: 0, planning: 0, total: 0 };
      const title = t.title || t.tableId;
      item.setAttribute("heading", t.tableId || title);
      item.setAttribute(
        "description",
        TEXT.tableDesc(t.category, title, counts.total ?? 0, (t.columns || []).length),
      );
      if (state.selectedTableId === t.tableId) item.classList.add("selected-item");
      item.addEventListener("click", (e) => {
        if (e.target.closest("omg-button")) return;
        state.selectedTableId = state.selectedTableId === t.tableId ? "" : t.tableId;
        renderRegistrySection();
        publishPanelState();
      });

      const trailing = document.createElement("div");
      trailing.slot = "actions";
      trailing.className = "table-row-actions";

      if (counts.added > 0) trailing.append(createStatusBadge("info", "新增", counts.added));
      if (counts.updated > 0) trailing.append(createStatusBadge("warning", "有更新", counts.updated));
      if (counts.planning > 0) trailing.append(createStatusBadge("neutral", "规划中", counts.planning));
      if (!counts.added && !counts.updated && ((counts.implemented ?? 0) > 0 || !counts.planning)) {
        trailing.append(createStatusBadge("good", "已实现", counts.implemented ?? 0));
      }

      const syncBtn = document.createElement("omg-button");
      syncBtn.setAttribute("variant", "secondary");
      syncBtn.setAttribute("size", "sm");
      syncBtn.textContent = TEXT.syncOne;
      syncBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        if (syncBtn.busy) return;
        try {
          await runEntryWithBusy(syncBtn, "game_config_sheets_sync", { tableId: t.tableId });
          showBanner(TEXT.syncOneDone(title), "good", 4000);
        } catch {
          // banner already shown
        }
      });
      trailing.append(syncBtn);

      const openBtn = document.createElement("omg-button");
      openBtn.setAttribute("variant", "secondary");
      openBtn.setAttribute("size", "sm");
      openBtn.textContent = TEXT.openOne;
      openBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        void openInWorkspaceBrowser(t.sheetUrl || state.registry.spreadsheetUrl);
      });
      trailing.append(openBtn);

      item.append(trailing);
      return item;
    }),
  );

  $("pending-section").hidden = tables.length === 0;
  $("pending-divider").hidden = tables.length === 0;

  const tableEl = $("pending-table");
  tableEl.columns = [
    { key: "select", heading: "", width: "36px" },
    { key: "tableTitle", heading: TEXT.colTable },
    { key: "id", heading: TEXT.colId },
    { key: "status", heading: TEXT.colStatus },
    { key: "summary", heading: TEXT.colSummary },
  ];
  tableEl.rows = getFilteredPendingRows().map((r) => {
    const check = document.createElement("omg-checkbox");
    check.className = "pending-row-check";
    check.dataset.rowKey = r.key;
    check.checked = !state.deselectedPendingKeys.has(r.key);
    check.setAttribute("aria-label", `${r.tableTitle} ${r.id}`);
    check.addEventListener("change", () => {
      if (check.checked) state.deselectedPendingKeys.delete(r.key);
      else state.deselectedPendingKeys.add(r.key);
      updatePendingActionButtons();
      publishPanelState();
    });

    return {
      key: r.key,
      cells: {
        select: check,
        tableTitle: r.tableTitle,
        id: r.id,
        status: createStatusBadge(r.status === "新增" ? "info" : "warning", r.status),
        summary: r.summary,
      },
    };
  });

  updatePendingActionButtons();
}

let inFlightReload = null;
let queuedReload = null;

function reloadAll(options = {}) {
  if (inFlightReload) {
    queuedReload = { includeAuth: Boolean(queuedReload?.includeAuth || options.includeAuth) };
    return inFlightReload;
  }
  inFlightReload = (async () => {
    await fetchProjectState(options);
    renderAuthSection();
    renderRegistrySection();
    publishPanelState();
  })().finally(() => {
    inFlightReload = null;
    if (queuedReload) {
      const next = queuedReload;
      queuedReload = null;
      void reloadAll(next);
    }
  });
  return inFlightReload;
}

async function runEntryWithBusy(buttonEl, entryName, input = {}) {
  if (buttonEl) buttonEl.busy = true;
  showBanner("");
  try {
    const res = await omg.call(entryName, input, ({ message }) => {
      if (message) showBanner(message, "info");
    });
    const warnings = res?.data?.warnings;
    if (Array.isArray(warnings) && warnings.length > 0) {
      showBanner(warnings.join("\n"), "warning");
    }
    return res;
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
    throw err;
  } finally {
    if (buttonEl) buttonEl.busy = false;
  }
}

// Event bindings
$("btn-sync").addEventListener("click", async () => {
  try {
    const res = await runEntryWithBusy($("btn-sync"), "game_config_sheets_sync", {
      direction: "both",
    });
    const stats = res?.data?.stats;
    showBanner(
      stats && typeof stats.skippedTables === "number"
        ? TEXT.syncDoneStats(stats.pushedTables, stats.skippedTables)
        : TEXT.syncDone,
      "good",
      4000,
    );
  } catch {
    // banner already shown
  }
});

$("btn-open-master").addEventListener("click", () => {
  void openInWorkspaceBrowser(state.registry.spreadsheetUrl);
});

$("btn-unbind-sheet").addEventListener("click", async () => {
  try {
    await runEntryWithBusy($("btn-unbind-sheet"), "game_config_sheets_bind", { mode: "unbind" });
    showBanner(TEXT.unboundDone, "good", 4000);
  } catch {
    // banner already shown
  }
});

$("btn-create-sheet").addEventListener("click", async () => {
  try {
    const res = await runEntryWithBusy($("btn-create-sheet"), "game_config_sheets_bind", {
      mode: "create",
    });
    if (!res?.data?.warnings?.length) showBanner(TEXT.createdDone, "good", 4000);
    if (res?.data?.spreadsheetUrl) await openInWorkspaceBrowser(res.data.spreadsheetUrl);
  } catch {
    // banner already shown
  }
});

async function handleBindSheet() {
  const url = $("input-bind-url").value.trim();
  if (!url) {
    showBanner(TEXT.needBindUrl, "warning", 4000);
    return;
  }
  try {
    const res = await runEntryWithBusy($("btn-bind-sheet"), "game_config_sheets_bind", {
      mode: "bind",
      spreadsheetUrlOrId: url,
    });
    $("input-bind-url").value = "";
    showBanner(TEXT.boundDone, "good", 4000);
    if (res?.data?.spreadsheetUrl) await openInWorkspaceBrowser(res.data.spreadsheetUrl);
  } catch {
    // banner already shown
  }
}

$("btn-bind-sheet").addEventListener("click", () => void handleBindSheet());
$("input-bind-url").addEventListener("keydown", (e) => {
  if (e.key === "Enter") void handleBindSheet();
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
  for (const r of getFilteredPendingRows()) state.deselectedPendingKeys.delete(r.key);
  for (const check of $("pending-table").querySelectorAll(".pending-row-check")) check.checked = true;
  updatePendingActionButtons();
  publishPanelState();
});

$("btn-pending-invert").addEventListener("click", () => {
  for (const r of getFilteredPendingRows()) {
    if (state.deselectedPendingKeys.has(r.key)) state.deselectedPendingKeys.delete(r.key);
    else state.deselectedPendingKeys.add(r.key);
  }
  for (const check of $("pending-table").querySelectorAll(".pending-row-check")) {
    check.checked = !state.deselectedPendingKeys.has(check.dataset.rowKey || "");
  }
  updatePendingActionButtons();
  publishPanelState();
});

$("btn-implement-pending").addEventListener("click", async () => {
  showBanner("");
  try {
    const filteredPending = getFilteredPendingRows();
    const chosenRows = getSelectedPendingRows();
    if (filteredPending.length > 0 && chosenRows.length === 0) {
      showBanner(TEXT.needSelectRow, "warning", 4000);
      return;
    }

    let prompt;
    if (chosenRows.length > 0) {
      const preview = chosenRows
        .slice(0, 4)
        .map((r) => r.key)
        .join(", ");
      const more = chosenRows.length > 4 ? ` +${chosenRows.length - 4}` : "";
      const sample = preview ? `: ${preview}${more}` : "";
      prompt = TEXT.promptImplSelected(chosenRows.length, sample);
    } else {
      prompt = TEXT.promptImplCheck;
    }

    publishPanelState();
    await omg.attach({ name: "config-implement-prompt.txt", text: prompt });
    showBanner(TEXT.attachedImpl, "good", 4000);
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  }
});

// Reset & regenerate via <omg-dialog>
const resetDialog = $("confirm-reset-dialog");
$("btn-reset-regenerate").addEventListener("click", () => {
  resetDialog.open = true;
});
$("btn-cancel-reset").addEventListener("click", () => {
  resetDialog.open = false;
});
$("btn-confirm-reset").addEventListener("click", async () => {
  resetDialog.open = false;
  const extra = $("input-plan-prompt").value.trim().slice(0, 1500);
  try {
    await runEntryWithBusy($("btn-reset-regenerate"), "game_config_sheets_reset");
    await omg.attach({ name: "config-reset-plan-prompt.txt", text: TEXT.promptReset(extra) });
    if (extra) $("input-plan-prompt").value = "";
    showBanner(TEXT.attachedReset, "good", 5000);
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  }
});

$("btn-init-plan").addEventListener("click", async () => {
  const extra = $("input-plan-prompt").value.trim().slice(0, 1500);
  try {
    await omg.attach({ name: "config-init-prompt.txt", text: TEXT.promptInit(extra) });
    if (extra) $("input-plan-prompt").value = "";
    showBanner(TEXT.attachedInit, "good", 4000);
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  }
});

$("btn-fill-plan").addEventListener("click", async () => {
  const idea = $("input-plan-prompt").value.trim().slice(0, 1500);
  const selected = state.registry.tables.find((t) => t.tableId === state.selectedTableId);
  const focus = selected ? `${selected.title} (${selected.tableId})` : "";
  try {
    await omg.attach({ name: "config-plan-prompt.txt", text: TEXT.promptPlan(focus, idea) });
    $("input-plan-prompt").value = "";
    showBanner(TEXT.attachedPlan, "good", 4000);
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  }
});

// Live refresh on relevant job completions and agent chat turns (file reads only)
omg.subscribe(["job.finished", "chat.finished"], ({ type, data }) => {
  if (type === "job.finished") {
    const entry = String(data?.entry || "");
    const files = Array.isArray(data?.files) ? data.files : [];
    if (!entry.startsWith("game_config_sheets_") && !files.some((f) => f.startsWith("game-configs/"))) {
      return;
    }
  }
  void reloadAll();
});

window.addEventListener("focus", () => {
  void reloadAll({ includeAuth: true });
});

initStaticText();
await reloadAll({ includeAuth: true });
