import fs from "node:fs/promises";
import path from "node:path";

export const VALID_STATUSES = ["新增", "有更新", "已实现", "规划中"];
export const TABLE_ID_RE = /^[a-z][a-z0-9_]{1,48}$/;

export const LOCKED_COLUMNS = [
  {
    key: "id",
    title: "ID",
    type: "string",
    locked: true,
    description: "配置行唯一主键标识",
  },
  {
    key: "status",
    title: "状态",
    type: "enum",
    options: VALID_STATUSES,
    locked: true,
    description: "实现状态：新增 / 有更新 / 已实现 / 规划中（仅做规划，不触发代码实现）",
  },
];

function configRoot(projectFolder) {
  if (!projectFolder) {
    throw new Error("当前没有打开的项目目录，无法读写游戏配置表。");
  }
  return path.join(projectFolder, "game-configs");
}

function registryPath(projectFolder) {
  return path.join(configRoot(projectFolder), "registry.json");
}

export function assertValidTableId(tableId) {
  if (typeof tableId !== "string" || !TABLE_ID_RE.test(tableId)) {
    throw new Error(`Invalid tableId "${String(tableId ?? "")}": must match ${TABLE_ID_RE}`);
  }
  return tableId;
}

function tablePath(projectFolder, tableId) {
  return path.join(configRoot(projectFolder), "tables", `${assertValidTableId(tableId)}.json`);
}

