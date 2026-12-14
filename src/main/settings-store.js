const fs = require("fs");
const path = require("path");
const { app, safeStorage } = require("electron");
const {
  COMMENT_COLLECTION_SPEED_PROFILES,
  DEFAULT_AI_SETTINGS
} = require("../shared/constants");
const {
  getDefaultPromptProfiles,
  getDefaultPromptSettings,
  normalizePromptPlatform
} = require("../ai/prompts");

class SettingsStore {
  constructor() {
    this.filePath = path.join(app.getPath("userData"), "settings.json");
  }

  read() {
    const defaultPrompts = getDefaultPromptProfiles();

    if (!fs.existsSync(this.filePath)) {
      return {
        ai: {
          ...DEFAULT_AI_SETTINGS,
          apiKeyConfigured: false,
          imageApiKeyConfigured: false,
          translationApiKeyConfigured: false
        },
        prompts: createPublicPromptProfiles({}, defaultPrompts),
        prompt: {
          ...defaultPrompts.xiaohongshu,
          isDefault: true,
          platform: "xiaohongshu"
        }
      };
    }

    const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
    const ai = raw.ai || {};
    const prompts = createPublicPromptProfiles(raw, defaultPrompts);
    const provider = ai.provider || DEFAULT_AI_SETTINGS.provider;
    const imageProvider = ai.imageProvider || DEFAULT_AI_SETTINGS.imageProvider;
    const providerSettings = normalizeProviderSettings(ai.providerSettings);
    const imageProviderSettings = normalizeProviderSettings(
      ai.imageProviderSettings
    );
    ensureLegacyProviderProfile(providerSettings, provider, {
      baseUrl: ai.baseUrl,
      model: ai.model,
      encryptedApiKey: ai.encryptedApiKey
    });
    ensureLegacyProviderProfile(imageProviderSettings, imageProvider, {
      baseUrl: ai.imageBaseUrl,
      model: ai.imageModel,
      encryptedApiKey: ai.encryptedImageApiKey
    });
    const {
      provider: translationApiProvider,
      profiles: translationApiProviderSettings
    } = prepareTranslationApiProfiles(ai, providerSettings);
    const providerProfile = providerSettings[provider] || {};
    const imageProviderProfile = imageProviderSettings[imageProvider] || {};
    const translationApiProfile =
      translationApiProviderSettings[translationApiProvider] || {};
    const translationConnectionProfile = translationApiProvider === "custom"
      ? translationApiProfile
      : providerSettings[translationApiProvider] || {};
    const publicAi = {
      ...DEFAULT_AI_SETTINGS,
      ...ai,
      provider,
      baseUrl:
        providerProfile.baseUrl ||
        ai.baseUrl ||
        DEFAULT_AI_SETTINGS.baseUrl,
      model: providerProfile.model || ai.model || "",
      providerSettings: createPublicProviderSettings(providerSettings),
      imageProvider,
      imageBaseUrl:
        imageProviderProfile.baseUrl ||
        ai.imageBaseUrl ||
        DEFAULT_AI_SETTINGS.imageBaseUrl,
      imageModel: imageProviderProfile.model || ai.imageModel || "",
      imageProviderSettings:
        createPublicProviderSettings(imageProviderSettings),
      translationApiProvider,
      translationApiProviderSettings: createPublicProviderSettings(
        translationApiProviderSettings
      ),
      translationApiBaseUrl:
        translationConnectionProfile.baseUrl ||
        ai.translationApiBaseUrl ||
        "",
      translationApiModel:
        translationApiProfile.model || ai.translationApiModel || "",
      maxOutputTokens: normalizeMaxOutputTokens(ai.maxOutputTokens),
      apiKey: "",
      imageApiKey: "",
      translationApiKey: "",
      apiKeyConfigured: Boolean(
        providerProfile.encryptedApiKey || ai.encryptedApiKey
      ),
      imageApiKeyConfigured: Boolean(
        imageProviderProfile.encryptedApiKey || ai.encryptedImageApiKey
      ),
      translationApiKeyConfigured: Boolean(
        translationConnectionProfile.encryptedApiKey ||
          ai.encryptedTranslationApiKey
      )
    };

    delete publicAi.encryptedApiKey;
    delete publicAi.encryptedImageApiKey;
    delete publicAi.encryptedTranslationApiKey;

    return {
      ai: publicAi,
      prompts,
      prompt: prompts.xiaohongshu
    };
  }

