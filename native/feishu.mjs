import { getFeishuApiBase } from "./auth.mjs";
import {
  LOCKED_COLUMNS,
  VALID_STATUSES,
  buildRegistryOverviewGrid,
  buildSheetUrl,
  buildTableGrid,
  loadRegistry,
  loadTable,
  mergeSheetGridIntoTable,
  parseRegistryOverviewGrid,
  resolveChineseTableTitle,
  sanitizeKey,
  saveRegistry,
  saveTableAndRegistry,
} from "./store.mjs";

export const REGISTRY_SHEET_TITLE = "_Registry (配置表总目录)";
const MAX_FEISHU_ROWS_PER_WRITE = 4500;
const MAX_FEISHU_COLS_PER_WRITE = 100;
const DEFAULT_SYNC_CONCURRENCY = 3;

async function mapWithConcurrency(items, concurrency, worker, signal) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency || 1, items.length));
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      if (signal?.aborted) throw new Error("操作已取消");
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

function trimGridTrailingEmpty(grid) {
  if (!Array.isArray(grid)) return [];
  const rows = grid.map((row) => {
    const cells = Array.isArray(row)
      ? row.map((c) => (c === undefined || c === null ? "" : String(c)))
      : [];
    let end = cells.length;
    while (end > 0 && cells[end - 1] === "") end--;
    return cells.slice(0, end);
  });
  let rowEnd = rows.length;
  while (rowEnd > 0 && rows[rowEnd - 1].length === 0) rowEnd--;
  return rows.slice(0, rowEnd);
}

export function gridsEqual(a, b) {
  const normA = trimGridTrailingEmpty(a);
  const normB = trimGridTrailingEmpty(b);
  if (normA.length !== normB.length) return false;
  for (let r = 0; r < normA.length; r++) {
    if (normA[r].length !== normB[r].length) return false;
    for (let c = 0; c < normA[r].length; c++) {
      if (normA[r][c] !== normB[r][c]) return false;
    }
  }
  return true;
}

function measureGridSize(grid) {
  if (!Array.isArray(grid)) return { rows: 0, cols: 0 };
  return {
    rows: grid.length,
    cols: grid.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0),
  };
}

function tableSnapshotSignature(tableDoc) {
  return JSON.stringify({
    title: tableDoc.title,
    category: tableDoc.category,
    sheetGid: tableDoc.sheetGid,
    sheetName: tableDoc.sheetName,
    columns: tableDoc.columns,
    rows: tableDoc.rows,
    implementedSnapshots: tableDoc.implementedSnapshots || {},
  });
}

export function sanitizeFeishuSheetTitle(title) {
  return (
    String(title || "Sheet")
      .replace(/[/\\?*[\]:]/g, "_")
      .trim()
      .slice(0, 100) || "Sheet"
  );
}

export function colIndexToLetter(index) {
  let n = Number(index) + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || "A";
}

function formatFeishuError(status, json, fallbackText) {
  const code = json?.code;
  const msg = json?.msg || fallbackText || "飞书 API 请求失败";
  if (code === 99991672 || code === 1310002) {
    return `飞书应用缺少 API 权限 (code ${code}): ${msg}。请在飞书开放平台「权限管理」开通 sheets:spreadsheet、sheets:spreadsheet:create、drive:drive 后重新发布应用版本。`;
  }
  if (code === 1310006 || status === 403) {
    return `无权限访问该飞书电子表格 (code ${code ?? status}): ${msg}。若为已有表格，请在该表格右上角「... → 添加文档应用」中加入你的飞书自建应用（可管理/可编辑权限）。`;
  }
  if (code === 99991663 || code === 99991664 || code === 99991661) {
    return `飞书应用凭证无效或已过期 (code ${code}): ${msg}。请检查插件设置中的 App ID 与 App Secret。`;
  }
  return `飞书 Sheets API 错误 (${status}${code ? `, code ${code}` : ""}): ${msg}`;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new Error("操作已取消"));
        },
        { once: true },
      );
    }
  });
}

