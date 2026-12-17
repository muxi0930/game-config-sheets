// Feishu settings page (place: "settings", global scope)
const $ = (id) => document.getElementById(id);

const IS_ZH = (document.documentElement.lang || "zh-CN").toLowerCase().startsWith("zh");

const TEXT = IS_ZH
  ? {
      pageHeading: "飞书电子表格配置",
      pageDesc:
        "填写飞书企业自建应用的 App ID 与 App Secret，即可免网页登录自动创建与双向同步游戏玩法配置表。",
      guideHeading: "配置步骤说明（5 步完成）",
      guideSteps: [
        "登录飞书开放平台（open.feishu.cn），个人账号也可使用。",
        "点击「创建企业自建应用」，进入「权限管理」页面。",
        "点击新增权限，分别搜索 sheets:spreadsheet 和 drive:drive 并开通所有搜索结果权限。",
        "点击页面上方「创建版本」，创建并发布应用版本。",
        "复制应用的 App ID 和 App Secret 填入下方并保存。",
      ],
      credHeading: "飞书应用凭据（免浏览器登录）",
      appIdLabel: "飞书 App ID",
      appIdHint: "飞书开放平台自建应用的 App ID（如 cli_xxxx）。",
      appSecretLabel: "飞书 App Secret",
      appSecretHint: "独立保存于 0600 权限文件，仅用于换取 tenant_access_token，永不回显明文。",
      appSecretPlaceholderNew: "请输入 App Secret",
      appSecretPlaceholderKeep: (hint) => `已保存 (${hint})，留空保持不变`,
      secretSaved: (hint) => `当前状态：已保存 App Secret (${hint})`,
      secretMissing: "当前状态：尚未设置 App Secret",
      clearSecret: "清除已保存 Secret",
      ownerLabel: "飞书个人协作者账号（可选）",
      ownerHint: "填入飞书邮箱（推荐）或 open_id (ou_...)，自动新建表格时会为你授予可管理权限。",
      domainLabel: "飞书服务区域",
      domainHint: "国内飞书选 Feishu（open.feishu.cn），海外 Lark 选 Lark（open.larksuite.com）。",
      workbookHeading: "工作簿默认配置",
      defaultUrlLabel: "默认飞书表格链接或 Token（可选）",
      defaultUrlHint: "留空时可在项目子面板内点击「一键创建总表」或手动绑定。",
      storageNote: "非敏感项保存在 store.json，App Secret 隔离保存于 0600 feishu-secret.json。",
      btnSave: "保存配置",
      btnTest: "测试连接",
      statusReady: "已配置",
      statusPartial: "凭据不完整",
      statusUnset: "未配置",
      savedOk: "已保存飞书配置。",
      clearedSecretOk: "已清除保存的 App Secret。",
      testOk: (account) => `连接成功：${account}`,
    }
  : {
      pageHeading: "Feishu Sheets Configuration",
      pageDesc:
        "Configure your Feishu custom app credentials to create and two-way sync gameplay config tables without browser login.",
      guideHeading: "Setup Guide (5 Steps)",
      guideSteps: [
        "Sign in to Feishu Open Platform (open.feishu.cn) — personal accounts work too.",
        "Create a Custom App and open its Permissions & Scopes page.",
        "Search for sheets:spreadsheet and drive:drive and enable all matching permissions.",
        "Click Create Version at the top and publish your app version.",
        "Copy the App ID and App Secret below and click Save.",
      ],
      credHeading: "Feishu App Credentials (No Browser Login)",
      appIdLabel: "Feishu App ID",
      appIdHint: "Custom App ID (e.g. cli_xxxx) from open.feishu.cn.",
      appSecretLabel: "Feishu App Secret",
      appSecretHint: "Isolated in a 0600 secret file to fetch tenant_access_token; never returned in plaintext.",
      appSecretPlaceholderNew: "Enter App Secret",
      appSecretPlaceholderKeep: (hint) => `Saved (${hint}) — leave blank to keep`,
      secretSaved: (hint) => `Saved App Secret (${hint})`,
      secretMissing: "No App Secret saved yet",
      clearSecret: "Clear saved secret",
      ownerLabel: "Collaborator Account (Optional)",
      ownerHint: "Email (recommended) or open_id (ou_...) to auto-grant full_access on new spreadsheets.",
      domainLabel: "Feishu Region",
      domainHint: "Use Feishu (open.feishu.cn) for mainland China or Lark (open.larksuite.com) internationally.",
      workbookHeading: "Workbook Defaults",
      defaultUrlLabel: "Default Feishu Sheet URL or Token (Optional)",
      defaultUrlHint: "Leave blank to create or bind a spreadsheet per project.",
      storageNote: "Non-secret settings live in store.json; App Secret is isolated in 0600 feishu-secret.json.",
      btnSave: "Save Settings",
      btnTest: "Test Connection",
      statusReady: "Configured",
      statusPartial: "Incomplete",
      statusUnset: "Not configured",
      savedOk: "Saved Feishu settings.",
      clearedSecretOk: "Cleared saved App Secret.",
      testOk: (account) => `Connected: ${account}`,
    };