  readWithSecret() {
    return this.readWithSecretForProviders({});
  }

  readWithSecretForProviders(selection = {}) {
    const publicSettings = this.read();
    const raw = fs.existsSync(this.filePath)
      ? JSON.parse(fs.readFileSync(this.filePath, "utf8"))
      : {};
    const ai = raw.ai || {};
    const savedProvider = ai.provider || DEFAULT_AI_SETTINGS.provider;
    const savedImageProvider =
      ai.imageProvider || DEFAULT_AI_SETTINGS.imageProvider;
    const provider = selection.provider || publicSettings.ai.provider;
    const imageProvider =
      selection.imageProvider || publicSettings.ai.imageProvider;
    const providerSettings = normalizeProviderSettings(ai.providerSettings);
    const imageProviderSettings = normalizeProviderSettings(
      ai.imageProviderSettings
    );
    ensureLegacyProviderProfile(providerSettings, savedProvider, {
      baseUrl: ai.baseUrl,
      model: ai.model,
      encryptedApiKey: ai.encryptedApiKey
    });
    ensureLegacyProviderProfile(imageProviderSettings, savedImageProvider, {
      baseUrl: ai.imageBaseUrl,
      model: ai.imageModel,
      encryptedApiKey: ai.encryptedImageApiKey
    });
    const preparedTranslation = prepareTranslationApiProfiles(
      ai,
      providerSettings
    );
    const translationApiProvider = normalizeTranslationApiProvider(
      selection.translationApiProvider || preparedTranslation.provider
    );
    const translationApiProfile =
      preparedTranslation.profiles[translationApiProvider] || {};
    const translationConnectionProfile = translationApiProvider === "custom"
      ? translationApiProfile
      : providerSettings[translationApiProvider] || {};
    const encrypted =
      providerSettings[provider] && providerSettings[provider].encryptedApiKey;
    const encryptedImage =
      imageProviderSettings[imageProvider] &&
      imageProviderSettings[imageProvider].encryptedApiKey;
    const providerProfile = providerSettings[provider] || {};
    const imageProviderProfile = imageProviderSettings[imageProvider] || {};

    return {
      ai: {
        ...publicSettings.ai,
        provider,
        baseUrl: providerProfile.baseUrl || publicSettings.ai.baseUrl,
        model: providerProfile.model || publicSettings.ai.model,
        imageProvider,
        imageBaseUrl:
          imageProviderProfile.baseUrl || publicSettings.ai.imageBaseUrl,
        imageModel: imageProviderProfile.model || publicSettings.ai.imageModel,
        apiKey: encrypted ? this.decrypt(encrypted) : "",
        imageApiKey: encryptedImage ? this.decrypt(encryptedImage) : "",
        translationApiProvider,
        translationApiBaseUrl:
          translationConnectionProfile.baseUrl || "",
        translationApiModel: translationApiProfile.model || "",
        translationApiKey: translationConnectionProfile.encryptedApiKey
          ? this.decrypt(translationConnectionProfile.encryptedApiKey)
          : "",
        prompt: publicSettings.prompt,
        prompts: publicSettings.prompts
      }
    };
  }

