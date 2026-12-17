import path from "node:path";
import {
  clearFeishuSecret,
  getFeishuTenantAccessToken,
  inspectAuthStatus,
  readFeishuConfig,
  writeFeishuSecret,
} from "./native/auth.mjs";
import {
  createFeishuSpreadsheet,
  extractFeishuSpreadsheetToken,
  getFeishuSpreadsheetMetadata,
  resetFeishuSubSheets,
  syncProjectWithFeishuSheets,
} from "./native/feishu.mjs";
import {
  VALID_STATUSES,
  applyRowsUpsertInMemory,
  buildSheetUrl,
  loadRegistry,
  loadTable,
  planOrUpdateTables,
  queryTableRows,
  resetLocalTables,
  saveRegistry,
  saveTableAndRegistry,
  updateTableSchema,
} from "./native/store.mjs";

const COLUMN_TYPE_ENUM = ["string", "number", "boolean", "enum", "json", "ref"];

const COLUMN_SCHEMA = {
  type: "object",
  required: ["key", "title"],
  properties: {
    key: {
      type: "string",
      description: "Field key in English (e.g. name, cooldown, damage_ratio, trigger_weight)",
    },
    title: {
      type: "string",
      description: "Column display header (Chinese preferred)",
    },
    type: {
      type: "string",
      enum: COLUMN_TYPE_ENUM,
      description: "Field data type",
    },
    description: {
      type: "string",
      description: "Field meaning, unit, or enum range description",
    },
    options: {
      type: "array",
      items: { type: "string" },
      description: "Allowed values when type is enum",
    },
    refTable: {
      type: "string",
      description: "Target tableId when type is ref",
    },
    defaultValue: {
      description: "Default value for new rows",
    },
  },
  additionalProperties: false,
};

async function getFeishuAuth(host, { forceRefresh = false } = {}) {
  const cfg = await readFeishuConfig(host.data);
  const auth = await getFeishuTenantAccessToken(cfg, {
    fetchFn: host.fetch,
    signal: host.signal,
    forceRefresh,
  });
  return { cfg, auth };
}

async function maybeAutoSync(host, tableId = "") {
  const projectFolder = host.project;
  if (!projectFolder) return { synced: false, reason: "无项目目录", writtenTableIds: [] };
  const [cfg, registry] = await Promise.all([
    readFeishuConfig(host.data),
    loadRegistry(projectFolder),
  ]);
  if (!registry.spreadsheetId && !cfg.defaultSpreadsheetUrl) {
    return {
      synced: false,
      reason: "项目尚未绑定飞书电子表格（已保存在本地 ./game-configs/）",
      writtenTableIds: [],
    };
  }
  try {
    const auth = await getFeishuTenantAccessToken(cfg, {
      fetchFn: host.fetch,
      signal: host.signal,
    });
    const syncResult = await syncProjectWithFeishuSheets({
      projectFolder,
      accessToken: auth.accessToken,
      domain: auth.domain,
      defaultSpreadsheetUrl: cfg.defaultSpreadsheetUrl,
      direction: "push",
      targetTableId: tableId,
      fetchFn: host.fetch,
      progress: host.progress,
      signal: host.signal,
    });
    return {
      synced: true,
      spreadsheetUrl: syncResult.spreadsheetUrl,
      writtenTableIds: syncResult.writtenTableIds || [],
    };
  } catch (err) {
    return {
      synced: false,
      reason: err instanceof Error ? err.message : String(err),
      writtenTableIds: [],
    };
  }
}

function tableFiles(projectFolder, tableIds) {
  const files = [path.join(projectFolder, "game-configs", "registry.json")];
  for (const tableId of new Set(tableIds)) {
    files.push(
      path.join(projectFolder, "game-configs", "tables", `${tableId}.json`),
      path.join(projectFolder, "game-configs", "runtime", `${tableId}.json`),
    );
  }
  return files;
}