let secretState = { hasSecret: false, secretHint: "" };

function showBanner(message, tone = "info") {
  const el = $("status-banner");
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.setAttribute("tone", tone);
  el.textContent = message;
  el.hidden = false;
}

function initStaticText() {
  $("settings-page").setAttribute("heading", TEXT.pageHeading);
  $("settings-page").setAttribute("description", TEXT.pageDesc);
  $("guide-disclosure").setAttribute("heading", TEXT.guideHeading);
  $("guide-list").replaceChildren(
    ...TEXT.guideSteps.map((step) => {
      const li = document.createElement("li");
      li.textContent = step;
      return li;
    }),
  );
  $("credentials-section").setAttribute("heading", TEXT.credHeading);
  $("feishu-app-id").setAttribute("label", TEXT.appIdLabel);
  $("feishu-app-id").setAttribute("hint", TEXT.appIdHint);
  $("feishu-app-secret").setAttribute("label", TEXT.appSecretLabel);
  $("feishu-app-secret").setAttribute("hint", TEXT.appSecretHint);
  $("btn-clear-secret").textContent = TEXT.clearSecret;
  $("feishu-owner").setAttribute("label", TEXT.ownerLabel);
  $("feishu-owner").setAttribute("hint", TEXT.ownerHint);
  $("feishu-domain").setAttribute("label", TEXT.domainLabel);
  $("feishu-domain").setAttribute("hint", TEXT.domainHint);
  $("workbook-section").setAttribute("heading", TEXT.workbookHeading);
  $("default-sheet-url").setAttribute("label", TEXT.defaultUrlLabel);
  $("default-sheet-url").setAttribute("hint", TEXT.defaultUrlHint);
  $("storage-note").textContent = TEXT.storageNote;
  $("btn-test").textContent = TEXT.btnTest;
  $("btn-save").textContent = TEXT.btnSave;
}

function renderSettings(data) {
  const appId = String(data.feishuAppId || "").trim();
  const hasSecret = Boolean(data.hasSecret);
  const hint = data.secretHint || "••••";
  const configured = Boolean(appId && hasSecret);
  const partial = Boolean(appId || hasSecret) && !configured;
  secretState = { hasSecret, secretHint: hasSecret ? hint : "" };

  $("feishu-app-id").value = appId;
  $("feishu-app-secret").value = "";
  $("feishu-owner").value = data.feishuOwnerAccount || "";
  $("feishu-domain").value = data.feishuDomain === "lark" ? "lark" : "feishu";
  $("default-sheet-url").value = data.defaultSpreadsheetUrl || "";

  $("feishu-app-secret").setAttribute(
    "placeholder",
    hasSecret ? TEXT.appSecretPlaceholderKeep(hint) : TEXT.appSecretPlaceholderNew,
  );
  $("secret-state").textContent = hasSecret ? TEXT.secretSaved(hint) : TEXT.secretMissing;
  $("btn-clear-secret").hidden = !hasSecret;

  const statusEl = $("config-status");
  statusEl.setAttribute("tone", configured ? "good" : partial ? "warning" : "neutral");
  statusEl.textContent = configured
    ? TEXT.statusReady
    : partial
      ? TEXT.statusPartial
      : TEXT.statusUnset;
  $("btn-test").disabled = !configured;
}