  saveAiSettings(settings) {
    const current = this.readRaw();
    const currentAi = current.ai || {};
    const provider =
      settings.provider || currentAi.provider || DEFAULT_AI_SETTINGS.provider;
    const imageProvider =
      settings.imageProvider ||
      currentAi.imageProvider ||
      DEFAULT_AI_SETTINGS.imageProvider;
    const providerSettings = normalizeProviderSettings(
      currentAi.providerSettings
    );
    const imageProviderSettings = normalizeProviderSettings(
      currentAi.imageProviderSettings
    );
    ensureLegacyProviderProfile(
      providerSettings,
      currentAi.provider || DEFAULT_AI_SETTINGS.provider,
      {
        baseUrl: currentAi.baseUrl,
        model: currentAi.model,
        encryptedApiKey: currentAi.encryptedApiKey
      }
    );
    ensureLegacyProviderProfile(
      imageProviderSettings,
      currentAi.imageProvider || DEFAULT_AI_SETTINGS.imageProvider,
      {
        baseUrl: currentAi.imageBaseUrl,
        model: currentAi.imageModel,
        encryptedApiKey: currentAi.encryptedImageApiKey
      }
    );
    const preparedTranslation = prepareTranslationApiProfiles(
      currentAi,
      providerSettings
    );
    const translationApiProviderSettings = preparedTranslation.profiles;
    mergeSubmittedProviderProfiles(providerSettings, settings.providerSettings, {
      encrypt: (value) => this.encrypt(value)
    });
    mergeSubmittedProviderProfiles(
      imageProviderSettings,
      settings.imageProviderSettings,
      {
        encrypt: (value) => this.encrypt(value)
      }
    );
    mergeSubmittedProviderProfiles(
      translationApiProviderSettings,
      settings.translationApiProviderSettings,
      {
        encrypt: (value) => this.encrypt(value)
      }
    );
    const translationApiProvider = normalizeTranslationApiProvider(
      settings.translationApiProvider || preparedTranslation.provider
    );
    const currentTranslationApiProfile =
      translationApiProviderSettings[translationApiProvider] || {};
    const currentTranslationConnectionProfile =
      translationApiProvider === "custom"
        ? currentTranslationApiProfile
        : providerSettings[translationApiProvider] || {};
    const translationApiKey =
      typeof settings.translationApiKey === "string" &&
      settings.translationApiKey
        ? settings.translationApiKey
        : this.decrypt(currentTranslationConnectionProfile.encryptedApiKey);
    const encryptedTranslationApiKey = translationApiKey
      ? this.encrypt(translationApiKey)
      : "";
    const translationApiBaseUrl = String(
      settings.translationApiBaseUrl ||
        currentTranslationConnectionProfile.baseUrl ||
        ""
    ).trim();
    const translationApiModel = String(
      settings.translationApiModel ||
        currentTranslationApiProfile.model ||
        ""
    ).trim();

    translationApiProviderSettings[translationApiProvider] = {
      ...currentTranslationApiProfile,
      baseUrl:
        translationApiProvider === "custom"
          ? translationApiBaseUrl
          : String(currentTranslationApiProfile.baseUrl || ""),
      model: translationApiModel,
      models: normalizeModelOptions(currentTranslationApiProfile.models),
      encryptedApiKey:
        translationApiProvider === "custom"
          ? encryptedTranslationApiKey
          : String(currentTranslationApiProfile.encryptedApiKey || "")
    };

    if (translationApiProvider !== "custom") {
      providerSettings[translationApiProvider] = {
        ...currentTranslationConnectionProfile,
        baseUrl: translationApiBaseUrl,
        model: String(currentTranslationConnectionProfile.model || ""),
        models: normalizeModelOptions(currentTranslationConnectionProfile.models),
        encryptedApiKey: encryptedTranslationApiKey
      };
    }
    const currentProviderProfile = providerSettings[provider] || {};
    const currentImageProviderProfile =
      imageProviderSettings[imageProvider] || {};
    const apiKey =
      typeof settings.apiKey === "string" && settings.apiKey
        ? settings.apiKey
        : this.decrypt(currentProviderProfile.encryptedApiKey);
    const imageApiKey =
      typeof settings.imageApiKey === "string" && settings.imageApiKey
        ? settings.imageApiKey
        : this.decrypt(currentImageProviderProfile.encryptedApiKey);
    const encryptedApiKey = apiKey ? this.encrypt(apiKey) : "";
    const encryptedImageApiKey = imageApiKey ? this.encrypt(imageApiKey) : "";
    const baseUrl = settings.baseUrl || DEFAULT_AI_SETTINGS.baseUrl;
    const model = settings.model || "";
    const imageBaseUrl =
      settings.imageBaseUrl || DEFAULT_AI_SETTINGS.imageBaseUrl;
    const imageModel = settings.imageModel || "";
    providerSettings[provider] = {
      ...currentProviderProfile,
      baseUrl,
      model,
      models: normalizeModelOptions(currentProviderProfile.models),
      encryptedApiKey
    };
    imageProviderSettings[imageProvider] = {
      ...currentImageProviderProfile,
      baseUrl: imageBaseUrl,
      model: imageModel,
      models: normalizeModelOptions(currentImageProviderProfile.models),
      encryptedApiKey: encryptedImageApiKey
    };
    const whisperLanguage =
      Object.prototype.hasOwnProperty.call(settings, "whisperLanguage") &&
      typeof settings.whisperLanguage === "string"
        ? normalizeWhisperLanguage(settings.whisperLanguage)
        : DEFAULT_AI_SETTINGS.whisperLanguage;
    const whisperModelPath = normalizeWhisperModelPath(
      settings.whisperModelPath || DEFAULT_AI_SETTINGS.whisperModelPath
    );
    const videoTranscriptionEngine = normalizeVideoTranscriptionEngine(
      settings.videoTranscriptionEngine ||
        DEFAULT_AI_SETTINGS.videoTranscriptionEngine
    );
    const senseVoiceLanguage =
      Object.prototype.hasOwnProperty.call(settings, "senseVoiceLanguage") &&
      typeof settings.senseVoiceLanguage === "string"
        ? normalizeSenseVoiceLanguage(settings.senseVoiceLanguage)
        : DEFAULT_AI_SETTINGS.senseVoiceLanguage;
    const payload = {
      ...current,
      ai: {
        provider,
        baseUrl,
        model,
        providerSettings,
        finalAiAnalysisEnabled:
          settings.finalAiAnalysisEnabled !== false,
        commentCollectionEnabled:
          settings.commentCollectionEnabled !== false,
        commentCollectionSpeed: normalizeCommentCollectionSpeed(
          settings.commentCollectionSpeed ||
            (current.ai && current.ai.commentCollectionSpeed) ||
            DEFAULT_AI_SETTINGS.commentCollectionSpeed
        ),
        imageRecognitionEnabled: Boolean(settings.imageRecognitionEnabled),
        imageProvider,
        imageBaseUrl,
        imageModel,
        imageProviderSettings,
        videoTranscriptionEnabled: Boolean(settings.videoTranscriptionEnabled),
        videoTranscriptionEngine,
        bilibiliTranscriptExportDirectory: String(
          Object.prototype.hasOwnProperty.call(
            settings,
            "bilibiliTranscriptExportDirectory"
          )
            ? settings.bilibiliTranscriptExportDirectory || ""
            : currentAi.bilibiliTranscriptExportDirectory || ""
        ).trim(),
        senseVoicePythonPath:
          settings.senseVoicePythonPath ||
          DEFAULT_AI_SETTINGS.senseVoicePythonPath,
        senseVoiceModelPath:
          settings.senseVoiceModelPath ||
          DEFAULT_AI_SETTINGS.senseVoiceModelPath,
        senseVoiceLanguage,
        senseVoiceDevice:
          settings.senseVoiceDevice || DEFAULT_AI_SETTINGS.senseVoiceDevice,
        whisperPythonPath:
          settings.whisperPythonPath || DEFAULT_AI_SETTINGS.whisperPythonPath,
        whisperModelPath,
        whisperLanguage,
        translationEnabled: Boolean(settings.translationEnabled),
        translationProvider: normalizeTranslationProvider(
          settings.translationProvider ||
            currentAi.translationProvider ||
            DEFAULT_AI_SETTINGS.translationProvider
        ),
        translationPythonPath: String(
          settings.translationPythonPath ||
            DEFAULT_AI_SETTINGS.translationPythonPath
        ).trim(),
        translationLocalModel: String(
          settings.translationLocalModel ||
            DEFAULT_AI_SETTINGS.translationLocalModel
        ).trim(),
        translationApiProvider,
        translationApiProviderSettings,
        translationApiBaseUrl,
        translationApiModel,
        translationRequestTimeoutMs: normalizePositiveInteger(
          settings.translationRequestTimeoutMs,
          DEFAULT_AI_SETTINGS.translationRequestTimeoutMs
        ),
        translationMaxRetries: normalizeNonNegativeInteger(
          settings.translationMaxRetries,
          DEFAULT_AI_SETTINGS.translationMaxRetries
        ),
        translationMaxOutputTokens: normalizePositiveInteger(
          settings.translationMaxOutputTokens,
          DEFAULT_AI_SETTINGS.translationMaxOutputTokens
        ),
        temperature: Number(
          settings.temperature ?? DEFAULT_AI_SETTINGS.temperature
        ),
        maxOutputTokens: normalizeMaxOutputTokens(settings.maxOutputTokens),
        requestTimeoutMs: Number(
          settings.requestTimeoutMs || DEFAULT_AI_SETTINGS.requestTimeoutMs
        ),
        imageRequestTimeoutMs: Number(
          settings.imageRequestTimeoutMs ||
            DEFAULT_AI_SETTINGS.imageRequestTimeoutMs
        ),
        imageMaxRetries: Number(
          settings.imageMaxRetries || DEFAULT_AI_SETTINGS.imageMaxRetries
        ),
        whisperTimeoutMs: Number(
          settings.whisperTimeoutMs || DEFAULT_AI_SETTINGS.whisperTimeoutMs
        ),
        whisperMaxRetries: Number(
          settings.whisperMaxRetries || DEFAULT_AI_SETTINGS.whisperMaxRetries
        ),
        senseVoiceTimeoutMs: Number(
          settings.senseVoiceTimeoutMs ||
            DEFAULT_AI_SETTINGS.senseVoiceTimeoutMs
        ),
        senseVoiceMaxRetries: Number(
          settings.senseVoiceMaxRetries ||
            DEFAULT_AI_SETTINGS.senseVoiceMaxRetries
        ),
        encryptedApiKey,
        encryptedImageApiKey,
        encryptedTranslationApiKey
      }
    };

    this.atomicWrite(payload);

    return this.read();
  }