export default [
  {
    name: "status",
    summary: "Check Feishu credentials and bound spreadsheet status for this project",
    description:
      "Inspects whether Feishu App ID & App Secret are configured in plugin settings and, inside a project, reports the bound Feishu spreadsheet, sync timestamp, and table count.",
    risk: "read",
    scope: "global",
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    examples: [
      {
        input: {},
        about: "Check Feishu auth configuration and bound spreadsheet status",
      },
    ],
    async run(_input, host) {
      const cfg = await readFeishuConfig(host.data);
      const auth = inspectAuthStatus(cfg);
      const registry = host.project ? await loadRegistry(host.project) : null;
      const data = {
        auth,
        spreadsheetId: registry?.spreadsheetId || "",
        spreadsheetTitle: registry?.spreadsheetTitle || "",
        spreadsheetUrl: registry?.spreadsheetUrl || "",
        lastSyncedAt: registry?.lastSyncedAt || "",
        tableCount: registry?.tables?.length ?? 0,
      };
      const authText = auth.authenticated
        ? `Feishu configured (${auth.feishuAppId}, ${auth.feishuDomain})`
        : auth.feishuPartial
          ? "Feishu credentials incomplete (configure in Settings › Plugins › Feishu Config)"
          : "Feishu credentials not configured (configure in Settings › Plugins › Feishu Config)";
      const sheetText = !registry
        ? "No active project"
        : data.spreadsheetId
          ? `Bound sheet: ${data.spreadsheetTitle || data.spreadsheetId} (${data.tableCount} tables${data.lastSyncedAt ? `, synced ${data.lastSyncedAt}` : ""})`
          : `No spreadsheet bound (${data.tableCount} local tables)`;
      return {
        text: `${authText}\n${sheetText}`,
        data,
        ...(data.spreadsheetUrl ? { links: [data.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "bind",
    summary: "Create, bind, or unbind the project's Feishu spreadsheet",
    description:
      "mode='create' creates a dedicated Feishu spreadsheet and pushes existing local tables; mode='bind' connects an existing Feishu sheet URL/token and runs two-way sync; mode='unbind' clears the binding without deleting local config files.",
    risk: "write",
    scope: "project",
    positional: ["mode"],
    input: {
      type: "object",
      required: ["mode"],
      properties: {
        mode: {
          type: "string",
          enum: ["create", "bind", "unbind"],
          description:
            "create: create a new Feishu spreadsheet for this project; bind: bind an existing Feishu sheet URL or token; unbind: unlink the current project binding",
        },
        spreadsheetUrlOrId: {
          type: "string",
          description: "Feishu spreadsheet URL (/sheets/... or /wiki/...) or token when mode is bind",
        },
        title: {
          type: "string",
          description: "Workbook title when mode is create (defaults to '<project> - 游戏玩法配置表')",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: { mode: "create", title: "My Game - Config Sheets" },
        about: "Create and bind a new Feishu spreadsheet for the project",
      },
    ],
    async run(input, host) {
      const projectFolder = host.project;
      const registry = await loadRegistry(projectFolder);
      const mode = input.mode || "create";

      if (mode === "unbind") {
        registry.spreadsheetId = "";
        registry.spreadsheetTitle = "";
        registry.spreadsheetBaseUrl = "";
        registry.spreadsheetUrl = "";
        registry.registrySheetGid = null;
        for (const t of registry.tables) {
          t.sheetGid = null;
          t.sheetUrl = "";
        }
        await saveRegistry(projectFolder, registry);
        return {
          text: "Unbound Feishu spreadsheet from this project (local ./game-configs/ files kept).",
          data: { ok: true, mode: "unbind", registry },
          files: tableFiles(projectFolder, []),
        };
      }

      const { cfg, auth } = await getFeishuAuth(host);

      if (mode === "create") {
        const projectName = path.basename(projectFolder) || "Game";
        const sheetTitle = input.title?.trim() || `${projectName} - 游戏玩法配置表`;
        host.progress(`正在创建飞书电子表格「${sheetTitle}」…`);
        const created = await createFeishuSpreadsheet(auth.accessToken, sheetTitle, {
          domain: auth.domain,
          ownerAccount: auth.ownerAccount,
          fetchFn: host.fetch,
          signal: host.signal,
        });
        registry.spreadsheetId = created.spreadsheetId;
        registry.spreadsheetTitle = created.spreadsheetTitle;
        registry.spreadsheetBaseUrl = created.spreadsheetBaseUrl;
        registry.registrySheetGid = created.registrySheetGid;
        await saveRegistry(projectFolder, registry);

        const syncRes = await syncProjectWithFeishuSheets({
          projectFolder,
          accessToken: auth.accessToken,
          domain: auth.domain,
          direction: "push",
          fetchFn: host.fetch,
          progress: host.progress,
          signal: host.signal,
        });
        const warnLine = created.warnings?.length ? `\nWarnings: ${created.warnings.join("; ")}` : "";
        return {
          text: `Created and bound Feishu spreadsheet "${syncRes.spreadsheetTitle || sheetTitle}": ${syncRes.spreadsheetUrl}${warnLine}`,
          data: { ok: true, mode: "create", warnings: created.warnings, ...syncRes },
          files: tableFiles(projectFolder, syncRes.writtenTableIds || []),
          ...(syncRes.spreadsheetUrl ? { links: [syncRes.spreadsheetUrl] } : {}),
        };
      }

      const rawTarget = String(input.spreadsheetUrlOrId || cfg.defaultSpreadsheetUrl || "").trim();
      if (!rawTarget) {
        throw new Error("请提供要绑定的飞书电子表格链接或 Token。");
      }

      const spreadsheetId = await extractFeishuSpreadsheetToken(rawTarget, {
        accessToken: auth.accessToken,
        domain: auth.domain,
        fetchFn: host.fetch,
        signal: host.signal,
      });
      host.progress("正在校验并连接目标飞书电子表格…");
      const meta = await getFeishuSpreadsheetMetadata(auth.accessToken, spreadsheetId, {
        domain: auth.domain,
        fetchFn: host.fetch,
        signal: host.signal,
      });
      registry.spreadsheetId = meta.spreadsheetId;
      registry.spreadsheetTitle = meta.title;
      registry.spreadsheetBaseUrl = meta.baseUrl;
      registry.spreadsheetUrl = buildSheetUrl(meta.spreadsheetId, null, {
        baseUrl: meta.baseUrl,
      });
      await saveRegistry(projectFolder, registry);

      const syncRes = await syncProjectWithFeishuSheets({
        projectFolder,
        accessToken: auth.accessToken,
        domain: auth.domain,
        direction: "both",
        fetchFn: host.fetch,
        progress: host.progress,
        signal: host.signal,
      });
      return {
        text: `Bound and synced Feishu spreadsheet "${syncRes.spreadsheetTitle || spreadsheetId}" (${syncRes.tables?.length ?? 0} tables): ${syncRes.spreadsheetUrl}`,
        data: { ok: true, mode: "bind", ...syncRes },
        files: tableFiles(projectFolder, syncRes.writtenTableIds || []),
        ...(syncRes.spreadsheetUrl ? { links: [syncRes.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "sync",
    summary: "Sync gameplay config tables with the bound Feishu spreadsheet",
    description:
      "Performs two-way (or pull/push) sync with the project's bound Feishu spreadsheet: pulls designer edits/columns/new rows (automatically marking 新增 and 有更新 against implemented snapshots) and pushes updated statuses and the _Registry overview tab.",
    risk: "write",
    scope: "project",
    input: {
      type: "object",
      properties: {
        direction: {
          type: "string",
          enum: ["both", "pull", "push"],
          default: "both",
          description:
            "Sync direction: pull fetches remote edits only; push overwrites remote with local; both (default) merges remote edits then pushes updated status and _Registry.",
        },
        tableId: {
          type: "string",
          description: "Optional tableId to sync only one table; omit to sync all tables and _Registry.",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: { direction: "both" },
        about: "Run full two-way sync with the bound Feishu spreadsheet",
      },
    ],
    async run(input, host) {
      const { cfg, auth } = await getFeishuAuth(host);
      const result = await syncProjectWithFeishuSheets({
        projectFolder: host.project,
        accessToken: auth.accessToken,
        domain: auth.domain,
        defaultSpreadsheetUrl: cfg.defaultSpreadsheetUrl,
        direction: input.direction || "both",
        targetTableId: input.tableId || "",
        fetchFn: host.fetch,
        progress: host.progress,
        signal: host.signal,
      });
      const stats = result.stats || {};
      const tableCount = result.tables?.length ?? 0;
      const pending = (result.tables || []).reduce((sum, t) => sum + (t.rowCounts?.pending ?? 0), 0);
      return {
        text: `Synced ${tableCount} tables (${result.direction}; pushed ${stats.pushedTables ?? 0}, skipped ${stats.skippedTables ?? 0}; ${pending} pending rows).`,
        data: result,
        files: tableFiles(host.project, result.writtenTableIds || []),
        ...(result.spreadsheetUrl ? { links: [result.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "reset",
    summary: "Delete all local config tables and clear sub-sheets in the bound Feishu workbook",
    description:
      "Removes all local tables and runtime JSON files under ./game-configs/ and deletes sub-sheets in the bound Feishu spreadsheet while keeping the _Registry overview tab and workbook binding.",
    risk: "write",
    scope: "project",
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(_input, host) {
      const projectFolder = host.project;
      const beforeRegistry = await loadRegistry(projectFolder);
      let remoteResult = { clearedRemote: false, deletedTabs: 0 };
      const warnings = [];

      if (beforeRegistry.spreadsheetId) {
        try {
          const { auth } = await getFeishuAuth(host);
          remoteResult = await resetFeishuSubSheets({
            projectFolder,
            accessToken: auth.accessToken,
            domain: auth.domain,
            fetchFn: host.fetch,
            progress: host.progress,
            signal: host.signal,
          });
        } catch (err) {
          warnings.push(
            `本地配置已清空，但清理飞书远端旧子表未完成：${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const localResult = await resetLocalTables(projectFolder);
      const data = {
        ok: true,
        removedTables: localResult.removedCount,
        clearedRemote: remoteResult.clearedRemote,
        deletedTabs: remoteResult.deletedTabs,
        spreadsheetUrl: localResult.registry.spreadsheetUrl,
        warnings,
      };
      return {
        text: `Cleared ${data.removedTables} local config tables${data.clearedRemote ? ` and deleted ${data.deletedTabs} remote Feishu sub-sheets` : ""}.${warnings.length ? ` Warnings: ${warnings.join("; ")}` : ""}`,
        data,
        files: tableFiles(projectFolder, []),
      };
    },
  },
  {
    name: "registry_list",
    command: ["registry-list"],
    summary: "List all gameplay config tables, schemas, and pending row counts in this project",
    description:
      "Reads ./game-configs/registry.json to inspect all registered tables (tableId, Chinese title, category, columns, Feishu sheet links, and row status counts for 新增/有更新/已实现/规划中).",
    risk: "read",
    scope: "project",
    input: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description: "Optional module category filter (e.g. 技能模块, 强化效果, 随机事件, 系统模块)",
        },
        includeColumns: {
          type: "boolean",
          default: true,
          description: "Include full column schema definitions for each table (default true)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: {},
        about: "List all gameplay config tables and pending row counts",
      },
    ],
    async run(input, host) {
      const registry = await loadRegistry(host.project);
      const includeColumns = input.includeColumns !== false;
      const categoryFilter = input.category ? String(input.category).trim() : "";

      const tables = registry.tables
        .filter((t) => (!categoryFilter ? true : t.category === categoryFilter || t.title === categoryFilter))
        .map((t) => {
          if (includeColumns) return t;
          const { columns: _columns, ...rest } = t;
          return rest;
        });

      const totalPending = tables.reduce((acc, t) => acc + (t.rowCounts?.pending ?? 0), 0);
      const data = {
        spreadsheetId: registry.spreadsheetId,
        spreadsheetTitle: registry.spreadsheetTitle,
        spreadsheetUrl: registry.spreadsheetUrl,
        lastSyncedAt: registry.lastSyncedAt,
        totalTables: tables.length,
        totalPendingRows: totalPending,
        tables,
      };
      const lines = tables.length
        ? tables.map((t) => {
            const c = t.rowCounts || {};
            return `- ${t.tableId} (${t.title}, [${t.category}]): total=${c.total ?? 0}, 新增=${c.added ?? 0}, 有更新=${c.updated ?? 0}, 已实现=${c.implemented ?? 0}, 规划中=${c.planning ?? 0}`;
          })
        : ["No gameplay config tables registered in this project yet."];
      return {
        text: [`Config tables: ${tables.length} (${totalPending} pending rows)`, ...lines].join("\n"),
        data,
        ...(registry.spreadsheetUrl ? { links: [registry.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "plan_tables",
    command: ["plan-tables"],
    summary: "Create or update one or more gameplay config tables and export runtime JSON",
    description:
      "Decomposes gameplay systems into structured config tables (e.g. skill_config, buff_effect, random_event, system_module). Automatically prepends locked id and status columns (新增/有更新/已实现/规划中), writes ./game-configs/tables/ and ./game-configs/runtime/, updates registry.json, and pushes to Feishu Sheets when bound.",
    risk: "write",
    scope: "project",
    input: {
      type: "object",
      required: ["tables"],
      properties: {
        tables: {
          type: "array",
          minItems: 1,
          description: "One or more config table definitions to create or update",
          items: {
            type: "object",
            required: ["tableId", "title", "category"],
            properties: {
              tableId: {
                type: "string",
                pattern: "^[a-z][a-z0-9_]{1,48}$",
                description: "Unique English table identifier (e.g. skill_config, buff_effect, random_event, system_module)",
              },
              title: {
                type: "string",
                description: "Chinese display table name (e.g. 技能表, 强化效果表); synced to column 2 of _Registry",
              },
              category: {
                type: "string",
                description: "Gameplay module category (e.g. 技能模块, 强化效果, 随机事件, 系统模块)",
              },
              description: {
                type: "string",
                description: "Table purpose and game code integration notes",
              },
              columns: {
                type: "array",
                description: "Custom business columns (id and status are automatically prepended and locked)",
                items: COLUMN_SCHEMA,
              },
              rows: {
                type: "array",
                description:
                  "Optional initial or appended rows; each needs id, defaults status to 新增 (use 规划中 for planning-only rows)",
                items: { type: "object" },
              },
            },
            additionalProperties: false,
          },
        },
        syncToSheet: {
          type: "boolean",
          default: true,
          description: "Push changes to the bound Feishu spreadsheet immediately (default true)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        about: "Create a skill config table with a starter row",
        input: {
          tables: [
            {
              tableId: "skill_config",
              title: "技能表",
              category: "技能模块",
              columns: [
                { key: "name", title: "技能名称", type: "string" },
                { key: "cooldown", title: "冷却秒数", type: "number" },
              ],
              rows: [{ id: "sk_fireball", name: "火球术", cooldown: 3.5 }],
            },
          ],
          syncToSheet: false,
        },
      },
    ],
    async run(input, host) {
      host.progress(`正在创建/更新 ${input.tables.length} 张游戏玩法配置表…`);
      const result = await planOrUpdateTables(host.project, input.tables);
      const syncInfo =
        input.syncToSheet !== false
          ? await maybeAutoSync(host)
          : { synced: false, writtenTableIds: [] };
      const names = result.tables.map((t) => `${t.title} (${t.tableId})`).join(", ");
      const syncText = syncInfo.synced
        ? `Synced to Feishu: ${syncInfo.spreadsheetUrl}`
        : syncInfo.reason
          ? `Local only (${syncInfo.reason})`
          : "Local only (syncToSheet=false)";
      return {
        text: `Planned/updated ${result.tables.length} table(s): ${names}. ${syncText}`,
        data: { updatedTables: result.tables, sheetSync: syncInfo },
        files: tableFiles(host.project, [
          ...result.tables.map((t) => t.tableId),
          ...(syncInfo.writtenTableIds || []),
        ]),
        ...(syncInfo.spreadsheetUrl ? { links: [syncInfo.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "schema_update",
    command: ["schema-update"],
    summary: "Add, update, or remove columns on an existing gameplay config table",
    description:
      "Modifies metadata and custom business columns of an existing table (locked id and status columns cannot be deleted), updates runtime JSON, and pushes header updates to Feishu Sheets if bound.",
    risk: "write",
    scope: "project",
    positional: ["tableId"],
    input: {
      type: "object",
      required: ["tableId"],
      properties: {
        tableId: {
          type: "string",
          pattern: "^[a-z][a-z0-9_]{1,48}$",
          description: "Target config tableId",
        },
        title: {
          type: "string",
          description: "Optional new Chinese display title",
        },
        category: {
          type: "string",
          description: "Optional new module category",
        },
        description: {
          type: "string",
          description: "Optional new table description",
        },
        addOrUpdateColumns: {
          type: "array",
          description: "Columns to add or update (matched by key)",
          items: COLUMN_SCHEMA,
        },
        removeColumnKeys: {
          type: "array",
          items: { type: "string" },
          description: "Custom column keys to remove (id and status are protected)",
        },
        syncToSheet: {
          type: "boolean",
          default: true,
          description: "Sync updated schema headers to Feishu Sheets immediately (default true)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        about: "Add an element type column to skill_config",
        input: {
          tableId: "skill_config",
          addOrUpdateColumns: [
            { key: "element", title: "元素类型", type: "enum", options: ["火", "冰", "雷"] },
          ],
          syncToSheet: false,
        },
      },
    ],
    async run(input, host) {
      host.progress(`正在更新配置表「${input.tableId}」字段结构…`);
      const { summary } = await updateTableSchema(host.project, input);
      const syncInfo =
        input.syncToSheet !== false
          ? await maybeAutoSync(host, input.tableId)
          : { synced: false, writtenTableIds: [] };
      return {
        text: `Updated schema for ${summary.title} (${summary.tableId}): ${summary.columns.length} columns.`,
        data: { table: summary, sheetSync: syncInfo },
        files: tableFiles(host.project, [summary.tableId, ...(syncInfo.writtenTableIds || [])]),
        ...(syncInfo.spreadsheetUrl ? { links: [syncInfo.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "rows_query",
    command: ["rows-query"],
    summary: "Query rows across one or all gameplay config tables by status, id, or keyword",
    description:
      "Filters config rows across one table or the whole project. Pass statuses=['新增','有更新'] to fetch rows pending game code implementation (exclude 规划中).",
    risk: "read",
    scope: "project",
    input: {
      type: "object",
      properties: {
        tableId: {
          type: "string",
          description: "Target tableId; omit to query across all registered config tables",
        },
        statuses: {
          type: "array",
          items: { type: "string", enum: VALID_STATUSES },
          description:
            "Filter by status (e.g. ['新增', '有更新'] for pending implementation items; 规划中 is planning-only)",
        },
        ids: {
          type: "array",
          items: { type: "string" },
          description: "Exact row IDs to retrieve",
        },
        search: {
          type: "string",
          description: "Case-insensitive substring match against any field value",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        input: { statuses: ["新增", "有更新"] },
        about: "Query all pending rows that need game code implementation",
      },
    ],
    async run(input, host) {
      const data = await queryTableRows(host.project, input || {});
      const matched = data.tables.reduce((sum, t) => sum + (t.matchedCount ?? 0), 0);
      const lines = data.tables
        .filter((t) => t.matchedCount > 0)
        .map((t) => `- ${t.tableId} (${t.title}): ${t.matchedCount} matched row(s)`);
      return {
        text: matched
          ? [`Found ${matched} matching row(s) across ${lines.length} table(s):`, ...lines].join("\n")
          : "No matching config rows found.",
        data,
      };
    },
  },
  {
    name: "rows_upsert",
    command: ["rows-upsert"],
    summary: "Insert, update, delete, or mark rows as Implemented (已实现) in a config table",
    description:
      "Batch-upserts rows, deletes specified IDs, or marks completed rows as 已实现 via markImplementedIds (recording their implemented business snapshot). Exports updated runtime JSON and pushes to Feishu Sheets when bound.",
    risk: "write",
    scope: "project",
    positional: ["tableId"],
    input: {
      type: "object",
      required: ["tableId"],
      properties: {
        tableId: {
          type: "string",
          pattern: "^[a-z][a-z0-9_]{1,48}$",
          description: "Target config tableId",
        },
        rows: {
          type: "array",
          description:
            "Rows to insert or update (each requires id; new rows default to 新增; modifying an 已实现 row auto-flips to 有更新)",
          items: {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "string" },
              status: { type: "string", enum: VALID_STATUSES },
            },
            additionalProperties: true,
          },
        },
        markImplementedIds: {
          type: "array",
          items: { type: "string" },
          description: "Row IDs verified as implemented in game code; sets status to 已实现 and updates snapshots",
        },
        deleteIds: {
          type: "array",
          items: { type: "string" },
          description: "Optional row IDs to delete",
        },
        syncToSheet: {
          type: "boolean",
          default: true,
          description: "Push changes to the bound Feishu spreadsheet immediately (default true)",
        },
      },
      additionalProperties: false,
    },
    examples: [
      {
        about: "Mark sk_fireball as implemented after completing game code",
        input: {
          tableId: "skill_config",
          markImplementedIds: ["sk_fireball"],
          syncToSheet: false,
        },
      },
    ],
    async run(input, host) {
      const tableDoc = await loadTable(host.project, input.tableId);
      if (!tableDoc) {
        throw new Error(
          `配置表「${input.tableId}」不存在，请先使用 omg game-config-sheets plan-tables 创建该表。`,
        );
      }
      host.progress(`正在写入配置表「${tableDoc.title}」行数据…`);
      applyRowsUpsertInMemory(tableDoc, {
        rows: input.rows || [],
        markImplementedIds: input.markImplementedIds || [],
        deleteIds: input.deleteIds || [],
      });
      const { summary } = await saveTableAndRegistry(host.project, tableDoc);
      const syncInfo =
        input.syncToSheet !== false
          ? await maybeAutoSync(host, input.tableId)
          : { synced: false, writtenTableIds: [] };
      return {
        text: `Updated ${summary.title} (${summary.tableId}): total=${summary.rowCounts.total}, pending=${summary.rowCounts.pending}, implemented=${summary.rowCounts.implemented}.`,
        data: { table: summary, sheetSync: syncInfo },
        files: tableFiles(host.project, [summary.tableId, ...(syncInfo.writtenTableIds || [])]),
        ...(syncInfo.spreadsheetUrl ? { links: [syncInfo.spreadsheetUrl] } : {}),
      };
    },
  },
  {
    name: "secret",
    summary: "Set or clear the isolated Feishu App Secret (never returned in plaintext)",
    risk: "write",
    scope: "global",
    agents: false,
    input: {
      type: "object",
      required: ["action"],
      properties: {
        action: {
          type: "string",
          enum: ["set", "clear"],
          description: "set: save Feishu App Secret into 0600 feishu-secret.json; clear: remove saved secret",
        },
        secret: {
          type: "string",
          description: "Feishu App Secret value when action is set",
        },
      },
      additionalProperties: false,
    },
    async run(input, host) {
      const result =
        input.action === "clear"
          ? await clearFeishuSecret(host.data)
          : await writeFeishuSecret(host.data, input.secret);
      return {
        text: result.hasSecret
          ? `Saved Feishu App Secret (${result.secretHint}).`
          : "Cleared saved Feishu App Secret.",
        data: result,
      };
    },
  },
  {
    name: "settings_test",
    command: ["settings-test"],
    summary: "Verify saved Feishu App ID & App Secret by requesting a tenant_access_token",
    risk: "read",
    scope: "global",
    agents: false,
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(_input, host) {
      const { auth } = await getFeishuAuth(host, { forceRefresh: true });
      return {
        text: `Feishu authentication succeeded (${auth.account}, region: ${auth.domain}).`,
        data: {
          ok: true,
          account: auth.account,
          domain: auth.domain,
        },
      };
    },
  },
];
