import path from "node:path";
import { getFeishuTenantAccessToken, inspectAuthStatus } from "./auth.mjs";
import {
  createFeishuSpreadsheet,
  extractFeishuSpreadsheetToken,
  getFeishuSpreadsheetMetadata,
  resetFeishuSubSheets,
  syncProjectWithFeishuSheets,
} from "./feishu.mjs";
import {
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
} from "./store.mjs";

export function activate(context) {
  const getProjectFolder = () => context.project?.folder || "";

  async function maybeAutoSync(call, tableId = "") {
    const projectFolder = getProjectFolder();
    if (!projectFolder) return { synced: false, reason: "无项目目录" };
    const registry = await loadRegistry(projectFolder);
    const defaultUrl = call.configuration?.defaultSpreadsheetUrl || "";
    if (!registry.spreadsheetId && !defaultUrl) {
      return {
        synced: false,
        reason: "项目尚未绑定飞书电子表格（已保存在本地 ./game-configs/）",
      };
    }
    try {
      const auth = await getFeishuTenantAccessToken(call.configuration, call.signal);
      const syncResult = await syncProjectWithFeishuSheets({
        projectFolder,
        accessToken: auth.accessToken,
        domain: auth.domain,
        defaultSpreadsheetUrl: defaultUrl,
        direction: "push",
        targetTableId: tableId,
        progress: call.progress,
        signal: call.signal,
      });
      return {
        synced: true,
        spreadsheetUrl: syncResult.spreadsheetUrl,
      };
    } catch (err) {
      return { synced: false, reason: err.message };
    }
  }

  // Commands for panel & plugin settings
  context.registerCommand("status", async (_input, call) => {
    const projectFolder = getProjectFolder();
    const registry = projectFolder ? await loadRegistry(projectFolder) : null;
    const auth = await inspectAuthStatus(call.configuration);
    return {
      auth,
      spreadsheetId: registry?.spreadsheetId || "",
      spreadsheetTitle: registry?.spreadsheetTitle || "",
      spreadsheetUrl: registry?.spreadsheetUrl || "",
      lastSyncedAt: registry?.lastSyncedAt || "",
      tableCount: registry?.tables?.length ?? 0,
    };
  });

  context.registerCommand("bind", async (input, call) => {
    const projectFolder = getProjectFolder();
    const registry = await loadRegistry(projectFolder);
    const mode = input?.mode || "create";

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
      return { ok: true, mode: "unbind", registry };
    }

    const auth = await getFeishuTenantAccessToken(call.configuration, call.signal);

    if (mode === "create") {
      const projectName = path.basename(projectFolder) || "Game";
      const sheetTitle = input?.title?.trim() || `${projectName} - 游戏玩法配置表`;
      call.progress?.(`正在创建飞书电子表格「${sheetTitle}」…`);
      const created = await createFeishuSpreadsheet(auth.accessToken, sheetTitle, {
        domain: auth.domain,
        ownerAccount: auth.ownerAccount,
        signal: call.signal,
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
        progress: call.progress,
        signal: call.signal,
      });
      return {
        ok: true,
        mode: "create",
        warnings: created.warnings,
        ...syncRes,
      };
    }

    const rawTarget = String(
      input?.spreadsheetUrlOrId || call.configuration?.defaultSpreadsheetUrl || "",
    ).trim();
    if (!rawTarget) {
      throw new Error("请提供要绑定的飞书电子表格链接或 Token。");
    }

    const spreadsheetId = await extractFeishuSpreadsheetToken(rawTarget, {
      accessToken: auth.accessToken,
      domain: auth.domain,
      signal: call.signal,
    });
    call.progress?.("正在校验并连接目标飞书电子表格…");
    const meta = await getFeishuSpreadsheetMetadata(auth.accessToken, spreadsheetId, {
      domain: auth.domain,
      signal: call.signal,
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
      progress: call.progress,
      signal: call.signal,
    });
    return { ok: true, mode: "bind", ...syncRes };
  });

  context.registerCommand("sync", async (input, call) => {
    const projectFolder = getProjectFolder();
    const auth = await getFeishuTenantAccessToken(call.configuration, call.signal);
    return syncProjectWithFeishuSheets({
      projectFolder,
      accessToken: auth.accessToken,
      domain: auth.domain,
      defaultSpreadsheetUrl: call.configuration?.defaultSpreadsheetUrl || "",
      direction: input?.direction || "both",
      targetTableId: input?.tableId || "",
      progress: call.progress,
      signal: call.signal,
    });
  });

  context.registerCommand("reset", async (_input, call) => {
    const projectFolder = getProjectFolder();
    const beforeRegistry = await loadRegistry(projectFolder);
    let remoteResult = { clearedRemote: false, deletedTabs: 0 };
    const warnings = [];

    if (beforeRegistry.spreadsheetId) {
      try {
        const auth = await getFeishuTenantAccessToken(call.configuration, call.signal);
        remoteResult = await resetFeishuSubSheets({
          projectFolder,
          accessToken: auth.accessToken,
          domain: auth.domain,
          progress: call.progress,
          signal: call.signal,
        });
      } catch (err) {
        warnings.push(`本地配置已清空，但清理飞书远端旧子表未完成：${err.message}`);
      }
    }

    const localResult = await resetLocalTables(projectFolder);
    return {
      ok: true,
      removedTables: localResult.removedCount,
      clearedRemote: remoteResult.clearedRemote,
      deletedTabs: remoteResult.deletedTabs,
      spreadsheetUrl: localResult.registry.spreadsheetUrl,
      warnings,
    };
  });

  // Agent Tools
  context.registerTool("config_registry_list", async (input) => {
    const projectFolder = getProjectFolder();
    const registry = await loadRegistry(projectFolder);
    const includeColumns = input?.includeColumns !== false;
    const categoryFilter = input?.category ? String(input.category).trim() : "";

    const tables = registry.tables
      .filter((t) => (!categoryFilter ? true : t.category === categoryFilter || t.title === categoryFilter))
      .map((t) => {
        if (includeColumns) return t;
        const { columns, ...rest } = t;
        return rest;
      });

    const totalPending = tables.reduce((acc, t) => acc + (t.rowCounts?.pending ?? 0), 0);
    return {
      spreadsheetId: registry.spreadsheetId,
      spreadsheetTitle: registry.spreadsheetTitle,
      spreadsheetUrl: registry.spreadsheetUrl,
      lastSyncedAt: registry.lastSyncedAt,
      totalTables: tables.length,
      totalPendingRows: totalPending,
      tables,
    };
  });

  context.registerTool("config_plan_tables", async (input, call) => {
    const projectFolder = getProjectFolder();
    call.progress?.(`正在创建/更新 ${input.tables.length} 张游戏玩法配置表…`);
    const result = await planOrUpdateTables(projectFolder, input.tables);
    const syncInfo = input.syncToSheet !== false ? await maybeAutoSync(call) : { synced: false };
    return {
      updatedTables: result.tables,
      sheetSync: syncInfo,
    };
  });

  context.registerTool("config_schema_update", async (input, call) => {
    const projectFolder = getProjectFolder();
    call.progress?.(`正在更新配置表「${input.tableId}」字段结构…`);
    const { summary } = await updateTableSchema(projectFolder, input);
    const syncInfo =
      input.syncToSheet !== false ? await maybeAutoSync(call, input.tableId) : { synced: false };
    return {
      table: summary,
      sheetSync: syncInfo,
    };
  });

  context.registerTool("config_rows_query", async (input) => {
    return queryTableRows(getProjectFolder(), input || {});
  });

  context.registerTool("config_rows_upsert", async (input, call) => {
    const projectFolder = getProjectFolder();
    const tableDoc = await loadTable(projectFolder, input.tableId);
    if (!tableDoc) {
      throw new Error(
        `配置表「${input.tableId}」不存在，请先使用 config_plan_tables 创建该表。`,
      );
    }
    call.progress?.(`正在写入配置表「${tableDoc.title}」行数据…`);
    applyRowsUpsertInMemory(tableDoc, {
      rows: input.rows || [],
      markImplementedIds: input.markImplementedIds || [],
      deleteIds: input.deleteIds || [],
    });
    const { summary } = await saveTableAndRegistry(projectFolder, tableDoc);
    const syncInfo =
      input.syncToSheet !== false ? await maybeAutoSync(call, input.tableId) : { synced: false };
    return {
      table: summary,
      sheetSync: syncInfo,
    };
  });

  context.registerTool("config_sheets_sync", async (input, call) => {
    const projectFolder = getProjectFolder();
    const auth = await getFeishuTenantAccessToken(call.configuration, call.signal);
    return syncProjectWithFeishuSheets({
      projectFolder,
      accessToken: auth.accessToken,
      domain: auth.domain,
      defaultSpreadsheetUrl: call.configuration?.defaultSpreadsheetUrl || "",
      direction: input?.direction || "both",
      targetTableId: input?.tableId || "",
      progress: call.progress,
      signal: call.signal,
    });
  });
}