  getPromptSettings(platform = "xiaohongshu") {
    const selectedPlatform = normalizePromptPlatform(platform);

    return this.read().prompts[selectedPlatform];
  }

  savePromptSettings(promptSettings, platform = "") {
    const current = this.readRaw();
    const selectedPlatform = normalizePromptPlatform(
      platform || promptSettings.platform
    );
    const defaultPrompt = getDefaultPromptSettings(selectedPlatform);
    const systemPrompt =
      typeof promptSettings.systemPrompt === "string"
        ? promptSettings.systemPrompt.trim()
        : "";
    const reportInstructions =
      typeof promptSettings.reportInstructions === "string"
        ? promptSettings.reportInstructions.trim()
        : "";
    const prompts = createStoredPromptProfiles(current);
    const payload = {
      ...current,
      prompts: {
        ...prompts,
        [selectedPlatform]: {
          systemPrompt: systemPrompt || defaultPrompt.systemPrompt,
          reportInstructions:
            reportInstructions || defaultPrompt.reportInstructions
        }
      }
    };

    delete payload.prompt;
    this.atomicWrite(payload);

    return this.getPromptSettings(selectedPlatform);
  }

  resetPromptSettings(platform = "xiaohongshu") {
    const current = this.readRaw();
    const selectedPlatform = normalizePromptPlatform(platform);
    const prompts = createStoredPromptProfiles(current);
    const next = {
      ...current,
      prompts
    };

    delete next.prompts[selectedPlatform];
    delete next.prompt;

    if (!Object.keys(next.prompts).length) {
      delete next.prompts;
    }

    this.atomicWrite(next);

    return this.getPromptSettings(selectedPlatform);
  }