function runtimePath(projectFolder, tableId) {
  return path.join(configRoot(projectFolder), "runtime", `${assertValidTableId(tableId)}.json`);
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function writeJsonPretty(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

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

export function resolveChineseTableTitle(tableId, rawTitle = "") {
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

export function sanitizeKey(raw, fallbackIndex = 1) {
  const trimmed = String(raw ?? "").trim();
  const ascii = trimmed
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  if (ascii && /^[a-z]/.test(ascii)) return ascii;
  if (ascii) return `col_${ascii}`;
  // Deterministic key for pure Chinese column headers added directly in Feishu Sheets
  let hash = 0;
  for (const ch of trimmed) {
    hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  }
  return hash ? `field_${hash.toString(36)}` : `field_${fallbackIndex}`;
}

export function normalizeColumns(customColumns = []) {
  const seen = new Set(["id", "status"]);
  const normalized = LOCKED_COLUMNS.map((c) => ({ ...c }));
  for (let i = 0; i < customColumns.length; i++) {
    const col = customColumns[i];
    if (!col || typeof col !== "object") continue;
    const rawKey = String(col.key ?? "").trim();
    if (!rawKey || rawKey === "id" || rawKey === "status") continue;
    const key = seen.has(rawKey) ? `${rawKey}_${i + 1}` : rawKey;
    seen.add(key);
    const entry = {
      key,
      title: String(col.title ?? key).trim() || key,
      type: col.type || "string",
    };
    if (col.description) entry.description = String(col.description);
    if (Array.isArray(col.options) && col.options.length > 0) {
      entry.options = col.options.map(String);
    }
    if (col.refTable) entry.refTable = String(col.refTable);
    if (col.defaultValue !== undefined) entry.defaultValue = col.defaultValue;
    normalized.push(entry);
  }
  return normalized;
}

export function computeBusinessSnapshot(row, columns) {
  const payload = {};
  const businessCols = columns
    .filter((c) => c.key !== "id" && c.key !== "status")
    .sort((a, b) => a.key.localeCompare(b.key));

  for (const col of businessCols) {
    const raw = row[col.key];
    if (raw === undefined || raw === null) continue;
    const str = typeof raw === "object" ? JSON.stringify(raw) : String(raw).trim();
    if (str === "") continue;
    if (col.type === "number") {
      const num = Number(str);
      payload[col.key] = Number.isFinite(num) ? String(num) : str;
    } else if (col.type === "boolean") {
      const lower = str.toLowerCase();
      payload[col.key] =
        lower === "true" || lower === "1" || lower === "yes" || lower === "是" ? "true" : "false";
    } else {
      payload[col.key] = str;
    }
  }
  return JSON.stringify(payload);
}

export function computeRowCounts(rows = []) {
  let added = 0;
  let updated = 0;
  let implemented = 0;
  let planning = 0;
  for (const row of rows) {
    if (row.status === "已实现") implemented++;
    else if (row.status === "有更新") updated++;
    else if (row.status === "规划中") planning++;
    else added++;
  }
  return {
    total: rows.length,
    added,
    updated,
    implemented,
    planning,
    pending: added + updated,
  };
}

export function formatColumnHeader(col) {
  if (col.key === "id") return "ID (id)";
  if (col.key === "status") return "状态 (status)";
  if (col.title && col.title !== col.key) return `${col.title} (${col.key})`;
  return col.key;
}

export function serializeCell(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function buildTableGrid(tableDoc) {
  const headers = tableDoc.columns.map(formatColumnHeader);
  const rowsMatrix = tableDoc.rows.map((row) =>
    tableDoc.columns.map((col) => serializeCell(row[col.key])),
  );
  return [headers, ...rowsMatrix];
}

export function parseRegistryOverviewGrid(gridValues) {
  const byTableId = new Map();
  const bySheetGid = new Map();
  if (!Array.isArray(gridValues) || gridValues.length < 2) {
    return { byTableId, bySheetGid };
  }

  const headerRow = gridValues[0].map((h) => String(h ?? "").trim());
  const findCol = (patterns, fallbackIdx) => {
    const idx = headerRow.findIndex((h) => patterns.some((re) => re.test(h)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idIdx = findCol([/tableId/i, /表\s*ID/i], 0);
  const titleIdx = findCol([/表名称/, /中文表名/, /name/i], 1);
  const catIdx = findCol([/模块分类/, /分类/, /category/i], 2);
  const urlIdx = findCol([/直达链接/, /链接/, /url/i], 9);

  for (let r = 1; r < gridValues.length; r++) {
    const cells = gridValues[r] || [];
    const tableId = String(cells[idIdx] ?? "").trim();
    const title = String(cells[titleIdx] ?? "").trim();
    const category = String(cells[catIdx] ?? "").trim();
    const link = String(cells[urlIdx] ?? "").trim();
    const sheetMatch = link.match(/[?&]sheet=([a-zA-Z0-9_-]+)/);
    const sheetGid = sheetMatch ? sheetMatch[1] : "";

    if (!tableId && !title && !sheetGid) continue;
    const entry = { tableId, title, category, sheetGid };
    if (tableId) byTableId.set(tableId, entry);
    if (sheetGid) bySheetGid.set(sheetGid, entry);
  }
  return { byTableId, bySheetGid };
}

export function buildRegistryOverviewGrid(registry) {
  const regHeaders = [
    "表ID (tableId)",
    "表名称",
    "所属模块分类",
    "待实现: 新增",
    "待实现: 有更新",
    "已实现",
    "规划中",
    "总行数",
    "字段概览",
    "子表直达链接",
    "运行时数据路径",
    "最近更新时间",
  ];
  const regRows = (registry.tables || []).map((t) => [
    t.tableId,
    t.title,
    t.category,
    String(t.rowCounts?.added ?? 0),
    String(t.rowCounts?.updated ?? 0),
    String(t.rowCounts?.implemented ?? 0),
    String(t.rowCounts?.planning ?? 0),
    String(t.rowCounts?.total ?? 0),
    (t.columns || []).map((c) => `${c.title}(${c.key})`).join(", "),
    buildSheetUrl(registry.spreadsheetId, t.sheetGid, {
      baseUrl: registry.spreadsheetBaseUrl,
    }),
    t.runtimeFile || `./game-configs/runtime/${t.tableId}.json`,
    t.updatedAt || "",
  ]);
  return [regHeaders, ...regRows];
}

export function buildSheetUrl(spreadsheetId, sheetGid, options = {}) {
  if (!spreadsheetId) return "";
  const rawBase = String(options.baseUrl || "").trim();
  const base = rawBase ? rawBase.split("?")[0] : `https://feishu.cn/sheets/${spreadsheetId}`;
  if (sheetGid !== undefined && sheetGid !== null && String(sheetGid) !== "") {
    return `${base}?sheet=${encodeURIComponent(String(sheetGid))}`;
  }
  return base;
}

export async function loadRegistry(projectFolder) {
  const fallback = {
    version: 1,
    spreadsheetId: "",
    spreadsheetTitle: "",
    spreadsheetBaseUrl: "",
    spreadsheetUrl: "",
    registrySheetGid: null,
    lastSyncedAt: "",
    tables: [],
  };
  const reg = await readJsonSafe(registryPath(projectFolder), fallback);
  if (!Array.isArray(reg.tables)) reg.tables = [];
  return reg;
}

export async function saveRegistry(projectFolder, registry) {
  registry.spreadsheetUrl = buildSheetUrl(registry.spreadsheetId, registry.registrySheetGid, {
    baseUrl: registry.spreadsheetBaseUrl,
  });
  await writeJsonPretty(registryPath(projectFolder), registry);
  return registry;
}

export async function resetLocalTables(projectFolder) {
  const registry = await loadRegistry(projectFolder);
  const removedCount = registry.tables.length;

  for (const subDir of ["tables", "runtime"]) {
    const dir = path.join(configRoot(projectFolder), subDir);
    try {
      const entries = await fs.readdir(dir);
      for (const name of entries) {
        if (name.endsWith(".json")) {
          await fs.unlink(path.join(dir, name)).catch((err) => {
            if (err?.code !== "ENOENT") throw err;
          });
        }
      }
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
  }

  registry.tables = [];
  registry.lastSyncedAt = "";
  await saveRegistry(projectFolder, registry);
  return { registry, removedCount };
}

export async function loadTable(projectFolder, tableId) {
  return readJsonSafe(tablePath(projectFolder, tableId), null);
}

export async function saveTableAndRegistry(projectFolder, tableDoc, registryOverride = null) {
  assertValidTableId(tableDoc.tableId);
  tableDoc.title = resolveChineseTableTitle(tableDoc.tableId, tableDoc.title) || tableDoc.tableId;
  tableDoc.sheetName = tableDoc.sheetName || `${tableDoc.title} (${tableDoc.tableId})`;
  tableDoc.columns = normalizeColumns(tableDoc.columns);
  tableDoc.implementedSnapshots = tableDoc.implementedSnapshots || {};
  tableDoc.rows = Array.isArray(tableDoc.rows) ? tableDoc.rows : [];
  tableDoc.updatedAt = new Date().toISOString();

  // Keep runtime JSON clean for game engine consumption
  const runtimeRows = tableDoc.rows.map((row) => {
    const out = { id: String(row.id) };
    for (const col of tableDoc.columns) {
      if (col.key === "id" || col.key === "status") continue;
      out[col.key] = coerceCellValue(row[col.key], col);
    }
    out._status = row.status;
    return out;
  });

  await writeJsonPretty(tablePath(projectFolder, tableDoc.tableId), tableDoc);
  await writeJsonPretty(runtimePath(projectFolder, tableDoc.tableId), runtimeRows);

  const registry = registryOverride ?? (await loadRegistry(projectFolder));
  const counts = computeRowCounts(tableDoc.rows);
  const summary = {
    tableId: tableDoc.tableId,
    title: tableDoc.title,
    category: tableDoc.category || "通用模块",
    description: tableDoc.description || "",
    sheetName: tableDoc.sheetName,
    sheetGid: tableDoc.sheetGid ?? null,
    sheetUrl: buildSheetUrl(registry.spreadsheetId, tableDoc.sheetGid, {
      baseUrl: registry.spreadsheetBaseUrl,
    }),
    runtimeFile: `./game-configs/runtime/${tableDoc.tableId}.json`,
    columns: tableDoc.columns,
    rowCounts: counts,
    updatedAt: tableDoc.updatedAt,
  };

  const idx = registry.tables.findIndex((t) => t.tableId === tableDoc.tableId);
  if (idx >= 0) registry.tables[idx] = summary;
  else registry.tables.push(summary);

  await saveRegistry(projectFolder, registry);
  return { tableDoc, summary, registry };
}

function coerceCellValue(val, col) {
  if (val === undefined || val === null || val === "") {
    if (col.defaultValue !== undefined) return col.defaultValue;
    return col.type === "number" ? 0 : col.type === "boolean" ? false : "";
  }
  if (col.type === "number") {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  }
  if (col.type === "boolean") {
    if (typeof val === "boolean") return val;
    const s = String(val).trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes" || s === "是";
  }
  if (col.type === "json") {
    if (typeof val === "object") return val;
    try {
      return JSON.parse(String(val));
    } catch {
      return String(val);
    }
  }
  return val;
}

export async function planOrUpdateTables(projectFolder, tablesInput) {
  const registry = await loadRegistry(projectFolder);
  const results = [];

  for (const item of tablesInput) {
    const existing = await loadTable(projectFolder, item.tableId);
    const mergedColumns = existing
      ? mergeColumnLists(existing.columns, item.columns || [])
      : normalizeColumns(item.columns || []);

    const tableDoc = existing || {
      tableId: item.tableId,
      title: item.title || item.tableId,
      category: item.category,
      description: item.description || "",
      sheetName: "",
      sheetGid: null,
      columns: mergedColumns,
      rows: [],
      implementedSnapshots: {},
    };

    if (item.title) tableDoc.title = item.title;
    tableDoc.category = item.category || tableDoc.category;
    if (item.description !== undefined) tableDoc.description = item.description;
    tableDoc.columns = mergedColumns;

    if (Array.isArray(item.rows) && item.rows.length > 0) {
      applyRowsUpsertInMemory(tableDoc, { rows: item.rows });
    }

    const { summary } = await saveTableAndRegistry(projectFolder, tableDoc, registry);
    results.push(summary);
  }

  return { registry, tables: results };
}

function mergeColumnLists(existingCols = [], incomingCols = []) {
  const map = new Map();
  for (const col of existingCols) {
    if (col.key !== "id" && col.key !== "status") {
      map.set(col.key, { ...col });
    }
  }
  for (const col of incomingCols) {
    if (!col || !col.key || col.key === "id" || col.key === "status") continue;
    const prev = map.get(col.key) || {};
    map.set(col.key, { ...prev, ...col });
  }
  return normalizeColumns([...map.values()]);
}

export function applyRowsUpsertInMemory(
  tableDoc,
  { rows = [], markImplementedIds = [], deleteIds = [] },
) {
  tableDoc.columns = normalizeColumns(tableDoc.columns);
  tableDoc.implementedSnapshots = tableDoc.implementedSnapshots || {};

  // Auto-register any unknown business keys passed in rows so custom fields aren't lost
  const knownKeys = new Set(tableDoc.columns.map((c) => c.key));
  for (const r of rows) {
    for (const k of Object.keys(r || {})) {
      if (k !== "id" && k !== "status" && !knownKeys.has(k)) {
        knownKeys.add(k);
        tableDoc.columns.push({ key: k, title: k, type: "string" });
      }
    }
  }

  const deleteSet = new Set((deleteIds || []).map(String));
  if (deleteSet.size > 0) {
    tableDoc.rows = tableDoc.rows.filter((r) => !deleteSet.has(String(r.id)));
    for (const id of deleteSet) {
      delete tableDoc.implementedSnapshots[id];
    }
  }

  const rowMap = new Map(tableDoc.rows.map((r) => [String(r.id), r]));

  for (const incoming of rows) {
    if (!incoming || incoming.id === undefined || incoming.id === null || String(incoming.id).trim() === "") {
      continue;
    }
    const id = String(incoming.id).trim();
    const prev = rowMap.get(id);

    if (!prev) {
      const nextRow = { id, status: VALID_STATUSES.includes(incoming.status) ? incoming.status : "新增" };
      for (const col of tableDoc.columns) {
        if (col.key === "id" || col.key === "status") continue;
        nextRow[col.key] = incoming[col.key] ?? col.defaultValue ?? "";
      }
      if (nextRow.status === "已实现") {
        tableDoc.implementedSnapshots[id] = computeBusinessSnapshot(nextRow, tableDoc.columns);
      }
      rowMap.set(id, nextRow);
    } else {
      const merged = { ...prev, id };
      for (const col of tableDoc.columns) {
        if (col.key === "id" || col.key === "status") continue;
        if (incoming[col.key] !== undefined) {
          merged[col.key] = incoming[col.key];
        }
      }
      const nextSnap = computeBusinessSnapshot(merged, tableDoc.columns);
      const implSnap = tableDoc.implementedSnapshots[id];

      if (incoming.status === "已实现") {
        merged.status = "已实现";
        tableDoc.implementedSnapshots[id] = nextSnap;
      } else if (VALID_STATUSES.includes(incoming.status)) {
        merged.status = incoming.status;
      } else if (prev.status === "已实现" && implSnap !== undefined && nextSnap !== implSnap) {
        merged.status = "有更新";
      } else if (prev.status === "已实现" && implSnap === undefined) {
        const prevSnap = computeBusinessSnapshot(prev, tableDoc.columns);
        merged.status = nextSnap !== prevSnap ? "有更新" : "已实现";
      }
      rowMap.set(id, merged);
    }
  }

  for (const rawId of markImplementedIds || []) {
    const id = String(rawId).trim();
    const row = rowMap.get(id);
    if (row) {
      row.status = "已实现";
      tableDoc.implementedSnapshots[id] = computeBusinessSnapshot(row, tableDoc.columns);
    }
  }

  tableDoc.rows = [...rowMap.values()];
  return tableDoc;
}

export async function updateTableSchema(projectFolder, input) {
  const tableDoc = await loadTable(projectFolder, input.tableId);
  if (!tableDoc) {
    throw new Error(`未找到配置表: ${input.tableId}`);
  }
  if (input.title) tableDoc.title = input.title;
  if (input.category) tableDoc.category = input.category;
  if (input.description !== undefined) tableDoc.description = input.description;

  const removeSet = new Set(
    (input.removeColumnKeys || []).filter((k) => k !== "id" && k !== "status"),
  );
  const kept = tableDoc.columns.filter((c) => !removeSet.has(c.key));
  tableDoc.columns = mergeColumnLists(kept, input.addOrUpdateColumns || []);

  if (removeSet.size > 0) {
    for (const row of tableDoc.rows) {
      for (const k of removeSet) delete row[k];
    }
  }

  return saveTableAndRegistry(projectFolder, tableDoc);
}

export async function queryTableRows(projectFolder, { tableId, statuses, ids, search } = {}) {
  const registry = await loadRegistry(projectFolder);
  const targetSummaries = tableId
    ? registry.tables.filter((t) => t.tableId === tableId)
    : registry.tables;

  const statusSet = Array.isArray(statuses) && statuses.length > 0 ? new Set(statuses) : null;
  const idSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids.map(String)) : null;
  const kw = search ? String(search).trim().toLowerCase() : "";

  const matches = [];
  for (const summary of targetSummaries) {
    const doc = await loadTable(projectFolder, summary.tableId);
    if (!doc) continue;
    const filtered = doc.rows.filter((row) => {
      if (statusSet && !statusSet.has(row.status)) return false;
      if (idSet && !idSet.has(String(row.id))) return false;
      if (kw) {
        const hit = Object.values(row).some((v) =>
          String(v ?? "").toLowerCase().includes(kw),
        );
        if (!hit) return false;
      }
      return true;
    });
    matches.push({
      tableId: doc.tableId,
      title: doc.title,
      category: doc.category,
      runtimeFile: `./game-configs/runtime/${doc.tableId}.json`,
      columns: doc.columns,
      rowCounts: computeRowCounts(doc.rows),
      matchedCount: filtered.length,
      rows: filtered,
    });
  }
  return {
    spreadsheetUrl: registry.spreadsheetUrl,
    tables: matches,
  };
}

/**
 * Merges a 2D cell matrix pulled from Feishu Sheets back into a local tableDoc.
 * Preserves user-customized columns added in Feishu Sheets and flips rows edited
 * from their last implemented snapshot to "有更新" (or new rows to "新增").
 */
export function mergeSheetGridIntoTable(tableDoc, gridValues) {
  if (!Array.isArray(gridValues) || gridValues.length === 0) {
    return tableDoc;
  }
  const headerRow = gridValues[0].map((h) => String(h ?? "").trim());
  if (headerRow.length === 0) return tableDoc;

  const existingByKey = new Map(tableDoc.columns.map((c) => [c.key, c]));
  const existingByTitle = new Map(tableDoc.columns.map((c) => [c.title, c]));

  const parsedColumns = [];
  let idColIdx = -1;
  let statusColIdx = -1;

  headerRow.forEach((cellText, idx) => {
    if (!cellText) return;
    // Header format: "中文名 (key)" or "id" / "ID (id)" / "状态 (status)" or plain custom header
    const match = cellText.match(/^(.+?)\s*\(([a-zA-Z0-9_]+)\)$/);
    const rawKey = match ? match[2] : cellText;
    const rawTitle = match ? match[1].trim() : cellText;
    const lower = rawKey.toLowerCase();

    if (lower === "id" || rawTitle.toLowerCase() === "id") {
      idColIdx = idx;
      parsedColumns.push({ col: LOCKED_COLUMNS[0], idx });
      return;
    }
    if (lower === "status" || rawTitle === "状态") {
      statusColIdx = idx;
      parsedColumns.push({ col: LOCKED_COLUMNS[1], idx });
      return;
    }

    const existing = existingByKey.get(rawKey) || existingByTitle.get(rawTitle);
    if (existing && existing.key !== "id" && existing.key !== "status") {
      parsedColumns.push({
        col: { ...existing, title: rawTitle || existing.title },
        idx,
      });
    } else {
      const key = sanitizeKey(rawKey, idx + 1);
      parsedColumns.push({
        col: { key, title: rawTitle || key, type: "string" },
        idx,
      });
    }
  });

  if (idColIdx < 0) idColIdx = 0;

  tableDoc.columns = normalizeColumns(
    parsedColumns
      .map((p) => p.col)
      .filter((c) => c.key !== "id" && c.key !== "status"),
  );
  tableDoc.implementedSnapshots = tableDoc.implementedSnapshots || {};

  const prevById = new Map((tableDoc.rows || []).map((r) => [String(r.id), r]));
  const nextRows = [];

  for (let r = 1; r < gridValues.length; r++) {
    const cells = gridValues[r] || [];
    const id = String(cells[idColIdx] ?? "").trim();
    if (!id) continue;

    const rawStatusRaw = statusColIdx >= 0 ? String(cells[statusColIdx] ?? "").trim() : "";
    const rawStatus = rawStatusRaw === "已修改" ? "有更新" : rawStatusRaw;
    const prev = prevById.get(id);
    const rowObj = { id, status: "新增" };

    for (const { col, idx } of parsedColumns) {
      if (col.key === "id" || col.key === "status") continue;
      const cellVal = cells[idx];
      rowObj[col.key] = cellVal === undefined || cellVal === null ? "" : String(cellVal);
    }

    const currentSnap = computeBusinessSnapshot(rowObj, tableDoc.columns);
    const implSnap = tableDoc.implementedSnapshots[id];

    if (!prev) {
      // Brand new row added in Feishu Sheet
      if (rawStatus === "已实现" && implSnap === currentSnap) {
        rowObj.status = "已实现";
      } else if (rawStatus === "规划中") {
        rowObj.status = "规划中";
      } else {
        rowObj.status = rawStatus === "有更新" ? "有更新" : "新增";
      }
    } else if (
      rawStatus === "规划中" ||
      (prev.status === "规划中" && !VALID_STATUSES.includes(rawStatus))
    ) {
      // Planning-only rows stay in "规划中" even when business fields are edited
      rowObj.status = "规划中";
    } else if (implSnap !== undefined) {
      if (currentSnap !== implSnap) {
        // Player modified fields in Feishu Sheet relative to implemented code!
        rowObj.status = "有更新";
      } else {
        rowObj.status = VALID_STATUSES.includes(rawStatus) ? rawStatus : prev.status;
      }
    } else {
      const prevSnap = computeBusinessSnapshot(prev, tableDoc.columns);
      if (prev.status === "已实现" && currentSnap !== prevSnap) {
        rowObj.status = "有更新";
      } else if (VALID_STATUSES.includes(rawStatus)) {
        rowObj.status = rawStatus;
        if (rawStatus === "已实现") {
          tableDoc.implementedSnapshots[id] = currentSnap;
        }
      } else {
        rowObj.status = prev.status || "新增";
      }
    }

    nextRows.push(rowObj);
  }

  tableDoc.rows = nextRows;
  return tableDoc;
}
