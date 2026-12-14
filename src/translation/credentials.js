const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DEFAULT_KEYCHAIN_SERVICE = "InsightHub.translation.openai-compatible";
const DEFAULT_KEYCHAIN_ACCOUNT = "default";
const DEFAULT_API_KEY_ENV = "INSIGHTHUB_TRANSLATION_API_KEY";

function loadDotEnv(filePath, target = process.env) {
  const resolved = path.resolve(filePath);

  if (!fs.existsSync(resolved)) {
    return target;
  }

  const lines = fs.readFileSync(resolved, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);

    if (!match || Object.prototype.hasOwnProperty.call(target, match[1])) {
      continue;
    }

    target[match[1]] = unquoteEnvValue(match[2]);
  }

  return target;
}

function resolveApiKey(options = {}) {
  if (typeof options.apiKey === "string" && options.apiKey.trim()) {
    return {
      apiKey: options.apiKey.trim(),
      source: "injected"
    };
  }

  const environment = options.environment || process.env;
  const envName = options.envName || DEFAULT_API_KEY_ENV;
  const environmentValue = environment[envName];

  if (typeof environmentValue === "string" && environmentValue.trim()) {
    return {
      apiKey: environmentValue.trim(),
      source: `environment:${envName}`
    };
  }

  const keychainValue = readMacKeychainSecret({
    service: options.keychainService || DEFAULT_KEYCHAIN_SERVICE,
    account: options.keychainAccount || DEFAULT_KEYCHAIN_ACCOUNT,
    spawn: options.spawn
  });

  return {
    apiKey: keychainValue,
    source: keychainValue ? "macos-keychain" : "unconfigured"
  };
}

function readMacKeychainSecret(options = {}) {
  if (process.platform !== "darwin" && !options.spawn) {
    return "";
  }

  const spawn = options.spawn || spawnSync;
  const result = spawn(
    "security",
    [
      "find-generic-password",
      "-s",
      options.service || DEFAULT_KEYCHAIN_SERVICE,
      "-a",
      options.account || DEFAULT_KEYCHAIN_ACCOUNT,
      "-w"
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }
  );

  if (result.error || result.status !== 0) {
    return "";
  }

  return String(result.stdout || "").trim();
}

function redactSecrets(value, secrets = []) {
  let text = String(value || "");
  const candidates = secrets
    .filter((secret) => typeof secret === "string" && secret.length >= 4)
    .sort((left, right) => right.length - left.length);

  for (const secret of candidates) {
    text = text.split(secret).join("[REDACTED]");
  }

  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]");
}

function unquoteEnvValue(value) {
  const trimmed = String(value || "").trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

module.exports = {
  DEFAULT_API_KEY_ENV,
  DEFAULT_KEYCHAIN_ACCOUNT,
  DEFAULT_KEYCHAIN_SERVICE,
  loadDotEnv,
  readMacKeychainSecret,
  redactSecrets,
  resolveApiKey
};