  readRaw() {
    if (!fs.existsSync(this.filePath)) {
      return {};
    }

    return JSON.parse(fs.readFileSync(this.filePath, "utf8"));
  }

  encrypt(value) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("Electron safeStorage encryption is not available.");
    }

    return safeStorage.encryptString(value).toString("base64");
  }

  decrypt(value) {
    if (!value) {
      return "";
    }

    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("Electron safeStorage encryption is not available.");
    }

    return safeStorage.decryptString(Buffer.from(value, "base64"));
  }

  atomicWrite(payload) {
    fs.mkdirSync(path.dirname(this.filePath), {
      recursive: true
    });

    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2));
    fs.renameSync(tempPath, this.filePath);
  }
}

function normalizeMaxOutputTokens(value) {
  const numeric = Number(value || 0);

  if (!Number.isFinite(numeric) || numeric <= 0 || numeric === 4000) {
    return DEFAULT_AI_SETTINGS.maxOutputTokens;
  }

  return numeric;
}

function createPublicPromptProfiles(raw, defaultPrompts = getDefaultPromptProfiles()) {
  const stored = createStoredPromptProfiles(raw);

  return Object.keys(defaultPrompts).reduce((profiles, platform) => {
    const saved = stored[platform] || {};
    const defaults = defaultPrompts[platform];

    profiles[platform] = {
      systemPrompt: saved.systemPrompt || defaults.systemPrompt,
      reportInstructions:
        saved.reportInstructions || defaults.reportInstructions,
      isDefault: !saved.systemPrompt && !saved.reportInstructions,
      platform
    };

    return profiles;
  }, {});
}

