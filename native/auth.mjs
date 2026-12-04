import crypto from "node:crypto";

let feishuTokenCache = {
  fingerprint: "",
  accessToken: "",
  expiresAt: 0,
};

export function getFeishuApiBase(domain = "feishu") {
  return domain === "lark"
    ? "https://open.larksuite.com/open-apis"
    : "https://open.feishu.cn/open-apis";
}

export function parseFeishuConfig(configuration = {}) {
  const appId = String(configuration.feishuAppId ?? "").trim();
  const appSecret = String(configuration.feishuAppSecret ?? "").trim();
  const domain = configuration.feishuDomain === "lark" ? "lark" : "feishu";
  const ownerAccount = String(configuration.feishuOwnerAccount ?? "").trim();
  return {
    appId,
    appSecret,
    domain,
    ownerAccount,
    configured: Boolean(appId && appSecret),
    partial: Boolean(appId || appSecret) && !(appId && appSecret),
  };
}

export async function getFeishuTenantAccessToken(configuration = {}, signal) {
  const cfg = parseFeishuConfig(configuration);
  if (!cfg.configured) {
    throw new Error(
      "尚未完整配置飞书应用凭据。请在插件设置填写「飞书 App ID」和「飞书 App Secret」。",
    );
  }

  const apiBase = getFeishuApiBase(cfg.domain);
  const fingerprint = crypto
    .createHash("sha256")
    .update(`${apiBase}:${cfg.appId}:${cfg.appSecret}`)
    .digest("hex");

  if (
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

  const res = await fetch(`${apiBase}/auth/v3/tenant_access_token/internal`, {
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

export async function inspectAuthStatus(configuration = {}) {
  const feishu = parseFeishuConfig(configuration);
  return {
    authenticated: feishu.configured,
    account: feishu.configured ? `飞书应用 (${feishu.appId})` : "",
    feishuConfigured: feishu.configured,
    feishuPartial: feishu.partial,
    feishuAppId: feishu.appId,
    feishuDomain: feishu.domain,
    feishuOwnerAccount: feishu.ownerAccount,
  };
}
