import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const STORE_FILENAME = "store.json";
const SECRET_FILENAME = "feishu-secret.json";

let feishuTokenCache = {
  fingerprint: "",
  accessToken: "",
  expiresAt: 0,
};

function resetTokenCache() {
  feishuTokenCache = { fingerprint: "", accessToken: "", expiresAt: 0 };
}

export function getFeishuApiBase(domain = "feishu") {
  return domain === "lark"
    ? "https://open.larksuite.com/open-apis"
    : "https://open.feishu.cn/open-apis";
}

export function maskSecret(secret) {
  const value = String(secret ?? "").trim();
  if (!value) return "";
  if (value.length < 8) return "••••";
  return `••••${value.slice(-4)}`;
}

async function readJsonObject(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    if (err?.code === "ENOENT") return {};
    throw err;
  }
}

export async function readFeishuConfig(dataDir) {
  const [store, secretStore] = dataDir
    ? await Promise.all([
        readJsonObject(path.join(dataDir, STORE_FILENAME)),
        readJsonObject(path.join(dataDir, SECRET_FILENAME)),
      ])
    : [{}, {}];

  const appId = typeof store.feishuAppId === "string" ? store.feishuAppId.trim() : "";
  const appSecret =
    typeof secretStore.feishuAppSecret === "string" ? secretStore.feishuAppSecret.trim() : "";
  const ownerAccount =
    typeof store.feishuOwnerAccount === "string" ? store.feishuOwnerAccount.trim() : "";
  const domain = store.feishuDomain === "lark" ? "lark" : "feishu";
  const defaultSpreadsheetUrl =
    typeof store.defaultSpreadsheetUrl === "string" ? store.defaultSpreadsheetUrl.trim() : "";
  const configured = Boolean(appId && appSecret);

  return {
    appId,
    appSecret,
    ownerAccount,
    domain,
    defaultSpreadsheetUrl,
    configured,
    partial: Boolean(appId || appSecret) && !configured,
  };
}

export async function writeFeishuSecret(dataDir, secret) {
  if (!dataDir) {
    throw new Error("Plugin data directory is unavailable.");
  }
  const value = String(secret ?? "").trim();
  if (!value) {
    throw new Error("App Secret cannot be empty.");
  }
  await fs.mkdir(dataDir, { recursive: true });
  const filePath = path.join(dataDir, SECRET_FILENAME);
  const tmpPath = path.join(
    dataDir,
    `.${SECRET_FILENAME}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`,
  );
  await fs.writeFile(tmpPath, `${JSON.stringify({ feishuAppSecret: value }, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.chmod(tmpPath, 0o600).catch(() => {});
  await fs.rename(tmpPath, filePath);
  resetTokenCache();
  return { hasSecret: true, secretHint: maskSecret(value) };
}

export async function clearFeishuSecret(dataDir) {
  if (!dataDir) {
    throw new Error("Plugin data directory is unavailable.");
  }
  await fs.unlink(path.join(dataDir, SECRET_FILENAME)).catch((err) => {
    if (err?.code !== "ENOENT") throw err;
  });
  resetTokenCache();
  return { hasSecret: false, secretHint: "" };
}

export function inspectAuthStatus(cfg) {
  return {
    authenticated: cfg.configured,
    account: cfg.configured ? `飞书应用 (${cfg.appId})` : "",
    feishuConfigured: cfg.configured,
    feishuPartial: cfg.partial,
    feishuAppId: cfg.appId,
    hasSecret: Boolean(cfg.appSecret),
    secretHint: maskSecret(cfg.appSecret),
    feishuDomain: cfg.domain,
    feishuOwnerAccount: cfg.ownerAccount,
  };
}

export async function getFeishuTenantAccessToken(
  cfg,
  { fetchFn = globalThis.fetch, signal, forceRefresh = false } = {},
) {
  if (!cfg?.configured) {
    throw new Error(
      "尚未完整配置飞书应用凭据。请在「设置 › 插件 › 飞书配置」填写飞书 App ID 与 App Secret。",
    );
  }

  const apiBase = getFeishuApiBase(cfg.domain);
  const fingerprint = crypto
    .createHash("sha256")
    .update(`${apiBase}:${cfg.appId}:${cfg.appSecret}`)
    .digest("hex");

  if (
    !forceRefresh &&
    feishuTokenCache.fingerprint === fingerprint &&
    feishuTokenCache.accessToken &&
    Date.now() < feishuTokenCache.expiresAt - 60_000
  ) {
    return {
      accessToken: feishuTokenCache.accessToken,
      domain: cfg.domain,
      ownerAccount: cfg.ownerAccount,
      account: `飞书应用 (${cfg.appId})`,
    };
  }

  if (signal?.aborted) {
    throw new Error("操作已取消");
  }

  const res = await fetchFn(`${apiBase}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      app_id: cfg.appId,
      app_secret: cfg.appSecret,
    }),
    signal,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code !== 0 || !json.tenant_access_token) {
    const codeMsg = json.code ? `[code ${json.code}] ` : "";
    throw new Error(
      `飞书 tenant_access_token 获取失败 (${res.status}): ${codeMsg}${json.msg || res.statusText || "请检查 App ID 与 App Secret"}`,
    );
  }

  feishuTokenCache = {
    fingerprint,
    accessToken: json.tenant_access_token,
    expiresAt: Date.now() + Number(json.expire || 7200) * 1000,
  };

  return {
    accessToken: json.tenant_access_token,
    domain: cfg.domain,
    ownerAccount: cfg.ownerAccount,
    account: `飞书应用 (${cfg.appId})`,
  };
}