function createStoredPromptProfiles(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const savedProfiles =
    source.prompts && typeof source.prompts === "object" &&
    !Array.isArray(source.prompts)
      ? source.prompts
      : {};
  const profiles = {};

  for (const platform of ["xiaohongshu", "bilibili"]) {
    const profile = savedProfiles[platform];

    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      continue;
    }

    const systemPrompt = String(profile.systemPrompt || "").trim();
    const reportInstructions = String(profile.reportInstructions || "").trim();

    if (systemPrompt || reportInstructions) {
      profiles[platform] = {
        systemPrompt,
        reportInstructions
      };
    }
  }

  const legacyPrompt = source.prompt;

  if (
    !profiles.xiaohongshu &&
    legacyPrompt &&
    typeof legacyPrompt === "object" &&
    !Array.isArray(legacyPrompt)
  ) {
    const systemPrompt = String(legacyPrompt.systemPrompt || "").trim();
    const reportInstructions = String(
      legacyPrompt.reportInstructions || ""
    ).trim();

    if (systemPrompt || reportInstructions) {
      profiles.xiaohongshu = {
        systemPrompt,
        reportInstructions
      };
    }
  }

  return profiles;
}

function normalizeTranslationProvider(value) {
  return value === "openai_compatible"
    ? "openai_compatible"
    : "local_qwen";
}

function normalizeTranslationApiProvider(value) {
  const provider = String(value || "").trim().toLowerCase();
  return ["deepseek", "qwen", "openai", "custom"].includes(provider)
    ? provider
    : DEFAULT_AI_SETTINGS.translationApiProvider;
}

function prepareTranslationApiProfiles(ai, providerSettings) {
  const source = ai && typeof ai === "object" ? ai : {};
  const hasExplicitProvider = ["deepseek", "qwen", "openai", "custom"]
    .includes(String(source.translationApiProvider || "").toLowerCase());
  const hasLegacyProfile = Boolean(
    source.translationApiBaseUrl ||
      source.translationApiModel ||
      source.encryptedTranslationApiKey
  );
  const provider = hasExplicitProvider
    ? normalizeTranslationApiProvider(source.translationApiProvider)
    : hasLegacyProfile
      ? "custom"
      : DEFAULT_AI_SETTINGS.translationApiProvider;
  const profiles = normalizeProviderSettings(
    source.translationApiProviderSettings
  );
  const existing = profiles[provider] || {};

  profiles[provider] = {
    ...existing,
    baseUrl:
      provider === "custom"
        ? String(existing.baseUrl || source.translationApiBaseUrl || "")
        : String(existing.baseUrl || ""),
    model: String(existing.model || source.translationApiModel || ""),
    models: normalizeModelOptions(existing.models),
    encryptedApiKey:
      provider === "custom"
        ? String(
            existing.encryptedApiKey ||
              source.encryptedTranslationApiKey ||
              ""
          )
        : String(existing.encryptedApiKey || "")
  };

  if (provider !== "custom") {
    const connectionProfile = providerSettings[provider] || {};
    providerSettings[provider] = {
      ...connectionProfile,
      baseUrl: String(
        connectionProfile.baseUrl || source.translationApiBaseUrl || ""
      ),
      model: String(connectionProfile.model || ""),
      models: normalizeModelOptions(connectionProfile.models),
      encryptedApiKey: String(
        connectionProfile.encryptedApiKey ||
          source.encryptedTranslationApiKey ||
          ""
      )
    };
  }

  return { provider, profiles };
}

function normalizePositiveInteger(value, fallback) {
  const numeric = Math.floor(Number(value));
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

function normalizeNonNegativeInteger(value, fallback) {
  const numeric = Math.floor(Number(value));
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : fallback;
}

function normalizeProviderSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.entries(value).reduce((profiles, [provider, profile]) => {
    if (!provider || !profile || typeof profile !== "object") {
      return profiles;
    }

    profiles[provider] = {
      baseUrl: String(profile.baseUrl || ""),
      model: String(profile.model || ""),
      models: normalizeModelOptions(profile.models),
      encryptedApiKey: String(profile.encryptedApiKey || "")
    };

    return profiles;
  }, {});
}