async function loadSettings() {
  try {
    const [store, statusRes] = await Promise.all([
      omg.store.get(),
      omg.call("game_config_sheets_status"),
    ]);
    const auth = statusRes?.data?.auth || {};
    renderSettings({
      feishuAppId: typeof store.feishuAppId === "string" ? store.feishuAppId : "",
      feishuOwnerAccount: typeof store.feishuOwnerAccount === "string" ? store.feishuOwnerAccount : "",
      feishuDomain: store.feishuDomain === "lark" ? "lark" : "feishu",
      defaultSpreadsheetUrl:
        typeof store.defaultSpreadsheetUrl === "string" ? store.defaultSpreadsheetUrl : "",
      hasSecret: Boolean(auth.hasSecret),
      secretHint: auth.secretHint || "",
    });
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  }
}

async function saveSettings() {
  const saveBtn = $("btn-save");
  saveBtn.busy = true;
  showBanner("");
  try {
    const feishuAppId = $("feishu-app-id").value.trim();
    const feishuOwnerAccount = $("feishu-owner").value.trim();
    const feishuDomain = $("feishu-domain").value === "lark" ? "lark" : "feishu";
    const defaultSpreadsheetUrl = $("default-sheet-url").value.trim();
    const typedSecret = $("feishu-app-secret").value.trim();

    const setOrRemove = (key, val) => (val ? omg.store.set(key, val) : omg.store.remove(key));
    const ops = [
      setOrRemove("feishuAppId", feishuAppId),
      setOrRemove("feishuOwnerAccount", feishuOwnerAccount),
      omg.store.set("feishuDomain", feishuDomain),
      setOrRemove("defaultSpreadsheetUrl", defaultSpreadsheetUrl),
    ];

    let nextSecret = secretState;
    if (typedSecret) {
      ops.push(
        omg.call("game_config_sheets_secret", { action: "set", secret: typedSecret }).then((res) => {
          nextSecret = {
            hasSecret: Boolean(res?.data?.hasSecret),
            secretHint: res?.data?.secretHint || "",
          };
        }),
      );
    }

    await Promise.all(ops);
    renderSettings({
      feishuAppId,
      feishuOwnerAccount,
      feishuDomain,
      defaultSpreadsheetUrl,
      ...nextSecret,
    });
    showBanner(TEXT.savedOk, "good");
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  } finally {
    saveBtn.busy = false;
  }
}

$("btn-save").addEventListener("click", () => void saveSettings());

$("btn-clear-secret").addEventListener("click", async () => {
  const btn = $("btn-clear-secret");
  btn.busy = true;
  showBanner("");
  try {
    await omg.call("game_config_sheets_secret", { action: "clear" });
    await loadSettings();
    showBanner(TEXT.clearedSecretOk, "good");
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  } finally {
    btn.busy = false;
  }
});

$("btn-test").addEventListener("click", async () => {
  const testBtn = $("btn-test");
  testBtn.busy = true;
  showBanner("");
  try {
    const res = await omg.call("game_config_sheets_settings_test");
    showBanner(TEXT.testOk(res?.data?.account || "Feishu"), "good");
  } catch (err) {
    showBanner(err?.message || String(err), "bad");
  } finally {
    testBtn.busy = false;
  }
});

initStaticText();
await loadSettings();