function createFeishuClient({ accessToken, domain = "feishu", fetchFn = globalThis.fetch, signal }) {
  const apiBase = getFeishuApiBase(domain);
  const hostOrigin = domain === "lark" ? "https://larksuite.com" : "https://feishu.cn";

  async function req(urlPath, { method = "GET", body, retries = 2 } = {}) {
    if (signal?.aborted) throw new Error("操作已取消");
    const res = await fetchFn(`${apiBase}${urlPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    const json = await res.json().catch(() => ({}));

    if ((res.status === 429 || json?.code === 99991400) && retries > 0) {
      const resetSec = Number(res.headers?.get?.("x-ogw-ratelimit-reset") || 1);
      await sleep(Math.min(Math.max(resetSec, 1), 5) * 1000, signal);
      return req(urlPath, { method, body, retries: retries - 1 });
    }

    if (!res.ok || (json && typeof json.code === "number" && json.code !== 0)) {
      throw new Error(formatFeishuError(res.status, json, res.statusText));
    }
    return json.data ?? json;
  }

  async function getMetadata(spreadsheetToken) {
    const enc = encodeURIComponent(spreadsheetToken);
    const [infoData, sheetsData] = await Promise.all([
      req(`/sheets/v3/spreadsheets/${enc}`),
      req(`/sheets/v3/spreadsheets/${enc}/sheets/query`),
    ]);
    const sp = infoData?.spreadsheet || infoData || {};
    const baseUrl =
      (sp.url ? String(sp.url).split("?")[0] : "") || `${hostOrigin}/sheets/${spreadsheetToken}`;
    const sheets = (sheetsData?.sheets || []).map((s) => ({
      sheetId: s.sheet_id,
      title: s.title || "",
      index: s.index ?? 0,
      rowCount: s.grid_properties?.row_count ?? 200,
      columnCount: s.grid_properties?.column_count ?? 26,
    }));
    return { spreadsheetId: spreadsheetToken, title: sp.title || "", baseUrl, sheets };
  }

  async function ensureSheets(spreadsheetToken, desiredTabs, existingMeta) {
    const byTitle = new Map(existingMeta.sheets.map((s) => [s.title, s.sheetId]));
    const bySheetId = new Map(existingMeta.sheets.map((s) => [s.sheetId, s]));
    const requests = [];

    for (const item of desiredTabs) {
      const rawTitle = typeof item === "string" ? item : item.title;
      const knownGid = typeof item === "object" && item ? item.sheetGid : null;
      if (knownGid && bySheetId.has(knownGid)) continue;
      const title = sanitizeFeishuSheetTitle(rawTitle);
      if (!byTitle.has(title)) {
        requests.push({ addSheet: { properties: { title } } });
      }
    }

    if (requests.length > 0) {
      const enc = encodeURIComponent(spreadsheetToken);
      const resp = await req(`/sheets/v2/spreadsheets/${enc}/sheets_batch_update`, {
        method: "POST",
        body: { requests },
      });
      const freezeRequests = [];
      for (const reply of resp?.replies || []) {
        const props = reply?.addSheet?.properties;
        const sheetId = props?.sheetId || props?.sheet_id;
        if (props?.title && sheetId) {
          byTitle.set(props.title, sheetId);
          bySheetId.set(sheetId, { sheetId, title: props.title });
          freezeRequests.push({ updateSheet: { properties: { sheetId, frozenRowCount: 1 } } });
        }
      }
      if (freezeRequests.length > 0) {
        await req(`/sheets/v2/spreadsheets/${enc}/sheets_batch_update`, {
          method: "POST",
          body: { requests: freezeRequests },
        }).catch(() => {});
      }
    }
    return { byTitle, bySheetId };
  }

  async function readGrid(spreadsheetToken, sheetId) {
    const data = await req(
      `/sheets/v2/spreadsheets/${encodeURIComponent(spreadsheetToken)}/values/${encodeURIComponent(sheetId)}?valueRenderOption=ToString`,
    );
    const raw = data?.valueRange?.values;
    if (!Array.isArray(raw)) return [];
    return raw.map((row) =>
      Array.isArray(row)
        ? row.map((cell) => {
            if (cell === null || cell === undefined) return "";
            if (typeof cell === "object") {
              return typeof cell.text === "string" ? cell.text : JSON.stringify(cell);
            }
            return String(cell);
          })
        : [],
    );
  }

  async function replaceGrid(spreadsheetToken, sheetId, values, prevSize = {}) {
    const rawCols = Math.max(1, prevSize.cols || 0, ...values.map((r) => r.length));
    const targetCols = Math.min(rawCols, MAX_FEISHU_COLS_PER_WRITE);
    const targetRows = Math.max(values.length, prevSize.rows || 0);

    const normalized = Array.from({ length: targetRows }, (_, r) => {
      const src = values[r] || [];
      return Array.from({ length: targetCols }, (__, c) =>
        src[c] !== undefined && src[c] !== null ? src[c] : "",
      );
    });

    const endColLetter = colIndexToLetter(targetCols - 1);
    const enc = encodeURIComponent(spreadsheetToken);
    for (let start = 0; start < normalized.length; start += MAX_FEISHU_ROWS_PER_WRITE) {
      const chunk = normalized.slice(start, start + MAX_FEISHU_ROWS_PER_WRITE);
      await req(`/sheets/v2/spreadsheets/${enc}/values`, {
        method: "PUT",
        body: {
          valueRange: {
            range: `${sheetId}!A${start + 1}:${endColLetter}${start + chunk.length}`,
            values: chunk,
          },
        },
      });
    }
  }

  async function applyDropdown(spreadsheetToken, sheetId, rowCount) {
    if (!sheetId) return;
    const endRow = Math.min(Math.max(rowCount + 50, 100), 5000);
    await req(`/sheets/v2/spreadsheets/${encodeURIComponent(spreadsheetToken)}/dataValidation`, {
      method: "POST",
      body: {
        range: `${sheetId}!B2:B${endRow}`,
        dataValidationType: "list",
        dataValidation: {
          conditionValues: VALID_STATUSES,
          options: { multipleValues: false },
        },
      },
    }).catch(() => {});
  }

  async function updateRegistrySheet(
    spreadsheetId,
    registry,
    regSheetId,
    { prevGrid, prevSize, isExisting = true, force = false, progress } = {},
  ) {
    if (!regSheetId) return;
    const nextRegGrid = buildRegistryOverviewGrid(registry);
    let currentGrid = prevGrid;
    let currentSize = prevSize;
    if (!currentGrid && isExisting) {
      currentGrid = await readGrid(spreadsheetId, regSheetId).catch(() => []);
      currentSize = measureGridSize(currentGrid);
    }
    if (!force && isExisting && currentGrid && gridsEqual(currentGrid, nextRegGrid)) {
      return;
    }
    if (progress) progress("正在更新飞书电子表格配置表总目录页…");
    await replaceGrid(spreadsheetId, regSheetId, nextRegGrid, currentSize || measureGridSize(currentGrid));
  }

  return {
    req,
    hostOrigin,
    getMetadata,
    ensureSheets,
    readGrid,
    replaceGrid,
    applyDropdown,
    updateRegistrySheet,
  };
}

export async function extractFeishuSpreadsheetToken(
  input,
  { accessToken = "", domain = "feishu", fetchFn = globalThis.fetch, signal } = {},
) {
  const raw = String(input ?? "").trim();
  if (!raw) return "";

  const sheetMatch = raw.match(/\/sheets\/([a-zA-Z0-9_-]+)/);
  if (sheetMatch) return sheetMatch[1];

  const wikiMatch = raw.match(/\/wiki\/([a-zA-Z0-9_-]+)/);
  if (wikiMatch) {
    if (!accessToken) {
      throw new Error(
        "检测到飞书知识库 (/wiki/) 链接，请粘贴电子表格直链 (/sheets/...)，或先配置凭据以自动解析。",
      );
    }
    const client = createFeishuClient({ accessToken, domain, fetchFn, signal });
    try {
      const data = await client.req(
        `/wiki/v2/spaces/get_node?token=${encodeURIComponent(wikiMatch[1])}`,
      );
      const node = data?.node;
      if (node?.obj_type === "sheet" && node?.obj_token) return node.obj_token;
      throw new Error(`该知识库节点类型为 ${node?.obj_type || "未知"}，不是飞书电子表格 (sheet)。`);
    } catch (err) {
      throw new Error(
        `无法解析知识库 (/wiki/) 链接中的电子表格：${err.message}。建议直接打开表格并复制包含 /sheets/ 的链接。`,
      );
    }
  }

  if (/^[a-zA-Z0-9_-]{12,}$/.test(raw)) return raw;
  throw new Error(`无法识别飞书电子表格链接或 Token: ${raw}`);
}

function resolveMemberType(account) {
  const trimmed = String(account || "").trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) return { memberType: "email", memberId: trimmed };
  if (trimmed.startsWith("ou_")) return { memberType: "openid", memberId: trimmed };
  return { memberType: "userid", memberId: trimmed };
}

export async function createFeishuSpreadsheet(
  accessToken,
  title,
  { domain = "feishu", ownerAccount = "", fetchFn = globalThis.fetch, signal } = {},
) {
  const client = createFeishuClient({ accessToken, domain, fetchFn, signal });
  const created = await client.req("/sheets/v3/spreadsheets", {
    method: "POST",
    body: { title: title || "OhMyGame 游戏玩法配置表" },
  });

  const sp = created?.spreadsheet || created;
  const spreadsheetId = sp?.spreadsheet_token;
  if (!spreadsheetId) {
    throw new Error("飞书创建电子表格成功但未返回 spreadsheet_token。");
  }

  const enc = encodeURIComponent(spreadsheetId);
  const baseUrl =
    (sp.url ? String(sp.url).split("?")[0] : "") || `${client.hostOrigin}/sheets/${spreadsheetId}`;

  let registrySheetGid = null;
  try {
    const queryData = await client.req(`/sheets/v3/spreadsheets/${enc}/sheets/query`);
    const firstSheet = queryData?.sheets?.[0];
    if (firstSheet?.sheet_id) {
      registrySheetGid = firstSheet.sheet_id;
      await client.req(`/sheets/v2/spreadsheets/${enc}/sheets_batch_update`, {
        method: "POST",
        body: {
          requests: [
            {
              updateSheet: {
                properties: {
                  sheetId: firstSheet.sheet_id,
                  title: sanitizeFeishuSheetTitle(REGISTRY_SHEET_TITLE),
                  frozenRowCount: 1,
                },
              },
            },
          ],
        },
      });
    }
  } catch {
    // Non-fatal: sync step creates _Registry if rename fails
  }

  const warnings = [];
  try {
    await client.req(`/drive/v1/permissions/${enc}/public?type=sheet`, {
      method: "PATCH",
      body: { link_share_entity: "tenant_editable" },
    });
  } catch (err) {
    warnings.push(
      `未能自动开启团队链接可编辑权限（不影响表格链接生成，如需自动授权请在飞书开放平台开通 drive:drive 权限）：${err.message}`,
    );
  }

  const member = resolveMemberType(ownerAccount);
  if (member) {
    try {
      await client.req(`/drive/v1/permissions/${enc}/members?type=sheet&need_notification=false`, {
        method: "POST",
        body: {
          member_type: member.memberType,
          member_id: member.memberId,
          perm: "full_access",
        },
      });
    } catch (err) {
      warnings.push(`未能自动添加协作者 (${member.memberId})：${err.message}`);
    }
  }

  return {
    spreadsheetId,
    spreadsheetTitle: sp.title || title,
    spreadsheetBaseUrl: baseUrl,
    registrySheetGid,
    spreadsheetUrl: buildSheetUrl(spreadsheetId, registrySheetGid, { baseUrl }),
    warnings,
  };
}

export async function getFeishuSpreadsheetMetadata(
  accessToken,
  spreadsheetToken,
  { domain = "feishu", fetchFn = globalThis.fetch, signal } = {},
) {
  return createFeishuClient({ accessToken, domain, fetchFn, signal }).getMetadata(spreadsheetToken);
}

function parseTabTitleParts(rawTabTitle, existingTableIds) {
  const cleaned = String(rawTabTitle || "").trim();
  const parenMatch = cleaned.match(/^(.+?)\s*\(([a-zA-Z0-9_]+)\)$/);
  const baseTitle = parenMatch ? parenMatch[1].trim() : cleaned;
  const rawId = parenMatch ? parenMatch[2] : cleaned;

  let candidateId = sanitizeKey(rawId, existingTableIds.size + 1);
  if (!/^[a-z]/.test(candidateId)) candidateId = `t_${candidateId}`;
  let uniqueId = candidateId;
  let suffix = 2;
  while (existingTableIds.has(uniqueId)) {
    uniqueId = `${candidateId}_${suffix++}`;
  }
  return { tableId: uniqueId, parsedTitle: baseTitle || uniqueId };
}

export async function syncProjectWithFeishuSheets({
  projectFolder,
  accessToken,
  domain = "feishu",
  defaultSpreadsheetUrl = "",
  direction = "both",
  targetTableId = "",
  fetchFn = globalThis.fetch,
  progress,
  signal,
}) {
  const client = createFeishuClient({ accessToken, domain, fetchFn, signal });
  const registry = await loadRegistry(projectFolder);
  let spreadsheetId = registry.spreadsheetId;

  if (!spreadsheetId && defaultSpreadsheetUrl) {
    spreadsheetId = await extractFeishuSpreadsheetToken(defaultSpreadsheetUrl, {
      accessToken,
      domain,
      fetchFn,
      signal,
    });
    registry.spreadsheetId = spreadsheetId;
  }

  if (!spreadsheetId) {
    throw new Error(
      "当前项目尚未绑定飞书电子表格。请先在子面板点击「一键创建总表」，或粘贴飞书表格链接后点击「绑定」。",
    );
  }

  if (progress) progress("正在读取飞书电子表格元数据…");
  const meta = await client.getMetadata(spreadsheetId);
  registry.spreadsheetTitle = meta.title || registry.spreadsheetTitle;
  registry.spreadsheetBaseUrl = meta.baseUrl || registry.spreadsheetBaseUrl;

  const regTabTitle = sanitizeFeishuSheetTitle(REGISTRY_SHEET_TITLE);
  const existingRegSheet = meta.sheets.find(
    (s) => s.sheetId === registry.registrySheetGid || s.title === regTabTitle,
  );
  let parsedRemoteRegistry = { byTableId: new Map(), bySheetGid: new Map() };
  const existingGridSizeBySheetId = new Map();
  const existingRemoteGridBySheetId = new Map();
  const writtenTableIds = new Set();

  if ((direction === "pull" || direction === "both") && existingRegSheet) {
    const regGrid = await client.readGrid(spreadsheetId, existingRegSheet.sheetId).catch(() => []);
    existingRemoteGridBySheetId.set(existingRegSheet.sheetId, regGrid);
    existingGridSizeBySheetId.set(existingRegSheet.sheetId, measureGridSize(regGrid));
    parsedRemoteRegistry = parseRegistryOverviewGrid(regGrid);
  }

  // Discover brand-new sub-sheets created directly in Feishu when syncing all tables
  if ((direction === "pull" || direction === "both") && !targetTableId) {
    const knownSheetIds = new Set(registry.tables.map((t) => t.sheetGid).filter(Boolean));
    const knownTabTitles = new Set(
      registry.tables.map((t) =>
        sanitizeFeishuSheetTitle(t.sheetName || `${t.title} (${t.tableId})`),
      ),
    );
    const existingTableIds = new Set(registry.tables.map((t) => t.tableId));

    const unknownSheets = meta.sheets.filter(
      (remoteSheet) =>
        remoteSheet.sheetId !== existingRegSheet?.sheetId &&
        remoteSheet.title !== regTabTitle &&
        !knownSheetIds.has(remoteSheet.sheetId) &&
        !knownTabTitles.has(remoteSheet.title),
    );

    const fetchedUnknown = await mapWithConcurrency(
      unknownSheets,
      DEFAULT_SYNC_CONCURRENCY,
      async (remoteSheet) => ({
        remoteSheet,
        grid: await client.readGrid(spreadsheetId, remoteSheet.sheetId).catch(() => []),
      }),
      signal,
    );

    for (const { remoteSheet, grid } of fetchedUnknown) {
      const regEntry = parsedRemoteRegistry.bySheetGid.get(remoteSheet.sheetId);
      const hasContent = grid.some((row) => row.some((cell) => String(cell || "").trim() !== ""));
      if (/^(Sheet\d+|工作表\d+)$/i.test(remoteSheet.title) && !hasContent && !regEntry) continue;

      const parsed = parseTabTitleParts(remoteSheet.title, existingTableIds);
      const tableId =
        regEntry?.tableId && !existingTableIds.has(regEntry.tableId)
          ? regEntry.tableId
          : parsed.tableId;
      existingTableIds.add(tableId);

      const title = resolveChineseTableTitle(tableId, regEntry?.title || parsed.parsedTitle);
      const tableDoc = {
        tableId,
        title: title || tableId,
        category: regEntry?.category || "通用模块",
        description: "",
        sheetName: remoteSheet.title,
        sheetGid: remoteSheet.sheetId,
        columns: LOCKED_COLUMNS.map((c) => ({ ...c })),
        rows: [],
        implementedSnapshots: {},
      };

      if (grid.length > 0 && hasContent) {
        existingRemoteGridBySheetId.set(remoteSheet.sheetId, grid);
        existingGridSizeBySheetId.set(remoteSheet.sheetId, measureGridSize(grid));
        mergeSheetGridIntoTable(tableDoc, grid);
      }
      await saveTableAndRegistry(projectFolder, tableDoc, registry);
      writtenTableIds.add(tableDoc.tableId);
    }
  }

  const tablesToSync = targetTableId
    ? registry.tables.filter((t) => t.tableId === targetTableId)
    : [...registry.tables];
  if (targetTableId && tablesToSync.length === 0) {
    throw new Error(`未找到配置表: ${targetTableId}`);
  }

  const desiredTabs = [
    { title: REGISTRY_SHEET_TITLE, sheetGid: registry.registrySheetGid },
    ...tablesToSync.map((t) => ({
      title: sanitizeFeishuSheetTitle(t.sheetName || `${t.title} (${t.tableId})`),
      sheetGid: t.sheetGid,
    })),
  ];

  const existingIdSet = new Set(meta.sheets.map((s) => s.sheetId));
  const { byTitle: sheetIdByTitle, bySheetId } = await client.ensureSheets(
    spreadsheetId,
    desiredTabs,
    meta,
  );

  registry.registrySheetGid =
    (registry.registrySheetGid && bySheetId.has(registry.registrySheetGid)
      ? registry.registrySheetGid
      : null) ??
    sheetIdByTitle.get(regTabTitle) ??
    null;

  function resolveSheetTarget(tableDoc) {
    const tabTitle = sanitizeFeishuSheetTitle(
      tableDoc.sheetName || `${tableDoc.title} (${tableDoc.tableId})`,
    );
    const matchedSheet =
      (tableDoc.sheetGid && bySheetId.get(tableDoc.sheetGid)) ||
      (sheetIdByTitle.get(tabTitle) ? bySheetId.get(sheetIdByTitle.get(tabTitle)) : null);
    const sheetId = matchedSheet?.sheetId ?? null;
    tableDoc.sheetName = matchedSheet?.title || tabTitle;
    tableDoc.sheetGid = sheetId ?? tableDoc.sheetGid;
    return sheetId;
  }

  if (direction === "pull" || direction === "both") {
    const pullEntries = [];
    for (const summary of tablesToSync) {
      const tableDoc = await loadTable(projectFolder, summary.tableId);
      if (!tableDoc) continue;
      const beforeSig = tableSnapshotSignature(tableDoc);
      const regEntry =
        parsedRemoteRegistry.byTableId.get(tableDoc.tableId) ||
        (tableDoc.sheetGid ? parsedRemoteRegistry.bySheetGid.get(tableDoc.sheetGid) : null);
      if (regEntry) {
        if (regEntry.title && /[\u4e00-\u9fa5]/.test(regEntry.title)) tableDoc.title = regEntry.title;
        if (regEntry.category) tableDoc.category = regEntry.category;
      }
      pullEntries.push({ tableDoc, sheetId: resolveSheetTarget(tableDoc), beforeSig });
    }

    const toFetchPull = pullEntries.filter(
      ({ sheetId }) =>
        sheetId && existingIdSet.has(sheetId) && !existingGridSizeBySheetId.has(sheetId),
    );
    if (toFetchPull.length > 0 && progress) {
      progress(`正在并发拉取 ${toFetchPull.length} 张飞书配置表…`);
    }
    await mapWithConcurrency(
      toFetchPull,
      DEFAULT_SYNC_CONCURRENCY,
      async ({ sheetId }) => {
        const grid = await client.readGrid(spreadsheetId, sheetId);
        existingRemoteGridBySheetId.set(sheetId, grid);
        existingGridSizeBySheetId.set(sheetId, measureGridSize(grid));
      },
      signal,
    );

    for (const { tableDoc, sheetId, beforeSig } of pullEntries) {
      const grid = sheetId ? existingRemoteGridBySheetId.get(sheetId) : null;
      if (Array.isArray(grid) && grid.length > 0) {
        mergeSheetGridIntoTable(tableDoc, grid);
      }
      if (tableSnapshotSignature(tableDoc) !== beforeSig) {
        await saveTableAndRegistry(projectFolder, tableDoc, registry);
        writtenTableIds.add(tableDoc.tableId);
      }
    }
  }

  let pushedTables = 0;
  let skippedTables = 0;

  if (direction === "push" || direction === "both") {
    const pushEntries = [];
    for (const summary of tablesToSync) {
      const tableDoc = await loadTable(projectFolder, summary.tableId);
      if (!tableDoc) continue;
      const prevSheetGid = tableDoc.sheetGid;
      const prevSheetName = tableDoc.sheetName;
      const sheetId = resolveSheetTarget(tableDoc);
      if (!sheetId) continue;
      pushEntries.push({
        tableDoc,
        sheetId,
        nextGrid: buildTableGrid(tableDoc),
        metaChanged: prevSheetGid !== tableDoc.sheetGid || prevSheetName !== tableDoc.sheetName,
      });
    }

    const toPrefetchPush = pushEntries.filter(
      ({ sheetId }) => existingIdSet.has(sheetId) && !existingRemoteGridBySheetId.has(sheetId),
    );
    if (toPrefetchPush.length > 0) {
      await mapWithConcurrency(
        toPrefetchPush,
        DEFAULT_SYNC_CONCURRENCY,
        async ({ sheetId }) => {
          const oldGrid = await client.readGrid(spreadsheetId, sheetId).catch(() => []);
          existingRemoteGridBySheetId.set(sheetId, oldGrid);
          existingGridSizeBySheetId.set(sheetId, measureGridSize(oldGrid));
        },
        signal,
      );
    }

    const dirtyEntries = [];
    for (const entry of pushEntries) {
      const { tableDoc, sheetId, nextGrid, metaChanged } = entry;
      const remoteGrid = existingRemoteGridBySheetId.get(sheetId);
      if (existingIdSet.has(sheetId) && remoteGrid && gridsEqual(remoteGrid, nextGrid)) {
        skippedTables++;
        if (metaChanged) {
          await saveTableAndRegistry(projectFolder, tableDoc, registry);
          writtenTableIds.add(tableDoc.tableId);
        }
        continue;
      }
      dirtyEntries.push(entry);
    }

    if (dirtyEntries.length > 0 && progress) {
      progress(`正在并发推送 ${dirtyEntries.length} 张有变更的配置表到飞书…`);
    }
    await mapWithConcurrency(
      dirtyEntries,
      DEFAULT_SYNC_CONCURRENCY,
      async ({ tableDoc, sheetId, nextGrid }) => {
        await client.replaceGrid(
          spreadsheetId,
          sheetId,
          nextGrid,
          existingGridSizeBySheetId.get(sheetId),
        );
        await client.applyDropdown(spreadsheetId, sheetId, tableDoc.rows.length);
      },
      signal,
    );

    pushedTables = dirtyEntries.length;
    for (const { tableDoc } of dirtyEntries) {
      await saveTableAndRegistry(projectFolder, tableDoc, registry);
      writtenTableIds.add(tableDoc.tableId);
    }

    const regSheetId = registry.registrySheetGid;
    await client.updateRegistrySheet(spreadsheetId, registry, regSheetId, {
      prevGrid: regSheetId ? existingRemoteGridBySheetId.get(regSheetId) : undefined,
      prevSize: regSheetId ? existingGridSizeBySheetId.get(regSheetId) : undefined,
      isExisting: Boolean(regSheetId && existingIdSet.has(regSheetId)),
      progress,
    });
  }

  registry.lastSyncedAt = new Date().toISOString();
  await saveRegistry(projectFolder, registry);

  return {
    syncedAt: registry.lastSyncedAt,
    direction,
    spreadsheetId,
    spreadsheetTitle: registry.spreadsheetTitle,
    spreadsheetUrl: registry.spreadsheetUrl,
    tables: registry.tables,
    writtenTableIds: [...writtenTableIds],
    stats: {
      concurrency: DEFAULT_SYNC_CONCURRENCY,
      pushedTables,
      skippedTables,
    },
  };
}

export async function resetFeishuSubSheets({
  projectFolder,
  accessToken,
  domain = "feishu",
  fetchFn = globalThis.fetch,
  progress,
  signal,
}) {
  const client = createFeishuClient({ accessToken, domain, fetchFn, signal });
  const registry = await loadRegistry(projectFolder);
  const spreadsheetId = registry.spreadsheetId;
  if (!spreadsheetId) {
    return { clearedRemote: false, deletedTabs: 0 };
  }

  if (progress) progress("正在清空飞书总表下的旧子表…");
  const meta = await client.getMetadata(spreadsheetId);
  registry.spreadsheetTitle = meta.title || registry.spreadsheetTitle;
  registry.spreadsheetBaseUrl = meta.baseUrl || registry.spreadsheetBaseUrl;

  const regTabTitle = sanitizeFeishuSheetTitle(REGISTRY_SHEET_TITLE);
  const { byTitle, bySheetId } = await client.ensureSheets(
    spreadsheetId,
    [{ title: REGISTRY_SHEET_TITLE, sheetGid: registry.registrySheetGid }],
    meta,
  );
  const regSheetId =
    (registry.registrySheetGid && bySheetId.has(registry.registrySheetGid)
      ? registry.registrySheetGid
      : null) ?? byTitle.get(regTabTitle);

  registry.registrySheetGid = regSheetId ?? null;

  const toDelete = meta.sheets.map((s) => s.sheetId).filter((id) => id && id !== regSheetId);
  if (toDelete.length > 0) {
    await client.req(`/sheets/v2/spreadsheets/${encodeURIComponent(spreadsheetId)}/sheets_batch_update`, {
      method: "POST",
      body: { requests: toDelete.map((sheetId) => ({ deleteSheet: { sheetId } })) },
    });
  }

  await client.updateRegistrySheet(
    spreadsheetId,
    { ...registry, tables: [] },
    regSheetId,
    { isExisting: true, force: true },
  );

  registry.lastSyncedAt = new Date().toISOString();
  await saveRegistry(projectFolder, registry);

  return {
    clearedRemote: true,
    deletedTabs: toDelete.length,
    spreadsheetUrl: registry.spreadsheetUrl,
  };
}