function ensureLegacyProviderProfile(profiles, provider, profile) {
  if (!provider || profiles[provider]) {
    return;
  }

  if (!profile.baseUrl && !profile.model && !profile.encryptedApiKey) {
    return;
  }

  profiles[provider] = {
    baseUrl: String(profile.baseUrl || ""),
    model: String(profile.model || ""),
    models: normalizeModelOptions(profile.models),
    encryptedApiKey: String(profile.encryptedApiKey || "")
  };
}

function createPublicProviderSettings(profiles) {
  return Object.entries(profiles).reduce(
    (publicProfiles, [provider, profile]) => {
      publicProfiles[provider] = {
        baseUrl: profile.baseUrl || "",
        model: profile.model || "",
        models: normalizeModelOptions(profile.models),
        apiKeyConfigured: Boolean(profile.encryptedApiKey)
      };

      return publicProfiles;
    },
    {}
  );
}

function mergeSubmittedProviderProfiles(profiles, submittedProfiles, options) {
  if (
    !submittedProfiles ||
    typeof submittedProfiles !== "object" ||
    Array.isArray(submittedProfiles)
  ) {
    return;
  }

  for (const [provider, submittedProfile] of Object.entries(
    submittedProfiles
  )) {
    if (!provider || !submittedProfile || typeof submittedProfile !== "object") {
      continue;
    }

    const existing = profiles[provider] || {};
    const nextProfile = {
      ...existing,
      baseUrl: String(submittedProfile.baseUrl ?? existing.baseUrl ?? ""),
      model: String(submittedProfile.model ?? existing.model ?? ""),
      models: Object.prototype.hasOwnProperty.call(submittedProfile, "models")
        ? normalizeModelOptions(submittedProfile.models)
        : normalizeModelOptions(existing.models)
    };

    nextProfile.encryptedApiKey = submittedProfile.apiKey
      ? options.encrypt(String(submittedProfile.apiKey))
      : String(existing.encryptedApiKey || "");
    profiles[provider] = nextProfile;
  }
}

function normalizeModelOptions(models) {
  const seen = new Set();

  return (Array.isArray(models) ? models : []).reduce((options, model) => {
    const id = getModelId(model).trim();

    if (!id || seen.has(id)) {
      return options;
    }

    seen.add(id);
    options.push(id);

    return options;
  }, []);
}

function getModelId(model) {
  if (!model) {
    return "";
  }

  if (typeof model === "string") {
    return model.replace(/^models\//, "");
  }

  return String(model.id || model.name || model.model || "").replace(
    /^models\//,
    ""
  );
}

function normalizeCommentCollectionSpeed(value) {
  return Object.prototype.hasOwnProperty.call(
    COMMENT_COLLECTION_SPEED_PROFILES,
    value
  )
    ? value
    : DEFAULT_AI_SETTINGS.commentCollectionSpeed;
}

function normalizeWhisperLanguage(value) {
  const language = String(value || "").trim().toLowerCase();

  return language === "auto" ? "" : language;
}

function normalizeSenseVoiceLanguage(value) {
  const language = String(value || "").trim().toLowerCase();
  const supported = new Set(["", "zh", "en", "yue", "ja", "ko", "nospeech"]);

  if (language === "auto") {
    return "";
  }

  return supported.has(language) ? language : DEFAULT_AI_SETTINGS.senseVoiceLanguage;
}

function normalizeVideoTranscriptionEngine(value) {
  return value === "whisper" ? "whisper" : "sensevoice";
}

function normalizeWhisperModelPath(value) {
  const modelPath = String(value || "").trim();
  const aliases = {
    "mlx-community/whisper-tiny": "mlx-community/whisper-tiny-mlx",
    "mlx-community/whisper-base": "mlx-community/whisper-base-mlx",
    "mlx-community/whisper-small": "mlx-community/whisper-small-mlx",
    "mlx-community/whisper-medium": "mlx-community/whisper-medium-mlx",
    "mlx-community/whisper-large-v3": "mlx-community/whisper-large-v3-mlx"
  };

  return aliases[modelPath] || modelPath;
}

module.exports = {
  SettingsStore,
  createPublicPromptProfiles,
  createStoredPromptProfiles
};
