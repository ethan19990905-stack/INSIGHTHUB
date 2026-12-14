const assert = require("assert");
const fs = require("fs");
const { Readable } = require("stream");
const {
  createStableKey,
  isHashtagOnly,
  normalizeEvidenceText,
  normalizeWhitespace
} = require("../src/extraction/text-normalizer");
const {
  deduplicateComments
} = require("../src/extraction/deduplicator");
const { buildEvidence } = require("../src/extraction/evidence-builder");
const {
  normalizeComments,
  shouldStopCommentLoop
} = require("../src/extraction/comment-collector");
const {
  extractAuthorContent
} = require("../src/extraction/xiaohongshu-note-parser");
const {
  normalizeBilibiliMediaCandidates
} = require("../src/extraction/bilibili-media-parser");
const {
  tryParseStructuredReport
} = require("../src/ai/report-parser");
const {
  createReportUserPrompt,
  createSystemPrompt,
  getDefaultPromptProfiles
} = require("../src/ai/prompts");
const {
  createBilibiliEvidencePackage,
  createBilibiliManualAiText,
  createManualAiText,
  createEvidencePackage
} = require("../src/ai/report-generator");
const {
  SettingsStore,
  createPublicPromptProfiles,
  createStoredPromptProfiles
} = require("../src/main/settings-store");
const {
  createAiProvider,
  selectPreferredTextModel
} = require("../src/ai/ai-provider");
const { GeminiProvider } = require("../src/ai/gemini-provider");
const {
  imageAnalysisToText,
  normalizeImageAnalysis,
  parseImageAnalysisContent,
  parseJson,
  selectPreferredImageModel
} = require("../src/ai/image-recognition-service");
const {
  normalizeTranscription,
  parseWhisperProgressLine
} = require("../src/video/whisper-mlx-service");
const { SenseVoiceService } = require("../src/video/sensevoice-service");
const {
  BrowserAgent,
  createCommentReturnToTopScript,
  createCommentScrollScript,
  createCommentScrollSnapshotScript,
  getMaterializedExtension,
  hasCommentScrollProgress,
  isLikelyImageViewerTransition,
  parseMediaProbeHeaders,
  sanitizeMediaToolError,
  selectBestVideoCandidate,
  selectBestVideoUrl
} = require("../src/main/browser-agent");
const {
  AnalysisController,
  cleanupStaleAudioCacheDirectories,
  createMediaPageKey,
  createPublicMediaCandidates,
  formatVideoTranscriptionProgress,
  isSafeImageTempPath,
  isSafeVideoTempPath
} = require("../src/main/analysis-controller");
const {
  BilibiliDownloadController,
  isMp4CompatibleAudioCandidate,
  isSafeBilibiliTempPath,
  resolveDownloadSelection
} = require("../src/main/bilibili-download-controller");
const {
  clearAnalysisSessionFiles,
  sumPathBytes
} = require("../src/main/cache-service");
const {
  BrowsingHistoryStore
} = require("../src/main/browsing-history-store");
const {
  getBrowserHistoryDirectionForSwipe,
  getBrowserNavigationState,
  navigateBrowserHistory,
  navigateBrowserHistoryForSwipe,
  reloadBrowserPage
} = require("../src/main/browser-navigation");
const {
  extractUrlCandidate,
  isSafeHttpUrl,
  normalizeHttpUrl
} = require("../src/main/url-utils");
const {
  createTrackpadSwipeDetector
} = require("../browser-preload");
const {
  createFinalReportPlainText,
  createFullReportText,
  exportBilibiliTranscriptWord,
  markdownToPlainText
} = require("../src/main/export-service");
const {
  createTranscriptDocumentXml
} = require("../src/main/docx-builder");
const {
  CatCatchBridge,
  isUsefulMedia,
  isUsefulXiaohongshuMedia,
  normalizeCatCatchItem,
  videoCandidateScore
} = require("../src/main/cat-catch-bridge");
const {
  ANALYSIS_STEPS,
  DEFAULT_AI_SETTINGS,
  STEP_STATES
} = require("../src/shared/constants");
const { createAnalysisSession } = require("../src/shared/schemas");
const {
  getAnalysisStatusPresentation
} = require("../src/shared/analysis-status");
const os = require("os");
const path = require("path");

function testNormalization() {
  assert.strictEqual(normalizeWhitespace(" A  \n\n\n B "), "A\n\nB");
  assert.strictEqual(normalizeEvidenceText(" A  \n\n\n B "), "A\nB");
  assert.strictEqual(isHashtagOnly("#旅行 #攻略"), true);
  assert.strictEqual(isHashtagOnly("#旅行 正文"), false);
  assert.strictEqual(createStableKey([" A ", "b"]), "a|b");
}

function testTranslationProgressStepPlacement() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );
  const videoPosition = html.indexOf('data-step="video"');
  const audioPosition = html.indexOf('data-step="audio"');
  const translationPosition = html.indexOf('data-step="translation" hidden');
  const imagesPosition = html.indexOf('data-step="images"');

  assert.ok(audioPosition >= 0);
  assert.ok(videoPosition > audioPosition);
  assert.ok(videoPosition >= 0);
  assert.ok(translationPosition > videoPosition);
  assert.ok(imagesPosition > translationPosition);
  assert.strictEqual(
    ANALYSIS_STEPS.indexOf("video"),
    ANALYSIS_STEPS.indexOf("audio") + 1
  );
  assert.strictEqual(
    ANALYSIS_STEPS.indexOf("translation"),
    ANALYSIS_STEPS.indexOf("video") + 1
  );
  assert.ok(
    renderer.includes(
      "translationProgressRow.hidden = !translationEnabledInput.checked"
    )
  );
}

function testBrowserUrlNormalization() {
  assert.strictEqual(
    normalizeHttpUrl("example.com/path"),
    "https://example.com/path"
  );
  assert.strictEqual(
    extractUrlCandidate("分享内容 https://example.com/note。"),
    "https://example.com/note"
  );
  assert.strictEqual(
    normalizeHttpUrl("分享内容 https://example.com/note。"),
    "https://example.com/note"
  );
  assert.strictEqual(isSafeHttpUrl("https://example.com"), true);
  assert.strictEqual(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.strictEqual(isSafeHttpUrl("file:///tmp/example"), false);
  assert.throws(() => normalizeHttpUrl(""), /请输入网页地址/);
}

function testMediaPageKeyKeepsCacheOnSameVideo() {
  assert.strictEqual(
    createMediaPageKey(
      "https://www.bilibili.com/video/BV1ABC?p=2&spm_id_from=333.1"
    ),
    createMediaPageKey(
      "https://www.bilibili.com/video/BV1ABC?p=2&vd_source=tracking"
    )
  );
  assert.notStrictEqual(
    createMediaPageKey("https://www.bilibili.com/video/BV1ABC?p=1"),
    createMediaPageKey("https://www.bilibili.com/video/BV1ABC?p=2")
  );
  assert.strictEqual(
    createMediaPageKey(
      "https://www.xiaohongshu.com/explore/abc123?xsec_token=secret"
    ),
    createMediaPageKey("https://www.xiaohongshu.com/explore/abc123#comments")
  );
}

function testCommentDeduplication() {
  const comments = deduplicateComments([
    {
      id: "1",
      author: "甲",
      text: "一样",
      parentId: null,
      extractionOrder: 0
    },
    {
      id: "1",
      author: "甲",
      text: "一样",
      parentId: null,
      extractionOrder: 0
    },
    {
      id: "2",
      author: "乙",
      text: "一样",
      parentId: null,
      extractionOrder: 1
    }
  ]);

  assert.strictEqual(comments.length, 2);
}

function testGeneratedCommentIdsDoNotDestabilizeDeduplication() {
  const comments = deduplicateComments(
    normalizeComments([
      {
        id: "comment-1",
        author: "甲",
        text: "一样",
        parentId: null,
        extractionOrder: 0
      },
      {
        id: "comment-7",
        author: "甲",
        text: "一样",
        parentId: null,
        extractionOrder: 6
      }
    ])
  );

  assert.strictEqual(comments.length, 1);
}

function testCommentCollectionDefaultsEnabled() {
  assert.strictEqual(DEFAULT_AI_SETTINGS.commentCollectionEnabled, true);
}

function testFinalAiAnalysisDefaultsEnabled() {
  assert.strictEqual(DEFAULT_AI_SETTINGS.finalAiAnalysisEnabled, true);
}

function testDefaultPromptIncludesVideoTranscripts() {
  const systemPrompt = createSystemPrompt();
  const reportPrompt = createReportUserPrompt(
    {
      author: {
        title: "",
        body: "",
        images: [],
        videos: []
      },
      source: {},
      imageEvidence: [],
      videoEvidence: [],
      commentEvidence: [],
      evidence: []
    }
  );

  assert.ok(systemPrompt.includes("视频内容中提取的文字"));
  assert.ok(reportPrompt.includes("视频内容中提取的文字"));
  assert.ok(reportPrompt.includes("是否遗漏了视频内容"));
}

function testBilibiliPromptIsIndependentAndActionable() {
  const profiles = getDefaultPromptProfiles();
  const systemPrompt = createSystemPrompt({}, "bilibili");
  const reportPrompt = createReportUserPrompt(
    {
      source: { title: "测试视频" },
      videoEvidence: []
    },
    {},
    "bilibili"
  );

  assert.notStrictEqual(
    profiles.xiaohongshu.systemPrompt,
    profiles.bilibili.systemPrompt
  );
  assert.ok(systemPrompt.includes("文字版思维导图"));
  assert.ok(systemPrompt.includes("操作流程"));
  assert.ok(reportPrompt.includes('"mindMap"'));
  assert.ok(reportPrompt.includes('"workflows"'));
  assert.ok(reportPrompt.includes('"verification"'));
  assert.ok(reportPrompt.includes("不得用 AI 推测填补"));
  assert.ok(reportPrompt.includes("<video_data>"));
}

function testLegacyPromptMigratesOnlyToXiaohongshu() {
  const raw = {
    prompt: {
      systemPrompt: "旧小红书系统提示词",
      reportInstructions: "旧小红书分析指令"
    }
  };
  const stored = createStoredPromptProfiles(raw);
  const profiles = createPublicPromptProfiles(raw);

  assert.strictEqual(
    stored.xiaohongshu.systemPrompt,
    "旧小红书系统提示词"
  );
  assert.strictEqual(stored.bilibili, undefined);
  assert.strictEqual(profiles.xiaohongshu.isDefault, false);
  assert.strictEqual(profiles.bilibili.isDefault, true);
  assert.ok(profiles.bilibili.systemPrompt.includes("文字版思维导图"));
}

function testSettingsStoreSavesAndResetsPromptsPerPlatform() {
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-prompt-test-")
  );
  const store = Object.create(SettingsStore.prototype);
  store.filePath = path.join(tempRoot, "settings.json");

  try {
    store.atomicWrite({
      prompt: {
        systemPrompt: "保留的小红书系统提示词",
        reportInstructions: "保留的小红书分析指令"
      }
    });
    store.savePromptSettings(
      {
        systemPrompt: "自定义 Bilibili 系统提示词",
        reportInstructions: "自定义 Bilibili 分析指令"
      },
      "bilibili"
    );

    let settings = store.read();
    assert.strictEqual(
      settings.prompts.xiaohongshu.systemPrompt,
      "保留的小红书系统提示词"
    );
    assert.strictEqual(
      settings.prompts.bilibili.systemPrompt,
      "自定义 Bilibili 系统提示词"
    );

    store.resetPromptSettings("bilibili");
    settings = store.read();
    assert.strictEqual(
      settings.prompts.xiaohongshu.systemPrompt,
      "保留的小红书系统提示词"
    );
    assert.strictEqual(settings.prompts.bilibili.isDefault, true);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function testTranslationApiProfilesMigrateAndReuseProviderCredentials() {
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-translation-settings-test-")
  );
  const store = Object.create(SettingsStore.prototype);
  store.filePath = path.join(tempRoot, "settings.json");
  store.encrypt = (value) => `encrypted:${value}`;
  store.decrypt = (value) => String(value || "").replace(/^encrypted:/, "");

  try {
    store.atomicWrite({
      ai: {
        translationProvider: "openai_compatible",
        translationApiBaseUrl: "https://legacy-translation.example/v1",
        translationApiModel: "legacy-translation-model",
        encryptedTranslationApiKey: "encrypted:legacy-key"
      }
    });

    let settings = store.read();
    assert.strictEqual(settings.ai.translationApiProvider, "custom");
    assert.strictEqual(
      settings.ai.translationApiProviderSettings.custom.baseUrl,
      "https://legacy-translation.example/v1"
    );
    assert.strictEqual(
      settings.ai.translationApiProviderSettings.custom.model,
      "legacy-translation-model"
    );
    assert.strictEqual(
      settings.ai.translationApiProviderSettings.custom.apiKeyConfigured,
      true
    );
    assert.strictEqual(
      store.readWithSecretForProviders({ translationApiProvider: "custom" })
        .ai.translationApiKey,
      "legacy-key"
    );

    store.saveAiSettings({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.com",
      model: "analysis-model",
      providerSettings: {
        qwen: {
          baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
          model: "analysis-qwen-model",
          apiKey: "shared-qwen-key"
        }
      },
      translationEnabled: true,
      translationProvider: "openai_compatible",
      translationApiProvider: "qwen",
      translationApiProviderSettings: {
        qwen: {
          model: "translation-qwen-model"
        }
      },
      translationApiBaseUrl:
        "https://dashscope.aliyuncs.com/compatible-mode/v1",
      translationApiModel: "translation-qwen-model",
      bilibiliTranscriptExportDirectory: "/tmp/insighthub-word-exports"
    });

    settings = store.read();
    assert.strictEqual(settings.ai.translationApiProvider, "qwen");
    assert.strictEqual(
      settings.ai.translationApiProviderSettings.qwen.model,
      "translation-qwen-model"
    );
    assert.strictEqual(
      settings.ai.providerSettings.qwen.model,
      "analysis-qwen-model"
    );
    assert.strictEqual(
      settings.ai.translationApiKeyConfigured,
      true
    );
    assert.strictEqual(
      store.readWithSecretForProviders({ translationApiProvider: "qwen" })
        .ai.translationApiKey,
      "shared-qwen-key"
    );
    assert.strictEqual(
      settings.ai.bilibiliTranscriptExportDirectory,
      "/tmp/insighthub-word-exports"
    );
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function createMockElement(text, attributes) {
  return {
    innerText: text || "",
    textContent: text || "",
    getAttribute: (name) => (attributes && attributes[name]) || "",
    getBoundingClientRect: () => ({
      width: 100,
      height: 24
    })
  };
}

function withMockPage(selectorMap, windowState, callback) {
  const previousDocument = global.document;
  const previousWindow = global.window;

  global.document = {
    title: windowState.title || "",
    querySelector: (selector) => {
      const matches = selectorMap[selector] || [];

      return matches[0] || null;
    },
    querySelectorAll: (selector) => selectorMap[selector] || []
  };
  global.window = {
    ...windowState,
    location: {
      href: windowState.href || "https://www.xiaohongshu.com/explore/mock"
    },
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      opacity: "1"
    })
  };

  try {
    return callback();
  } finally {
    global.document = previousDocument;
    global.window = previousWindow;
  }
}

function testAuthorExtractionPrefersVisibleNoteAuthor() {
  const result = withMockPage(
    {
      ".author-wrapper .username": [createMockElement("李晨浩")],
      'meta[name="author"]': [
        createMockElement("", {
          content: "富富的生命力"
        })
      ],
      'meta[property="og:title"]': [
        createMockElement("", {
          content: "手腕疼没球速？一分钟教你网球鞭打发力 - 小红书"
        })
      ],
      'meta[property="og:description"]': [
        createMockElement("", {
          content: "#好视频扶持计划 #HOWTO #网球 @HOWTO薯"
        })
      ]
    },
    {
      title: "小红书",
      __INITIAL_STATE__: {
        note: {
          nickname: "富富的生命力"
        }
      }
    },
    () => extractAuthorContent()
  );

  assert.strictEqual(result.author, "李晨浩");
}

function testEvidenceIds() {
  const evidence = buildEvidence({
    source: {
      authorText: "作者正文"
    },
    images: [
      {
        id: "image-1",
        ocrText: "图片文字"
      }
    ],
    videos: [
      {
        id: "video-1",
        transcriptionText: "视频字幕"
      }
    ],
    comments: [
      {
        id: "comment-1",
        text: "评论文字"
      },
      {
        id: "reply-1",
        parentId: "comment-1",
        text: "回复文字"
      }
    ]
  });

  assert.deepStrictEqual(
    evidence.map((item) => item.id),
    ["AUTHOR-1", "IMAGE-1", "VIDEO-1", "COMMENT-1", "REPLY-1"]
  );
}

function testVideoSegmentEvidenceKeepsTimestamps() {
  const evidence = buildEvidence({
    source: { authorText: "" },
    images: [],
    videos: [
      {
        id: "video-1",
        transcriptionText: "准备工具开始操作",
        transcription: {
          segments: [
            { start: 5, end: 8.4, text: "准备工具" },
            { start: 65, end: 72, text: "开始操作" }
          ]
        }
      }
    ],
    comments: []
  });

  assert.deepStrictEqual(
    evidence.map((item) => item.id),
    ["VIDEO-1-SEGMENT-001", "VIDEO-1-SEGMENT-002"]
  );
  assert.strictEqual(evidence[0].timestamp, "0:05-0:08");
  assert.strictEqual(evidence[1].timestamp, "1:05-1:12");
}

function testManualAiTextIncludesSourceCategories() {
  const text = createManualAiText({
    source: {
      url: "https://example.com",
      title: "标题",
      author: "作者",
      authorText: "正文内容"
    },
    images: [
      {
        index: 0,
        ocrStatus: "completed",
        ocrText: "图片文字"
      }
    ],
    videos: [
      {
        index: 0,
        transcriptionStatus: "completed",
        transcriptionText: "视频转写"
      }
    ],
    comments: [
      {
        id: "comment-1",
        author: "评论者",
        text: "评论内容"
      }
    ],
    evidence: [
      {
        id: "AUTHOR-1",
        type: "author_text",
        text: "正文内容"
      }
    ]
  });

  assert.ok(text.includes("## 作者正文"));
  assert.ok(text.includes("正文内容"));
  assert.ok(text.includes("## 图片 OCR"));
  assert.ok(text.includes("图片文字"));
  assert.ok(text.includes("## 视频转写"));
  assert.ok(text.includes("视频转写"));
  assert.ok(text.includes("## 评论"));
  assert.ok(text.includes("评论内容"));
  assert.ok(text.includes("## 证据索引"));
}

function testReportParsingFallback() {
  const parsed = tryParseStructuredReport("plain markdown");

  assert.strictEqual(parsed.structured, null);
  assert.ok(parsed.warning);

  const structured = tryParseStructuredReport(
    JSON.stringify({
      summary: "摘要",
      authorClaims: [],
      imageFindings: [],
      commentThemes: [],
      credibility: { assessment: "有限" },
      disputes: [],
      conclusion: "结论",
      limitations: []
    })
  );

  assert.ok(structured.structured);
  assert.ok(structured.markdown.includes("内容概览"));
}

function testBilibiliStructuredReportRendersMindMapAndWorkflow() {
  const parsed = tryParseStructuredReport(
    JSON.stringify({
      goal: "完成示例项目",
      successCriteria: [
        { criterion: "生成结果文件", evidenceIds: ["VIDEO-1-SEGMENT-001"] }
      ],
      mindMap: [
        {
          topic: "前置准备",
          children: ["安装工具", "准备输入文件"]
        }
      ],
      prerequisites: [{ item: "示例工具", details: "版本 1.0" }],
      workflows: [
        {
          name: "主流程",
          applicableConditions: ["工具已经安装"],
          steps: [
            {
              step: 1,
              title: "导入文件",
              actions: ["点击导入", "选择输入文件"],
              expectedResult: "文件出现在列表中",
              verification: ["列表显示文件名"],
              evidenceIds: ["VIDEO-1-SEGMENT-002"]
            }
          ]
        }
      ],
      decisionBranches: [],
      commonProblems: [],
      finalChecklist: [{ item: "结果文件已生成" }],
      missingInformation: ["视频未说明失败后的恢复方法"]
    }),
    { platform: "bilibili" }
  );

  assert.ok(parsed.structured);
  assert.ok(parsed.markdown.includes("# 文字版思维导图"));
  assert.ok(parsed.markdown.includes("├── 安装工具"));
  assert.ok(parsed.markdown.includes("### 步骤 1：导入文件"));
  assert.ok(parsed.markdown.includes("VIDEO-1-SEGMENT-002"));
  assert.ok(parsed.markdown.includes("- [ ] 结果文件已生成"));
}

function testBilibiliManualTextIncludesTimestampedTranscript() {
  const text = createBilibiliManualAiText({
    source: {
      platform: "bilibili",
      url: "https://www.bilibili.com/video/BV1test",
      title: "测试视频",
      author: ""
    },
    videos: [
      {
        transcriptionStatus: "completed",
        transcriptionText: "准备工具",
        transcription: {
          segments: [
            { start: 5, end: 8, text: "准备工具" }
          ]
        },
        translation: {
          status: "completed",
          text: "准备好工具。"
        }
      }
    ]
  });

  assert.ok(text.includes("InsightHub Bilibili"));
  assert.ok(text.includes("[0:05-0:08] 准备工具"));
  assert.ok(text.includes("VIDEO-1-SEGMENT-001"));
  assert.ok(text.includes("中文翻译"));
}

function testBilibiliAiPayloadUsesTimestampedSegmentsWithoutTranscriptDuplication() {
  const payload = createBilibiliEvidencePackage({
    source: {
      platform: "bilibili",
      url: "https://www.bilibili.com/video/BV1test",
      title: "测试视频",
      author: "",
      authorText: ""
    },
    videos: [
      {
        transcriptionStatus: "completed",
        transcriptionText: "第一步第二步",
        transcription: {
          language: "zh",
          segments: [
            { start: 0, end: 2, text: "第一步" },
            { start: 2, end: 4, text: "第二步" }
          ]
        }
      }
    ],
    warnings: []
  });

  assert.strictEqual(payload.videos[0].transcriptionText, "");
  assert.strictEqual(payload.videos[0].segments.length, 2);
  assert.strictEqual(
    payload.videos[0].segments[1].evidenceId,
    "VIDEO-1-SEGMENT-002"
  );
  assert.strictEqual(payload.videos[0].segments[1].timestamp, "0:02-0:04");
}

function testTruncatedJsonReportParsingFallback() {
  const parsed = tryParseStructuredReport(
    "{\n  \"summary\": \"摘要\",\n  \"authorClaims\": [],\n  \"imageFindings\": [\n    {\n      \"finding\": \"半截"
  );

  assert.strictEqual(parsed.structured, null);
  assert.ok(parsed.warning.includes("structured JSON"));
  assert.ok(parsed.markdown.includes("AI 报告生成失败"));
  assert.strictEqual(parsed.markdown.includes("\"summary\""), false);
  assert.strictEqual(parsed.markdown.includes("半截"), false);
}

function testStructuredReportObjectDisputesRenderAsText() {
  const parsed = tryParseStructuredReport(
    JSON.stringify({
      summary: "摘要",
      authorClaims: [
        {
          claim: "作者说已经入住",
          evidenceIds: ["AUTHOR-1"]
        }
      ],
      imageFindings: [],
      commentThemes: [],
      credibility: { assessment: "仅基于当前输入" },
      disputes: [
        {
          topic: "天气说法不一致",
          supportingView: "COMMENT-1 说连续下雨",
          opposingView: "COMMENT-2 说白天晴晚上下",
          conditions: ["不同区域可能不同"],
          evidenceIds: ["COMMENT-1", "COMMENT-2"]
        }
      ],
      conclusion: "结论",
      limitations: [
        {
          limitation: "无法确认天气是否覆盖所有区域",
          reason: "输入中没有外部天气数据"
        }
      ]
    })
  );

  assert.ok(parsed.markdown.includes("天气说法不一致"));
  assert.ok(parsed.markdown.includes("COMMENT-1 说连续下雨"));
  assert.ok(parsed.markdown.includes("COMMENT-2 说白天晴晚上下"));
  assert.ok(parsed.markdown.includes("无法确认天气是否覆盖所有区域"));
  assert.ok(!parsed.markdown.includes("[object Object]"));
}

function testAiPayloadIncludesAuthorImages() {
  const payload = createEvidencePackage({
    source: {
      url: "https://example.com",
      title: "标题",
      author: "作者",
      authorText: "正文"
    },
    images: [
      {
        index: 0,
        ocrText: "图片一文字",
        ocrStatus: "completed"
      },
      {
        index: 1,
        ocrText: "",
        ocrStatus: "failed",
        error: "OCR failed"
      }
    ],
    videos: [
      {
        index: 0,
        transcriptionText: "视频里说的具体步骤",
        transcriptionStatus: "completed",
        duration: 12
      }
    ],
    comments: [],
    evidence: []
  });

  assert.strictEqual(payload.author.body, "正文");
  assert.strictEqual(payload.author.images.length, 2);
  assert.strictEqual(payload.author.images[0].ocrText, "图片一文字");
  assert.strictEqual(payload.author.videos.length, 1);
  assert.strictEqual(
    payload.author.videos[0].transcriptionText,
    "视频里说的具体步骤"
  );
}

function testWhisperTranscriptionNormalization() {
  const transcription = normalizeTranscription({
    text: " 你好 ",
    language: "zh",
    segments: [
      {
        start: 0,
        end: 1.2,
        text: " 你好 "
      }
    ]
  });

  assert.strictEqual(transcription.text, "你好");
  assert.strictEqual(transcription.segments[0].text, "你好");
}

function testWhisperProgressLineParsing() {
  const progress = parseWhisperProgressLine(
    'INSIGHTHUB_PROGRESS {"stage":"transcribing","message":"Transcribing video audio","current":50,"total":200,"unit":"frames"}'
  );

  assert.strictEqual(progress.stage, "transcribing");
  assert.strictEqual(progress.current, 50);
  assert.strictEqual(progress.total, 200);
  assert.strictEqual(progress.unit, "frames");
  assert.strictEqual(parseWhisperProgressLine("plain stderr"), null);
}

function testSenseVoiceServiceDefaults() {
  const service = new SenseVoiceService({});

  assert.ok(service.pythonPath.endsWith(".venv-sensevoice/bin/python"));
  assert.ok(
    service.modelPath === "iic/SenseVoiceSmall" ||
      service.modelPath.endsWith(
        "models/modelscope/models/iic--SenseVoiceSmall/snapshots/master"
      )
  );
  assert.strictEqual(service.language, "");
  assert.strictEqual(service.device, "cpu");
}

function testVideoProgressFormatting() {
  assert.strictEqual(
    formatVideoTranscriptionProgress({
      stage: "transcribing",
      current: 25,
      total: 100
    }),
    "Transcribing video audio 25%"
  );
  assert.strictEqual(
    formatVideoTranscriptionProgress({
      stage: "loading_model",
      message: "Loading Whisper MLX model"
    }),
    "Loading Whisper MLX model"
  );
}

function testAnalysisStatusFollowsBilibiliPipeline() {
  const session = createAnalysisSession("bilibili");

  session.progress.status = "downloading_audio";
  session.progress.currentStep = "audio";
  assert.deepStrictEqual(getAnalysisStatusPresentation(session), {
    state: "loading",
    message: "正在下载 Bilibili 音频……"
  });

  session.progress.status = "transcribing_video";
  session.progress.currentStep = "video";
  session.progress.steps.video = {
    state: "running",
    detail: "Transcribing cached audio 35%",
    current: 35,
    total: 100
  };
  session.videos = [{ transcriptionEngine: "whisper" }];
  assert.deepStrictEqual(getAnalysisStatusPresentation(session), {
    state: "loading",
    message: "正在使用 Whisper MLX 转写音频…… 35%"
  });

  session.progress.status = "calling_ai";
  session.progress.currentStep = "ai";
  assert.deepStrictEqual(getAnalysisStatusPresentation(session), {
    state: "loading",
    message: "正在生成内容分析……"
  });
}

function testVideoUrlSelectionSkipsBlobAndImages() {
  const selected = selectBestVideoUrl([
    "blob:https://www.xiaohongshu.com/example",
    "https://example.com/cover.jpg",
    "https://sns-video.example.com/path/video.m3u8?token=1"
  ]);

  assert.strictEqual(
    selected,
    "https://sns-video.example.com/path/video.m3u8?token=1"
  );
}

function testVideoRequestHeadersDropPartialRange() {
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    getURL: () => "https://www.bilibili.com/video/BV1test",
    getUserAgent: () => "InsightHub Test"
  }));
  const headers = agent.createVideoRequestHeaders({
    requestHeaders: {
      range: "bytes=0-999",
      "if-range": "etag-value",
      origin: "https://www.bilibili.com",
      referer: "https://www.bilibili.com/video/BV1test"
    }
  });

  assert.strictEqual(headers.range, undefined);
  assert.strictEqual(headers["if-range"], undefined);
  assert.strictEqual(headers.origin, "https://www.bilibili.com");
}

function testCatCatchVideoCandidateIsPreferred() {
  const selected = selectBestVideoCandidate([
    {
      url: "https://example.com/media-playlist"
    },
    {
      url: "https://sns-video-hw.xhscdn.com/video.mp4?token=1",
      source: "cat-catch",
      type: "video/mp4",
      ext: "mp4"
    }
  ]);

  assert.strictEqual(
    selected.url,
    "https://sns-video-hw.xhscdn.com/video.mp4?token=1"
  );
}

function testCatCatchBridgePayloadNormalization() {
  const item = normalizeCatCatchItem({
    capturedAt: 123,
    info: {
      url: "https://sns-video-hw.xhscdn.com/test/video.mp4?token=1",
      ext: "mp4",
      type: "video/mp4",
      webUrl: "https://www.xiaohongshu.com/explore/test",
      requestHeaders: [
        {
          name: "Referer",
          value: "https://www.xiaohongshu.com/explore/test"
        }
      ]
    }
  });

  assert.strictEqual(item.source, "cat-catch");
  assert.strictEqual(item.requestHeaders.referer, "https://www.xiaohongshu.com/explore/test");
  assert.ok(videoCandidateScore(item) > 0);
}

function testCatCatchBridgeRejectsXhsJavaScript() {
  const item = normalizeCatCatchItem({
    info: {
      url: "https://fe-static.xhscdn.com/app/index.js",
      ext: "js",
      type: "application/javascript",
      webUrl: "https://www.xiaohongshu.com/explore/test"
    }
  });

  assert.strictEqual(isUsefulXiaohongshuMedia(item), false);
}

function testBilibiliMediaCandidatesMergeMetadataAndRequestHeaders() {
  const candidates = normalizeBilibiliMediaCandidates(
    [
      {
        kind: "video",
        url: "https://upos-sz-mirror.bilivideo.com/video-80.m4s?token=1",
        height: 1080,
        width: 1920,
        bandwidth: 2500000,
        codecs: "avc1.640028",
        mimeType: "video/mp4",
        source: "bilibili-playinfo"
      },
      {
        kind: "audio",
        url: "https://upos-sz-mirror.bilivideo.com/audio-30280.m4s?token=1",
        bandwidth: 192000,
        mimeType: "audio/mp4",
        source: "bilibili-playinfo"
      }
    ],
    [
      {
        url: "https://upos-sz-mirror.bilivideo.com/video-80.m4s?token=1",
        ext: "m4s",
        type: "video/mp4",
        size: 12345678,
        source: "cat-catch-webrequest",
        requestHeaders: {
          referer: "https://www.bilibili.com/video/BV1test"
        }
      }
    ]
  );

  assert.strictEqual(candidates.length, 2);
  assert.strictEqual(candidates[0].kind, "audio");
  const video = candidates.find((item) => item.kind === "video");
  assert.strictEqual(video.height, 1080);
  assert.strictEqual(video.size, 12345678);
  assert.strictEqual(
    video.requestHeaders.referer,
    "https://www.bilibili.com/video/BV1test"
  );
  assert.ok(video.id.startsWith("media-"));
}

function testBilibiliTelemetryEndpointIsNotMedia() {
  const telemetryUrl =
    "https://data.bilibili.com/log/web?page=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1test&resource=video.m4s";
  const candidates = normalizeBilibiliMediaCandidates([
    {
      kind: "video",
      url: telemetryUrl,
      mimeType: "video/mp4",
      source: "performance-resource"
    }
  ]);
  const captured = normalizeCatCatchItem({
    info: {
      url: telemetryUrl,
      type: "video/mp4",
      webUrl: "https://www.bilibili.com/video/BV1test"
    }
  });

  assert.deepStrictEqual(candidates, []);
  assert.strictEqual(isUsefulMedia(captured), false);
}

function testMediaToolErrorsHideUrlsAndStayBounded() {
  const result = sanitizeMediaToolError(
    `Error opening https://data.bilibili.com/log/web?payload=${"x".repeat(800)} invalid data`
  );

  assert.strictEqual(result.includes("data.bilibili.com"), false);
  assert.ok(result.includes("[media URL]"));
  assert.ok(result.length <= 500);
}

function testPublicBilibiliCandidatesHideDownloadSecrets() {
  const [candidate] = createPublicMediaCandidates([
    {
      id: "media-1",
      kind: "audio",
      url: "https://example.com/audio.m4s?token=secret",
      bandwidth: 192000,
      size: 2400000,
      sizeEstimated: true,
      requestHeaders: { authorization: "secret" },
      cookie: "session=secret",
      backupUrls: ["https://example.com/backup"]
    }
  ]);

  assert.strictEqual(candidate.id, "media-1");
  assert.strictEqual(candidate.bandwidth, 192000);
  assert.strictEqual(candidate.size, 2400000);
  assert.strictEqual(candidate.sizeEstimated, true);
  assert.strictEqual(candidate.url, undefined);
  assert.strictEqual(candidate.requestHeaders, undefined);
  assert.strictEqual(candidate.cookie, undefined);
  assert.strictEqual(candidate.backupUrls, undefined);
}

function testMediaProbeHeadersReadFullResourceSize() {
  assert.deepStrictEqual(
    parseMediaProbeHeaders(
      {
        "content-range": "bytes 0-0/12345678",
        "content-length": "1",
        "content-type": "audio/mp4; charset=binary"
      },
      206
    ),
    {
      size: 12345678,
      mimeType: "audio/mp4"
    }
  );
  assert.deepStrictEqual(
    parseMediaProbeHeaders(
      {
        "content-length": "7654321",
        "content-type": "video/mp4"
      },
      200
    ),
    {
      size: 7654321,
      mimeType: "video/mp4"
    }
  );
}

function testBilibiliSelectionAcceptsOneResource() {
  const controller = Object.create(AnalysisController.prototype);
  const candidate = {
    id: "media-audio-1",
    kind: "audio",
    url: "https://example.com/audio.m4s"
  };
  let resolvedSelection = null;

  controller.currentSession = createAnalysisSession("bilibili");
  controller.bilibiliMediaCandidates = [candidate];
  controller.pendingMediaSelection = {
    resolve: (selection) => {
      resolvedSelection = selection;
    }
  };

  controller.selectBilibiliMedia({
    candidateId: candidate.id,
    retainMediaFile: false
  });

  assert.strictEqual(resolvedSelection.candidate, candidate);
  assert.strictEqual(resolvedSelection.retainMediaFile, false);
  assert.strictEqual(controller.pendingMediaSelection, null);
}

function testBilibiliAnalysisSelectionRejectsVideoTracks() {
  const controller = Object.create(AnalysisController.prototype);
  const video = {
    id: "media-video-1",
    kind: "video",
    url: "https://example.com/video.m4s"
  };

  controller.currentSession = createAnalysisSession("bilibili");
  controller.bilibiliMediaCandidates = [video];
  controller.pendingMediaSelection = {
    resolve: () => {}
  };

  assert.throws(
    () => controller.selectBilibiliMedia({ candidateId: video.id }),
    /audio track/
  );
}

function testStandaloneBilibiliDownloadUsesUserSelectedTracks() {
  const video = {
    id: "video-1080",
    kind: "video",
    url: "https://example.com/video.m4s"
  };
  const lowerAudio = {
    id: "audio-128",
    kind: "audio",
    url: "https://example.com/audio-128.m4s",
    codecs: "mp4a.40.2"
  };
  const selectedAudio = {
    id: "audio-192",
    kind: "audio",
    url: "https://example.com/audio-192.m4s",
    codecs: "mp4a.40.2"
  };
  const selection = resolveDownloadSelection(
    [video, lowerAudio, selectedAudio],
    {
      videoCandidateId: video.id,
      audioCandidateId: selectedAudio.id
    }
  );

  assert.strictEqual(selection.candidate, video);
  assert.strictEqual(selection.companionAudio, selectedAudio);
}

function testStandaloneBilibiliDownloadValidatesAudioCompatibility() {
  const video = {
    id: "video-1",
    kind: "video",
    url: "https://example.com/video.m4s"
  };
  const flac = {
    id: "audio-flac",
    kind: "audio",
    url: "https://example.com/audio.m4s",
    codecs: "fLaC",
    mimeType: "audio/mp4",
    ext: "m4s"
  };

  assert.strictEqual(isMp4CompatibleAudioCandidate(flac), false);
  assert.throws(
    () => resolveDownloadSelection(
      [video, flac],
      {
        videoCandidateId: video.id,
        audioCandidateId: flac.id
      }
    ),
    /AAC\/M4A/
  );
}

function testStandaloneBilibiliDownloadUiIsIndependent() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.ok(html.includes('id="bilibiliDownloadPanel"'));
  assert.ok(html.includes('id="bilibiliVideoCandidateList"'));
  assert.ok(html.includes('id="bilibiliAudioCandidateList"'));
  assert.ok(html.includes("合并并保存到本地"));
  assert.ok(renderer.includes("window.insightHub.startBilibiliDownload(payload)"));
}

function testBilibiliSummaryHidesOnlyAuthorFields() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.strictEqual(
    (html.match(/data-xiaohongshu-summary-only/g) || []).length,
    4
  );
  assert.ok(html.includes("<dt data-xiaohongshu-summary-only>Author</dt>"));
  assert.ok(html.includes("<dt data-xiaohongshu-summary-only>Author text</dt>"));
  assert.ok(!html.includes('id="summaryWarnings" data-xiaohongshu-summary-only'));
  assert.ok(
    renderer.includes('element.hidden = currentPlatform === "bilibili";')
  );
}

function testBilibiliReportTabsStayFocused() {
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.ok(
    renderer.includes(
      'reportTabButton.textContent = currentPlatform === "bilibili"\n    ? "AI Summary"\n    : "Full Report";'
    )
  );
  assert.ok(
    renderer.includes(
      'evidenceTabButton.hidden = currentPlatform === "bilibili";'
    )
  );
  assert.ok(
    renderer.includes(
      'const shouldHide = currentPlatform === "bilibili" || !hasChineseTranscript;'
    )
  );
}

function testBilibiliReportActionsIncludeWordExport() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );
  const preload = fs.readFileSync(
    path.join(__dirname, "..", "preload.js"),
    "utf8"
  );
  const ipcHandlers = fs.readFileSync(
    path.join(__dirname, "..", "src", "main", "ipc-handlers.js"),
    "utf8"
  );

  assert.ok(html.includes('id="copyBilibiliFullTextButton"'));
  assert.ok(html.includes("Copy video transcript"));
  assert.ok(html.includes('id="exportBilibiliTranscriptWordButton"'));
  assert.ok(html.includes("Export transcript to Word"));
  assert.ok(html.includes('id="bilibiliTranscriptExportDirectoryInput"'));
  assert.ok(renderer.includes("copyBilibiliFullTextButton.hidden = !isBilibili;"));
  assert.ok(renderer.includes("exportBilibiliTranscriptWordButton.hidden = !isBilibili;"));
  assert.ok(renderer.includes("button.hidden = isBilibili;"));
  assert.ok(renderer.includes("window.insightHub.copyBilibiliFullText("));
  assert.ok(renderer.includes("window.insightHub.exportBilibiliTranscriptWord("));
  assert.ok(preload.includes('"report:export-bilibili-transcript-word"'));
  assert.ok(
    preload.includes('"settings:choose-bilibili-transcript-export-directory"')
  );
  assert.ok(preload.includes('"report:copy-bilibili-full-text"'));
  assert.ok(ipcHandlers.includes('session.source.platform !== "bilibili"'));
}

function testBilibiliWordTranscriptExport() {
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-word-export-test-")
  );
  const session = {
    source: {
      platform: "bilibili",
      title: "测试/视频：安装流程",
      url: "https://www.bilibili.com/video/BV1test?p=1&from=search"
    }
  };
  const exportedAt = new Date("2026-09-29T03:00:00.000Z");
  const transcript = "[0:05-0:08] 准备 <工具> & 材料\n\n[0:09] 开始安装";

  try {
    const first = exportBilibiliTranscriptWord(
      session,
      transcript,
      tempRoot,
      exportedAt
    );
    const second = exportBilibiliTranscriptWord(
      session,
      transcript,
      tempRoot,
      exportedAt
    );
    const firstBuffer = fs.readFileSync(first.filePath);
    const documentXml = createTranscriptDocumentXml({
      documentTitle: "测试视频 安装流程 视频转写",
      sourceTitle: session.source.title,
      sourceUrl: session.source.url,
      exportedAt: "2026/09/29 11:00",
      transcript
    });

    assert.ok(first.filePath.endsWith("测试-视频：安装流程-transcript.docx"));
    assert.ok(second.filePath.endsWith("测试-视频：安装流程-transcript (2).docx"));
    assert.strictEqual(firstBuffer.subarray(0, 4).toString("hex"), "504b0304");
    assert.ok(documentXml.includes('<w:pStyle w:val="Title"/>'));
    assert.ok(documentXml.includes("准备 &lt;工具&gt; &amp; 材料"));
    assert.ok(documentXml.includes('<w:pgSz w:w="12240" w:h="15840"/>'));
    assert.throws(
      () => exportBilibiliTranscriptWord(session, transcript, ""),
      /Choose a Word export folder/
    );
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function testStandaloneBilibiliTempPathGuard() {
  assert.strictEqual(
    isSafeBilibiliTempPath(
      path.join(os.tmpdir(), "insighthub-bilibili-download-test")
    ),
    true
  );
  assert.strictEqual(isSafeBilibiliTempPath(os.tmpdir()), false);
}

async function testStandaloneBilibiliDownloadSavesWithoutAnalysis() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-bilibili-")
  );
  const materializedPath = path.join(tempDir, "media.mp4");
  const savePath = path.join(
    os.tmpdir(),
    `insighthub-bilibili-result-${process.pid}-${Date.now()}.mp4`
  );
  const video = {
    id: "video-selected",
    kind: "video",
    url: "https://example.com/video.m4s"
  };
  const audio = {
    id: "audio-selected",
    kind: "audio",
    url: "https://example.com/audio.m4s",
    codecs: "mp4a.40.2"
  };
  let receivedSelection = null;
  const controller = Object.create(BilibiliDownloadController.prototype);

  fs.writeFileSync(materializedPath, "merged-media");
  controller.browserAgent = {
    webContents: {
      getURL: () => "https://www.bilibili.com/video/BV1test"
    },
    materializeBilibiliSelection: async (selection, options) => {
      receivedSelection = selection;
      options.onProgress({ stage: "merging" });
      return {
        success: true,
        filePath: materializedPath,
        cleanupPath: tempDir,
        method: "ffmpeg-mux"
      };
    }
  };
  controller.sendUpdate = () => {};
  controller.candidates = [video, audio];
  controller.abortController = null;
  controller.running = false;
  controller.state = {
    status: "ready",
    source: {
      url: "https://www.bilibili.com/video/BV1test",
      title: "Test"
    },
    videoCandidates: [],
    audioCandidates: []
  };

  try {
    const state = await controller.download({
      videoCandidateId: video.id,
      audioCandidateId: audio.id,
      savePath
    });

    assert.strictEqual(receivedSelection.candidate, video);
    assert.strictEqual(receivedSelection.companionAudio, audio);
    assert.strictEqual(state.status, "completed");
    assert.strictEqual(fs.readFileSync(savePath, "utf8"), "merged-media");
    assert.strictEqual(fs.existsSync(tempDir), false);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });

    if (fs.existsSync(savePath)) {
      fs.unlinkSync(savePath);
    }
  }
}

function testM4sResourcesUseStandardOutputContainers() {
  assert.strictEqual(getMaterializedExtension({ ext: "m4s" }, "mp4"), "mp4");
  assert.strictEqual(getMaterializedExtension({ ext: "m4s" }, "m4a"), "m4a");
  assert.strictEqual(getMaterializedExtension({ ext: "webm" }, "mp4"), "webm");
}

async function testAudioDownloadUsesBilibiliFlow() {
  const controller = Object.create(AnalysisController.prototype);
  let bilibiliRuns = 0;
  let xiaohongshuRuns = 0;

  controller.currentSession = createAnalysisSession("bilibili");
  controller.runBilibiliAudioStep = async () => {
    bilibiliRuns += 1;
  };
  controller.runAudioStep = async () => {
    xiaohongshuRuns += 1;
  };

  await controller.runCurrentPlatformAudioStep();

  assert.strictEqual(bilibiliRuns, 1);
  assert.strictEqual(xiaohongshuRuns, 0);
}

function testAudioDownloadProgressUpdatesStep() {
  const controller = Object.create(AnalysisController.prototype);
  let updateCount = 0;

  controller.currentSession = createAnalysisSession("bilibili");
  controller.currentSession.progress.currentStep = "audio";
  controller.sendUpdate = () => {
    updateCount += 1;
  };

  controller.handleAudioDownloadProgress({
    currentBytes: 25,
    totalBytes: 100
  });

  assert.strictEqual(
    controller.currentSession.progress.steps.audio.current,
    25
  );
  assert.strictEqual(
    controller.currentSession.progress.steps.audio.total,
    100
  );
  assert.strictEqual(
    controller.currentSession.progress.steps.audio.detail,
    "Downloading audio"
  );
  assert.strictEqual(updateCount, 1);
}

async function testBilibiliTranscriptionDownloadsUserSelectedAudioTrack() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-bilibili-")
  );
  const audioPath = path.join(tempDir, "media.m4a");
  const smallerAudio = {
    id: "audio-small",
    kind: "audio",
    url: "https://example.com/audio-small.m4s",
    bandwidth: 192000,
    size: 146900,
    durationMs: 120000,
    source: "bilibili-playinfo"
  };
  const largestAudio = {
    id: "audio-largest",
    kind: "audio",
    url: "https://example.com/audio-largest.m4s",
    bandwidth: 64000,
    size: 2400000,
    source: "cat-catch-webrequest"
  };
  const video = {
    id: "video-1080",
    kind: "video",
    url: "https://example.com/video.m4s",
    height: 1080
  };
  let selected = null;
  const controller = Object.create(AnalysisController.prototype);

  fs.writeFileSync(audioPath, "audio");
  controller.currentSession = createAnalysisSession("bilibili");
  controller.abortController = new AbortController();
  controller.cancelRequest = null;
  controller.audioCache = null;
  controller.sendUpdate = () => {};
  controller.browserAgent = {
    execute: async () => ({
      url: "https://www.bilibili.com/video/BV1audio",
      title: "Audio test"
    }),
    materializeBilibiliSelection: async (selection) => {
      selected = selection;
      return {
        success: true,
        filePath: audioPath,
        cleanupPath: tempDir,
        method: "session-fetch",
        sourceUrl: smallerAudio.url,
        error: null
      };
    }
  };
  controller.collectBilibiliMediaCandidates = async () => [
    video,
    smallerAudio,
    largestAudio
  ];

  try {
    const runPromise = controller.runBilibiliAudioStep();
    await new Promise((resolve) => setImmediate(resolve));

    assert.ok(controller.pendingMediaSelection);
    assert.strictEqual(
      controller.currentSession.progress.status,
      "awaiting_media_selection"
    );
    assert.strictEqual(
      controller.currentSession.mediaSelection.selectedCandidateId,
      ""
    );
    assert.deepStrictEqual(
      controller.currentSession.mediaSelection.candidates.map((item) => item.id),
      [smallerAudio.id, largestAudio.id]
    );

    controller.selectBilibiliMedia({ candidateId: smallerAudio.id });
    await runPromise;

    assert.strictEqual(selected.candidate, smallerAudio);
    assert.strictEqual(selected.companionAudio, null);
    assert.strictEqual(controller.currentSession.audio.cacheAvailable, true);
    assert.strictEqual(controller.currentSession.progress.steps.audio.state, "completed");
    assert.strictEqual(fs.existsSync(audioPath), true);
  } finally {
    controller.releaseAudioCache("test-finished");
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function testSpeechRecognitionReusesCachedAudio() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-audio-")
  );
  const audioPath = path.join(tempDir, "audio.wav");
  const sourceUrl = "https://www.bilibili.com/video/BV1reuse";
  const controller = Object.create(AnalysisController.prototype);
  let receivedVideo = null;

  fs.writeFileSync(audioPath, "cached-audio");
  controller.currentSession = createAnalysisSession("bilibili");
  controller.currentSession.source.url = sourceUrl;
  controller.audioCache = {
    pageKey: createMediaPageKey(sourceUrl),
    pageUrl: sourceUrl,
    filePath: audioPath,
    cleanupPath: tempDir,
    sizeBytes: fs.statSync(audioPath).size,
    format: "wav",
    sourceKind: "bilibili-audio",
    video: { id: "video-1", index: 0 }
  };
  controller.sendUpdate = () => {};
  controller.transcribePreparedVideo = async (videoForRecognition) => {
    receivedVideo = videoForRecognition;
  };

  try {
    await controller.runVideoStep({
      videoTranscriptionEngine: "whisper",
      whisperModelPath: "mlx-community/whisper-small-mlx"
    });

    assert.strictEqual(receivedVideo.localPath, audioPath);
    assert.strictEqual(receivedVideo.transcriptionEngine, "whisper");
    assert.strictEqual(
      receivedVideo.transcriptionModel,
      "mlx-community/whisper-small-mlx"
    );
    assert.strictEqual(fs.existsSync(audioPath), true);
    assert.strictEqual(controller.currentSession.videos[0].localPath, "");
  } finally {
    controller.releaseAudioCache("test-finished");
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function testAudioCacheIsReleasedOnlyAfterLeavingVideoPage() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-audio-")
  );
  const audioPath = path.join(tempDir, "audio.wav");
  const sourceUrl = "https://www.bilibili.com/video/BV1cache?p=1";
  const controller = Object.create(AnalysisController.prototype);

  fs.writeFileSync(audioPath, "cached-audio");
  controller.currentSession = createAnalysisSession("bilibili");
  controller.currentSession.source.url = sourceUrl;
  controller.currentSession.audio.cacheAvailable = true;
  controller.audioCache = {
    pageKey: createMediaPageKey(sourceUrl),
    pageUrl: sourceUrl,
    filePath: audioPath,
    cleanupPath: tempDir,
    sizeBytes: fs.statSync(audioPath).size,
    format: "wav",
    sourceKind: "bilibili-audio",
    video: { id: "video-1", index: 0 }
  };
  controller.running = false;
  controller.sendUpdate = () => {};

  assert.strictEqual(
    controller.handleBrowserNavigation(
      "https://www.bilibili.com/video/BV1cache?p=1&spm_id_from=333.1"
    ),
    false
  );
  assert.strictEqual(fs.existsSync(audioPath), true);
  assert.strictEqual(
    controller.handleBrowserNavigation(
      "https://www.bilibili.com/video/BV1cache?p=2"
    ),
    true
  );
  assert.strictEqual(fs.existsSync(tempDir), false);
  assert.strictEqual(controller.currentSession.audio.cacheAvailable, false);
}

function testStaleAudioCachesAreRemovedOnStartup() {
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-cache-root-")
  );
  const stalePath = path.join(tempRoot, "insighthub-audio-stale");
  const freshPath = path.join(tempRoot, "insighthub-audio-fresh");
  const unrelatedPath = path.join(tempRoot, "unrelated-cache");
  const now = Date.now();

  fs.mkdirSync(stalePath);
  fs.mkdirSync(freshPath);
  fs.mkdirSync(unrelatedPath);
  fs.utimesSync(stalePath, new Date(now - 20000), new Date(now - 20000));
  fs.utimesSync(freshPath, new Date(now), new Date(now));

  try {
    const removed = cleanupStaleAudioCacheDirectories({
      tempRoot,
      maxAgeMs: 10000,
      now
    });

    assert.deepStrictEqual(removed, [stalePath]);
    assert.strictEqual(fs.existsSync(stalePath), false);
    assert.strictEqual(fs.existsSync(freshPath), true);
    assert.strictEqual(fs.existsSync(unrelatedPath), true);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

async function testBilibiliProbeVerifiesSizeWithoutDownloadingFile() {
  let receivedRange = "";
  let bodyCancelled = false;
  const webContents = {
    isDestroyed: () => false,
    getURL: () => "https://www.bilibili.com/video/BV1test",
    getUserAgent: () => "InsightHub Test",
    session: {
      fetch: async (_url, options) => {
        receivedRange = options.headers.range;

        return {
          ok: true,
          status: 206,
          headers: new Headers({
            "content-range": "bytes 0-0/8800000",
            "content-length": "1",
            "content-type": "audio/mp4"
          }),
          body: {
            cancel: async () => {
              bodyCancelled = true;
            }
          }
        };
      }
    }
  };
  const agent = new BrowserAgent(() => webContents);
  const [candidate] = await agent.probeBilibiliMediaCandidates([
    {
      id: "media-audio-1",
      kind: "audio",
      url: "https://example.com/audio.m4s",
      backupUrls: [],
      mimeType: "",
      ext: "m4s",
      size: 0
    }
  ]);

  assert.strictEqual(receivedRange, "bytes=0-0");
  assert.strictEqual(bodyCancelled, true);
  assert.strictEqual(candidate.size, 8800000);
  assert.strictEqual(candidate.mimeType, "audio/mp4");
  assert.strictEqual(candidate.sizeEstimated, false);
}

async function testBilibiliProbeFailureKeepsRecognizedResource() {
  const webContents = {
    isDestroyed: () => false,
    getURL: () => "https://www.bilibili.com/video/BV1test",
    getUserAgent: () => "InsightHub Test",
    session: {
      fetch: async () => {
        throw new Error("CDN rejected metadata probe");
      }
    }
  };
  const agent = new BrowserAgent(() => webContents);
  const [candidate] = await agent.probeBilibiliMediaCandidates([
    {
      id: "media-audio-fallback",
      kind: "audio",
      url: "https://example.com/audio.m4s",
      backupUrls: [],
      mimeType: "audio/mp4",
      ext: "m4s",
      bandwidth: 128000,
      durationMs: 60000,
      size: 0
    }
  ]);

  assert.strictEqual(candidate.id, "media-audio-fallback");
  assert.strictEqual(candidate.size, 960000);
  assert.strictEqual(candidate.sizeEstimated, true);
  assert.strictEqual(candidate.sizeProbeFailed, true);
}

async function testBilibiliDownloadContinuesPartialResponses() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-bilibili-range-")
  );
  const filePath = path.join(tempDir, "audio.m4a");
  const requestedRanges = [];
  const progressUpdates = [];
  const chunks = [
    { range: "bytes 0-3/10", body: "abcd" },
    { range: "bytes 4-7/10", body: "efgh" },
    { range: "bytes 8-9/10", body: "ij" }
  ];
  const webContents = {
    isDestroyed: () => false,
    getURL: () => "https://www.bilibili.com/video/BV1test",
    getUserAgent: () => "InsightHub Test",
    session: {
      fetch: async (_url, options) => {
        requestedRanges.push(options.headers.range);
        const chunk = chunks.shift();

        return {
          ok: true,
          status: 206,
          headers: new Headers({
            "content-range": chunk.range,
            "content-length": String(chunk.body.length),
            "content-type": "audio/mp4"
          }),
          body: Readable.from([Buffer.from(chunk.body)])
        };
      }
    }
  };
  const agent = new BrowserAgent(() => webContents);

  try {
    const result = await agent.downloadMediaCandidate(
      {
        id: "media-audio-partial",
        kind: "audio",
        url: "https://example.com/audio.m4s",
        backupUrls: [],
        mimeType: "audio/mp4",
        ext: "m4s",
        size: 0
      },
      filePath,
      {
        onProgress: (progress) => progressUpdates.push(progress)
      }
    );

    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(requestedRanges, [
      "bytes=0-",
      "bytes=4-",
      "bytes=8-"
    ]);
    assert.strictEqual(fs.readFileSync(filePath, "utf8"), "abcdefghij");
    assert.ok(progressUpdates.some((progress) => progress.currentBytes === 4));
    assert.ok(progressUpdates.some((progress) => progress.currentBytes === 8));
    assert.deepStrictEqual(progressUpdates.at(-1), {
      stage: "downloading",
      current: 10,
      total: 10,
      currentBytes: 10,
      totalBytes: 10
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function testBilibiliMediaSelectorUsesSingleResourceList() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.ok(html.includes('id="mediaCandidateList"'));
  assert.strictEqual(html.includes('id="mediaSelectionMode"'), false);
  assert.strictEqual(renderer.includes('mode: mediaSelectionMode.value'), false);
  assert.ok(renderer.includes('candidateId: getCheckedCandidateId("bilibili-media")'));
  assert.ok(html.includes('<h3>选择音频轨</h3>'));
  assert.ok(html.includes('class="media-candidate-list compact" id="mediaCandidateList"'));
  assert.ok(html.includes("选择要下载并用于转写的音轨"));
}

function testVideoTranscriptUsesDedicatedTab() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.ok(html.includes('data-tab="videoTranscript"'));
  assert.ok(html.includes('id="videoTranscriptTab"'));
  assert.ok(html.includes('id="videoTranscriptOutput"'));
  assert.strictEqual(html.includes('id="summaryVideoTranscript"'), false);
  assert.ok(renderer.includes("formatVideoTranscript(session.videos)"));
}

function testCatCatchBridgeAcceptsBilibiliAudioAndVideo() {
  const audio = normalizeCatCatchItem({
    info: {
      url: "https://upos-sz-mirror.bilivideo.com/audio.m4s?token=1",
      ext: "m4s",
      type: "audio/mp4",
      webUrl: "https://www.bilibili.com/video/BV1test"
    }
  });
  const video = normalizeCatCatchItem({
    info: {
      url: "https://upos-sz-mirror.bilivideo.com/video.m4s?token=1",
      ext: "m4s",
      type: "video/mp4",
      webUrl: "https://www.bilibili.com/video/BV1test"
    }
  });

  assert.strictEqual(isUsefulMedia(audio), true);
  assert.strictEqual(isUsefulMedia(video), true);
}

function testCatCatchBridgeIgnoresUnavailablePageView() {
  const bridge = new CatCatchBridge();

  assert.doesNotThrow(() => {
    bridge.captureFromWebRequest(
      {
        id: "request-after-window-close",
        url: "https://sns-video-hw.xhscdn.com/video.mp4",
        responseHeaders: {
          "content-type": "video/mp4"
        }
      },
      {
        getPageUrl: () => {
          throw new TypeError("Browser view is no longer available.");
        }
      }
    );
  });

  assert.strictEqual(bridge.items.length, 1);
  assert.strictEqual(bridge.items[0].webUrl, "");
}

function testCatCatchBridgeRefreshesPageGetterForReusedSession() {
  const bridge = new CatCatchBridge();
  let responseStartedHandler = null;
  let responseListenerCount = 0;
  const electronSession = {
    webRequest: {
      onSendHeaders: () => {},
      onResponseStarted: (_filter, handler) => {
        responseListenerCount += 1;
        responseStartedHandler = handler;
      },
      onErrorOccurred: () => {}
    }
  };

  bridge.attachToSession(electronSession, {
    getPageUrl: () => "https://www.xiaohongshu.com/explore/old"
  });
  bridge.attachToSession(electronSession, {
    getPageUrl: () => "https://www.xiaohongshu.com/explore/current"
  });
  responseStartedHandler({
    id: "request-after-window-reopen",
    url: "https://sns-video-hw.xhscdn.com/video.mp4",
    responseHeaders: {
      "content-type": "video/mp4"
    }
  });

  assert.strictEqual(responseListenerCount, 1);
  assert.strictEqual(
    bridge.items[0].webUrl,
    "https://www.xiaohongshu.com/explore/current"
  );
}

function testMainBrowserLoadingEventsUseSafeGetter() {
  const source = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");

  assert.ok(
    source.includes("function getCurrentBrowserWebContents()"),
    "main process should use a browser webContents lifecycle guard"
  );
  assert.strictEqual(
    source.includes("url: browserView.webContents.getURL()"),
    false,
    "browser loading callbacks must not read browserView.webContents directly"
  );
}

function testBrowserRevealsPageWhenDomIsReady() {
  const source = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");

  assert.ok(
    source.includes('browserWebContents.on("dom-ready"'),
    "the browser view should not wait for all background requests to stop"
  );
  assert.ok(
    source.includes("await Promise.race([loadPromise, domReadyPromise])"),
    "navigation IPC should resolve once a media-heavy page DOM is ready"
  );
}

function testBrowserToolbarControlsAndPlatformHomeTargets() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );
  const mainSource = fs.readFileSync(
    path.join(__dirname, "..", "main.js"),
    "utf8"
  );

  assert.ok(html.includes('id="backButton"'));
  assert.ok(html.includes('id="forwardButton"'));
  assert.ok(html.includes('id="reloadButton"'));
  assert.ok(renderer.includes('bilibili: "https://www.bilibili.com/"'));
  assert.ok(
    renderer.includes(
      'xiaohongshu: "https://www.xiaohongshu.com/explore"'
    )
  );
  assert.ok(renderer.includes("window.insightHub.controlBrowser(action)"));
  assert.ok(
    mainSource.includes(
      'controlBrowserNavigation(historyDirection, "gesture")'
    )
  );
}

function testHomeAtomReturnsToLastVisitedPage() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );

  assert.ok(html.includes('id="resumeLastPageButton"'));
  assert.ok(html.includes('id="resumeLastPageIntroButton"'));
  assert.ok(html.includes('type="button"'));
  assert.ok(renderer.includes("function syncResumeLastPageButton()"));
  assert.ok(
    renderer.includes('button.addEventListener("click", resumeLastOpenedPage)')
  );
  assert.ok(renderer.includes("await navigateFromInput(url)"));
}

function testHomePasteShowsSubmitButtonBeforeNavigation() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "renderer.js"),
    "utf8"
  );
  const mainSource = fs.readFileSync(
    path.join(__dirname, "..", "main.js"),
    "utf8"
  );

  assert.ok(html.includes('id="startSubmitButton"'));
  assert.ok(html.includes('class="start-submit-button"'));
  assert.ok(mainSource.includes("function attachEditableContextMenu(webContents)"));
  assert.ok(mainSource.includes('role: "paste"'));
  assert.ok(renderer.includes("function syncStartSubmitButton()"));
  assert.ok(
    renderer.includes(
      'startAddressInput.addEventListener("input", syncStartSubmitButton)'
    )
  );
  assert.strictEqual(
    renderer.includes('startAddressInput.addEventListener("paste"'),
    false,
    "pasting on the home page must not navigate before the user submits"
  );
}

function testBrowserHistoryNavigation() {
  const calls = [];
  const webContents = {
    isDestroyed: () => false,
    reload: () => calls.push("reload"),
    navigationHistory: {
      canGoBack: () => true,
      canGoForward: () => true,
      goBack: () => calls.push("back"),
      goForward: () => calls.push("forward")
    }
  };

  assert.strictEqual(navigateBrowserHistory(webContents, "back"), true);
  assert.strictEqual(navigateBrowserHistory(webContents, "forward"), true);
  assert.strictEqual(
    navigateBrowserHistoryForSwipe(webContents, "right"),
    true
  );
  assert.strictEqual(
    navigateBrowserHistoryForSwipe(webContents, "left"),
    true
  );
  assert.strictEqual(
    navigateBrowserHistoryForSwipe(webContents, "up"),
    false
  );
  assert.strictEqual(getBrowserHistoryDirectionForSwipe("right"), "back");
  assert.strictEqual(getBrowserHistoryDirectionForSwipe("left"), "forward");
  assert.strictEqual(getBrowserHistoryDirectionForSwipe("up"), "");
  assert.deepStrictEqual(getBrowserNavigationState(webContents), {
    canGoBack: true,
    canGoForward: true
  });
  assert.strictEqual(reloadBrowserPage(webContents), true);
  assert.deepStrictEqual(calls, [
    "back",
    "forward",
    "back",
    "forward",
    "reload"
  ]);
}

function testBrowserHistoryNavigationGuardsUnavailableHistory() {
  const webContents = {
    isDestroyed: () => false,
    navigationHistory: {
      canGoBack: () => false,
      canGoForward: () => false,
      goBack: () => assert.fail("goBack should not be called"),
      goForward: () => assert.fail("goForward should not be called")
    }
  };

  assert.strictEqual(navigateBrowserHistory(webContents, "back"), false);
  assert.strictEqual(navigateBrowserHistory(webContents, "forward"), false);
  assert.strictEqual(navigateBrowserHistory(null, "back"), false);
  assert.deepStrictEqual(getBrowserNavigationState(null), {
    canGoBack: false,
    canGoForward: false
  });
  assert.strictEqual(reloadBrowserPage(null), false);
  assert.strictEqual(
    navigateBrowserHistory({ isDestroyed: () => true }, "back"),
    false
  );
}

function testTrackpadSwipeNavigation() {
  const directions = [];
  let currentTime = 1000;
  const detector = createTrackpadSwipeDetector({
    cooldownMs: 700,
    navigate: (direction) => directions.push(direction),
    now: () => currentTime,
    threshold: 180
  });
  const event = {
    composedPath: () => [],
    ctrlKey: false,
    deltaMode: 0,
    shiftKey: false,
    target: null
  };

  detector.handleWheel({ ...event, deltaX: -100, deltaY: 10 });
  detector.handleWheel({ ...event, deltaX: -100, deltaY: 10 });
  assert.strictEqual(detector.finish(), true);
  assert.deepStrictEqual(directions, ["back"]);

  detector.handleWheel({ ...event, deltaX: 200, deltaY: 10 });
  assert.strictEqual(detector.finish(), false);
  assert.deepStrictEqual(directions, ["back"]);

  currentTime += 701;
  detector.handleWheel({ ...event, deltaX: 100, deltaY: 10 });
  detector.handleWheel({ ...event, deltaX: 100, deltaY: 10 });
  assert.strictEqual(detector.finish(), true);
  assert.deepStrictEqual(directions, ["back", "forward"]);
}

function testTrackpadSwipeIgnoresVerticalAndScrollableGestures() {
  const directions = [];
  const verticalDetector = createTrackpadSwipeDetector({
    navigate: (direction) => directions.push(direction),
    threshold: 180
  });
  const event = {
    ctrlKey: false,
    deltaMode: 0,
    shiftKey: false,
    target: null
  };

  verticalDetector.handleWheel({ ...event, deltaX: -200, deltaY: 100 });
  assert.strictEqual(verticalDetector.finish(), false);

  const scrollableDetector = createTrackpadSwipeDetector({
    canScroll: () => true,
    navigate: (direction) => directions.push(direction),
    threshold: 180
  });

  scrollableDetector.handleWheel({ ...event, deltaX: -200, deltaY: 0 });
  assert.strictEqual(scrollableDetector.finish(), false);
  assert.deepStrictEqual(directions, []);
}

function testVideoTempCleanupPathGuard() {
  assert.strictEqual(
    isSafeVideoTempPath(path.join(os.tmpdir(), "insighthub-audio-test")),
    true
  );
  assert.strictEqual(
    isSafeVideoTempPath(path.join(os.tmpdir(), "insighthub-video-test")),
    true
  );
  assert.strictEqual(
    isSafeVideoTempPath(path.join(os.tmpdir(), "not-insighthub-video-test")),
    false
  );
  assert.strictEqual(
    isSafeVideoTempPath(path.join(os.tmpdir(), "insighthub-bilibili-test")),
    true
  );
  assert.strictEqual(isSafeVideoTempPath("/Users/ethan/Documents"), false);
}

function testImageTempCleanupPathGuard() {
  assert.strictEqual(
    isSafeImageTempPath(path.join(os.tmpdir(), "insighthub-image-test")),
    true
  );
  assert.strictEqual(
    isSafeImageTempPath(path.join(os.tmpdir(), "not-insighthub-image-test")),
    false
  );
  assert.strictEqual(isSafeImageTempPath("/Users/ethan/Documents"), false);
}

function testMakeUpArtifactCleanupClearsTranscriptForModelRerun() {
  const controller = Object.create(AnalysisController.prototype);

  controller.currentSession = createAnalysisSession();
  controller.currentSession.images = [
    {
      id: "image-1",
      ocrText: "Already recognized image text"
    }
  ];
  controller.currentSession.videos = [
    {
      id: "video-1",
      transcriptionText: "Already transcribed video text"
    }
  ];
  controller.currentSession.evidence = [
    {
      id: "IMAGE-1",
      type: "image_text",
      text: "Already recognized image text"
    }
  ];

  controller.clearMakeUpArtifacts("images");
  assert.strictEqual(controller.currentSession.images.length, 1);
  assert.strictEqual(controller.currentSession.evidence.length, 1);

  controller.clearMakeUpArtifacts("video");
  assert.strictEqual(controller.currentSession.videos.length, 0);
  assert.strictEqual(controller.currentSession.evidence.length, 0);
}

function testAnalysisResetClearsCurrentSession() {
  const controller = Object.create(AnalysisController.prototype);
  const updates = [];

  controller.currentSession = createAnalysisSession();
  controller.running = false;
  controller.abortController = {};
  controller.commentStopRequested = true;
  controller.sendUpdate = (session) => {
    updates.push(session);
  };
  controller.cleanupVideoMaterial = () => {};
  controller.cleanupImageMaterial = () => {};

  const result = controller.resetCurrentSession();

  assert.strictEqual(result, null);
  assert.strictEqual(controller.currentSession, null);
  assert.strictEqual(controller.abortController, null);
  assert.strictEqual(controller.commentStopRequested, false);
  assert.deepStrictEqual(updates, [null]);
}

async function testBilibiliStartContinuesFromTranscriptToAiReport() {
  const controller = Object.create(AnalysisController.prototype);
  let aiCalled = false;

  controller.running = false;
  controller.abortController = null;
  controller.cancelRequest = null;
  controller.commentStopRequested = false;
  controller.pendingMediaSelection = null;
  controller.bilibiliMediaCandidates = [];
  controller.sendUpdate = () => {};
  controller.settingsStore = {
    readWithSecret: () => ({
      ai: DEFAULT_AI_SETTINGS
    })
  };
  controller.sessionStore = {
    save: () => {}
  };
  controller.runCurrentPlatformAudioStep = async function runAudioStepStub() {
    this.currentSession.source = {
      platform: "bilibili",
      url: "https://www.bilibili.com/video/BV1test",
      title: "测试视频",
      author: "",
      authorText: ""
    };
    this.audioCache = {
      pageKey: createMediaPageKey(this.currentSession.source.url),
      filePath: __filename
    };
    this.currentSession.audio.cacheAvailable = true;
    this.markStep("audio", STEP_STATES.COMPLETED, "Cached", 1, 1);
  };
  controller.runVideoStep = async function runVideoStepStub() {
    this.currentSession.videos = [
      {
        id: "video-1",
        index: 0,
        transcriptionText: "第一步准备工具",
        transcriptionStatus: "completed"
      }
    ];
    this.markStep("video", STEP_STATES.COMPLETED, "Transcribed", 1, 1);
  };
  controller.runAiAndReportStep = async function runAiAndReportStepStub() {
    aiCalled = true;
    this.markStep("ai", STEP_STATES.COMPLETED, "Completed");
    this.currentSession.report = {
      ...this.currentSession.report,
      status: "completed",
      markdown: "# 视频目标\n\n完成测试"
    };
    this.markStep("report", STEP_STATES.COMPLETED, "Generated");
  };

  const session = await controller.start({ platform: "bilibili" });

  assert.strictEqual(aiCalled, true);
  assert.strictEqual(session.progress.steps.author.state, STEP_STATES.SKIPPED);
  assert.strictEqual(session.progress.steps.ai.state, STEP_STATES.COMPLETED);
  assert.strictEqual(session.progress.steps.report.state, STEP_STATES.COMPLETED);
  assert.strictEqual(session.evidence[0].id, "VIDEO-1");
}

async function testManualImageRunDoesNotRunOcrAndGeneratesReport() {
  const controller = Object.create(AnalysisController.prototype);
  let ocrCalled = false;

  controller.currentSession = createAnalysisSession();
  controller.running = false;
  controller.commentStopRequested = false;
  controller.abortController = null;
  controller.settingsStore = {
    readWithSecret: () => ({
      ai: DEFAULT_AI_SETTINGS
    })
  };
  controller.sessionStore = {
    save: () => {}
  };
  controller.sendUpdate = () => {};
  controller.runImageStep = async function runImageStepStub() {
    this.currentSession.images = [
      {
        id: "image-1",
        index: 0,
        ocrStatus: "pending",
        ocrText: ""
      }
    ];
    this.markStep("images", STEP_STATES.COMPLETED, "1 collected", 1, 1);
  };
  controller.runImageRecognitionStep = async () => {
    ocrCalled = true;
  };

  await controller.runStep("images");

  assert.strictEqual(ocrCalled, false);
  assert.strictEqual(
    controller.currentSession.progress.steps.images.state,
    STEP_STATES.COMPLETED
  );
  assert.strictEqual(
    controller.currentSession.progress.steps.ocr.state,
    STEP_STATES.PENDING
  );
  assert.strictEqual(controller.currentSession.report.status, "manual");
  assert.ok(
    controller.currentSession.report.markdown.includes(
      "No image text extracted."
    )
  );
}

async function testManualAuthorRunGeneratesReport() {
  const controller = Object.create(AnalysisController.prototype);
  let authorCalled = false;

  controller.currentSession = createAnalysisSession();
  controller.running = false;
  controller.commentStopRequested = false;
  controller.abortController = null;
  controller.settingsStore = {
    readWithSecret: () => ({
      ai: DEFAULT_AI_SETTINGS
    })
  };
  controller.sessionStore = {
    save: () => {}
  };
  controller.sendUpdate = () => {};
  controller.runAuthorStep = async function runAuthorStepStub() {
    authorCalled = true;
    this.currentSession.source = {
      platform: "xiaohongshu",
      url: "https://example.com/note",
      title: "作者标题",
      author: "作者",
      authorText: "作者正文"
    };
    this.markStep("author", STEP_STATES.COMPLETED, "Completed");
  };

  await controller.runStep("author");

  assert.strictEqual(authorCalled, true);
  assert.strictEqual(
    controller.currentSession.progress.steps.author.state,
    STEP_STATES.COMPLETED
  );
  assert.strictEqual(controller.currentSession.report.status, "manual");
  assert.ok(controller.currentSession.report.markdown.includes("作者正文"));
}

function testManualAiPrerequisiteUsesFinishedEvidenceSteps() {
  const controller = Object.create(AnalysisController.prototype);

  controller.currentSession = createAnalysisSession();
  assert.strictEqual(controller.hasFinishedStep("video"), false);

  controller.markStep("video", STEP_STATES.RUNNING, "Running");
  assert.strictEqual(controller.hasFinishedStep("video"), false);

  controller.markStep("video", STEP_STATES.COMPLETED, "No article video found");
  assert.strictEqual(controller.hasFinishedStep("video"), true);
}

function testPrepareReportForAiRunPreservesManualTextForFinalAi() {
  const controller = Object.create(AnalysisController.prototype);

  controller.currentSession = createAnalysisSession();
  controller.currentSession.report = {
    status: "completed",
    provider: "deepseek",
    model: "deepseek-chat",
    markdown: "# Existing report",
    manualText: "# Existing manual text",
    structured: { summary: "old" },
    rawResponse: "old raw",
    error: null
  };

  controller.prepareReportForAiRun("# Fresh manual text", {
    refreshManualText: false
  });

  assert.strictEqual(controller.currentSession.report.status, "running");
  assert.strictEqual(
    controller.currentSession.report.markdown,
    "# Existing report"
  );
  assert.strictEqual(
    controller.currentSession.report.manualText,
    "# Existing manual text"
  );
}

function testPrepareReportForAiRunRefreshesManualTextForEvidenceChanges() {
  const controller = Object.create(AnalysisController.prototype);

  controller.currentSession = createAnalysisSession();
  controller.currentSession.report = {
    status: "completed",
    provider: "deepseek",
    model: "deepseek-chat",
    markdown: "# Existing report",
    manualText: "# Existing manual text",
    structured: null,
    rawResponse: "",
    error: null
  };

  controller.prepareReportForAiRun("# Fresh manual text");

  assert.strictEqual(
    controller.currentSession.report.markdown,
    "# Existing report"
  );
  assert.strictEqual(
    controller.currentSession.report.manualText,
    "# Fresh manual text"
  );
}

function testAnalysisSessionCacheCleanupKeepsLatestAndCurrent() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-cache-test-")
  );

  try {
    fs.writeFileSync(path.join(tempDir, "latest.json"), "{}");
    fs.writeFileSync(path.join(tempDir, "current-session.json"), "{}");
    fs.writeFileSync(path.join(tempDir, "old-session.json"), "{}");
    fs.writeFileSync(path.join(tempDir, "old-session.json.tmp"), "{}");

    assert.ok(sumPathBytes(tempDir) > 0);

    const warnings = clearAnalysisSessionFiles(tempDir, "current-session");

    assert.deepStrictEqual(warnings, []);
    assert.strictEqual(fs.existsSync(path.join(tempDir, "latest.json")), true);
    assert.strictEqual(
      fs.existsSync(path.join(tempDir, "current-session.json")),
      true
    );
    assert.strictEqual(
      fs.existsSync(path.join(tempDir, "old-session.json")),
      false
    );
    assert.strictEqual(
      fs.existsSync(path.join(tempDir, "old-session.json.tmp")),
      false
    );
  } finally {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true
    });
  }
}

function testBrowsingHistoryClearByDateAndAll() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-history-test-")
  );

  try {
    const store = new BrowsingHistoryStore({
      filePath: path.join(tempDir, "history.json")
    });

    store.addVisit({
      url: "https://example.com/a",
      title: "Example A",
      visitedAt: "2026-07-23T10:00:00.000Z",
      date: "2026-07-23"
    });
    store.addVisit({
      url: "https://example.com/b",
      title: "Example B",
      visitedAt: "2026-07-22T10:00:00.000Z",
      date: "2026-07-22"
    });

    const initial = store.list();
    assert.strictEqual(initial.items.length, 2);
    assert.deepStrictEqual(initial.dates, ["2026-07-23", "2026-07-22"]);

    const clearedDate = store.clearByDate("2026-07-23");
    assert.strictEqual(clearedDate.clearedCount, 1);
    assert.strictEqual(clearedDate.items.length, 1);
    assert.strictEqual(clearedDate.items[0].url, "https://example.com/b");

    const clearedAll = store.clearAll();
    assert.strictEqual(clearedAll.clearedCount, 1);
    assert.strictEqual(clearedAll.items.length, 0);
  } finally {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true
    });
  }
}

function testBrowsingHistoryMergesNearDuplicateVisits() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-history-test-")
  );

  try {
    const store = new BrowsingHistoryStore({
      filePath: path.join(tempDir, "history.json")
    });

    store.addVisit({
      url: "https://example.com/a",
      title: "Loading",
      visitedAt: "2026-07-23T10:00:00.000Z",
      date: "2026-07-23"
    });
    store.addVisit({
      url: "https://example.com/a",
      title: "Loaded",
      visitedAt: "2026-07-23T10:00:01.000Z",
      date: "2026-07-23"
    });

    const history = store.list();
    assert.strictEqual(history.items.length, 1);
    assert.strictEqual(history.items[0].title, "Loaded");
  } finally {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true
    });
  }
}

function testBrowsingHistoryDeduplicatesSameUrlAcrossTime() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-history-test-")
  );

  try {
    const store = new BrowsingHistoryStore({
      filePath: path.join(tempDir, "history.json")
    });

    store.addVisit({
      url: "https://www.xiaohongshu.com/explore/6a5db2d2000000000f004d78",
      title: "天津医科大学宿舍对比 - 小红书",
      visitedAt: "2026-07-23T03:53:00.000Z",
      date: "2026-07-23"
    });
    store.addVisit({
      url: "https://www.xiaohongshu.com/explore/6a5db2d2000000000f004d78#comments",
      title: "小红书 - 你的生活兴趣社区",
      visitedAt: "2026-07-23T03:55:00.000Z",
      date: "2026-07-23"
    });

    const history = store.list();
    assert.strictEqual(history.items.length, 1);
    assert.strictEqual(
      history.items[0].url,
      "https://www.xiaohongshu.com/explore/6a5db2d2000000000f004d78"
    );
    assert.strictEqual(
      history.items[0].title,
      "天津医科大学宿舍对比 - 小红书"
    );
  } finally {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true
    });
  }
}

function testBrowsingHistoryIgnoresXiaohongshuExploreHome() {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "insighthub-history-test-")
  );

  try {
    const store = new BrowsingHistoryStore({
      filePath: path.join(tempDir, "history.json")
    });

    store.addVisit({
      url: "https://www.xiaohongshu.com/explore",
      title: "小红书 - 你的生活兴趣社区",
      visitedAt: "2026-07-23T03:53:00.000Z",
      date: "2026-07-23"
    });
    store.addVisit({
      url: "https://www.xiaohongshu.com/",
      title: "小红书 - 你的生活兴趣社区",
      visitedAt: "2026-07-23T03:54:00.000Z",
      date: "2026-07-23"
    });

    assert.strictEqual(store.list().items.length, 0);
  } finally {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true
    });
  }
}

function testProviderOptions() {
  const openai = createAiProvider({
    provider: "openai",
    apiKey: "test",
    model: "test-model"
  });
  const qwen = createAiProvider({
    provider: "qwen",
    apiKey: "test",
    model: "qwen-plus"
  });
  const gemini = createAiProvider({
    provider: "gemini",
    apiKey: "test",
    model: "gemini-model"
  });

  assert.strictEqual(openai.baseUrl, "https://api.openai.com/v1");
  assert.strictEqual(
    qwen.baseUrl,
    "https://dashscope.aliyuncs.com/compatible-mode/v1"
  );
  assert.ok(gemini instanceof GeminiProvider);
}

function testImageRecognitionJsonParsing() {
  const parsed = parseJson(`
    \`\`\`json
    {
      "imageType": "map",
      "hasUsefulInformation": true,
      "ocrText": "路线：A 到 B",
      "visualDescription": "图片展示路线地图",
      "facts": ["A 是起点"],
      "methodsOrSteps": ["从 A 沿主路到 B"],
      "recommendations": ["上午出发"],
      "warnings": ["雨天路滑"],
      "uncertainContent": ["右下角小字不清"]
    }
    \`\`\`
  `);
  const analysis = normalizeImageAnalysis(parsed);
  const text = imageAnalysisToText(analysis);

  assert.strictEqual(analysis.imageType, "map");
  assert.ok(text.includes("路线：A 到 B"));
  assert.ok(text.includes("从 A 沿主路到 B"));
}

function testImageRecognitionFallsBackOnBrokenJson() {
  const analysis = parseImageAnalysisContent(`
    {
      "imageType": "text_image",
      "ocrText": "第一行
      第二行,
      "visualDescription": "未闭合
  `);
  const text = imageAnalysisToText(analysis);

  assert.strictEqual(analysis.imageType, "other");
  assert.ok(analysis.ocrText.includes("第一行"));
  assert.ok(text.includes("非严格 JSON"));
  assert.ok(analysis.uncertainContent[0].includes("parse failed"));
}

function testPreferredImageModelSelection() {
  assert.strictEqual(
    selectPreferredImageModel(
      [
        { id: "qwen-plus" },
        { id: "text-embedding-v4" },
        { id: "qwen-vl-plus" }
      ],
      "qwen"
    ),
    "qwen-vl-plus"
  );
  assert.strictEqual(
    selectPreferredImageModel([], "gemini"),
    "gemini-1.5-flash"
  );
}

function testPreferredTextModelSelection() {
  assert.strictEqual(
    selectPreferredTextModel(
      [
        { id: "text-embedding-v4" },
        { id: "qwen-vl-plus" },
        { id: "qwen-plus" }
      ],
      "qwen"
    ),
    "qwen-plus"
  );
  assert.strictEqual(
    selectPreferredTextModel(
      [{ id: "deepseek-reasoner" }, { id: "deepseek-chat" }],
      "deepseek"
    ),
    "deepseek-chat"
  );
  assert.strictEqual(
    selectPreferredTextModel([{ name: "models/gemini-1.5-flash" }], "gemini"),
    "gemini-1.5-flash"
  );
  assert.strictEqual(selectPreferredTextModel([], "openai"), "gpt-4o-mini");
}

function testFullReportExportText() {
  const text = createFullReportText({
    id: "session-1",
    apiKey: "secret-key",
    nested: {
      accessToken: "secret-token"
    },
    report: {
      markdown: "# Final\n\n- **结论**：[来源](https://example.com)\n\n```json\n{\"noise\": true}\n```",
      manualText: "# Manual\n\n- `Manual text`"
    }
  });

  assert.ok(text.includes("InsightHub Full Report"));
  assert.ok(text.includes("Final\n====="));
  assert.ok(text.includes("- 结论：来源 (https://example.com)"));
  assert.strictEqual(text.includes("Manual AI Text"), false);
  assert.strictEqual(text.includes("Manual text"), false);
  assert.strictEqual(text.includes("```"), false);
  assert.strictEqual(text.includes("\"noise\""), false);
  assert.strictEqual(text.includes("\"id\": \"session-1\""), false);
  assert.strictEqual(text.includes("secret-key"), false);
  assert.strictEqual(text.includes("secret-token"), false);
}

function testFullReportRendersJsonReportAsPlainText() {
  const rawJsonReport = JSON.stringify(
    {
      summary: "设计师谢柯在大理双廊改造的院子强调朴素融入村子。",
      authorClaims: [
        {
          claim: "院子面积约700平米。",
          evidenceIds: ["VIDEO-1"]
        }
      ],
      imageFindings: [],
      commentThemes: [
        {
          theme: "价格存在争议。",
          stance: "mixed",
          evidenceIds: ["COMMENT-1"]
        }
      ],
      credibility: {
        assessment: "评论价格说法不一，存在冲突。"
      },
      disputes: ["价格从几千到几万说法不一。"],
      conclusion: "应以官方预订信息为准。",
      limitations: ["未执行外部事实核查。"]
    },
    null,
    2
  );
  const text = createFullReportText({
    report: {
      markdown: rawJsonReport,
      rawResponse: rawJsonReport,
      structured: null
    }
  });

  assert.ok(text.includes("内容概览"));
  assert.ok(text.includes("设计师谢柯在大理双廊改造的院子"));
  assert.ok(text.includes("作者表达"));
  assert.ok(text.includes("- 院子面积约700平米。；VIDEO-1"));
  assert.strictEqual(text.includes("\"summary\""), false);
  assert.strictEqual(text.includes("{"), false);
  assert.strictEqual(text.includes("}"), false);
}

function testFullReportHidesTruncatedJsonReport() {
  const text = createFullReportText({
    report: {
      markdown:
        "{\n  \"summary\": \"摘要\",\n  \"authorClaims\": [],\n  \"imageFindings\": [\n    {\n      \"finding\": \"半截",
      structured: null
    }
  });

  assert.ok(text.includes("AI 报告生成失败"));
  assert.ok(text.includes("Max tokens"));
  assert.strictEqual(text.includes("\"summary\""), false);
  assert.strictEqual(text.includes("\"imageFindings\""), false);
  assert.strictEqual(text.includes("半截"), false);
}

function testFinalReportUsesStructuredDataFirst() {
  const text = createFinalReportPlainText({
    markdown: "{\"summary\":\"raw should not win\"}",
    structured: {
      summary: "结构化内容优先",
      authorClaims: [],
      imageFindings: [],
      commentThemes: [],
      credibility: { assessment: "可信度文本" },
      disputes: [],
      conclusion: "结论文本",
      limitations: []
    }
  });

  assert.ok(text.includes("结构化内容优先"));
  assert.strictEqual(text.includes("raw should not win"), false);
  assert.strictEqual(text.includes("\"summary\""), false);
}

function testMarkdownToPlainText() {
  const text = markdownToPlainText(
    "# 一级标题\n\n## 二级标题\n\n- **粗体** 和 `代码`\n\n| A | B |\n| --- | --- |\n| 1 | 2 |"
  );

  assert.ok(text.includes("一级标题\n===="));
  assert.ok(text.includes("二级标题\n------"));
  assert.ok(text.includes("- 粗体 和 代码"));
  assert.ok(text.includes("A    B"));
  assert.ok(text.includes("1    2"));
  assert.strictEqual(text.includes("|"), false);
  assert.strictEqual(text.includes("**"), false);
  assert.strictEqual(text.includes("`"), false);
}

function testTerminationLogic() {
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: false,
      elapsedMs: 1,
      maxRuntimeMs: 1000,
      scrollCycles: 1,
      maxScrollCycles: 10,
      commentCount: 0,
      maxComments: 100,
      noProgressCycles: 8,
      noProgressThreshold: 8
    }).reason,
    "no-progress"
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: true
    }).reason,
    "cancelled"
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      stopRequested: true
    }).reason,
    "user-stopped"
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: false,
      elapsedMs: 1,
      maxRuntimeMs: 1000,
      scrollCycles: 2,
      maxScrollCycles: 10,
      commentCount: 12,
      maxComments: 100,
      canScrollDown: false,
      noProgressCycles: 1,
      noProgressThreshold: 8
    }).stop,
    false
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: false,
      elapsedMs: 1,
      maxRuntimeMs: 1000,
      scrollCycles: 2,
      maxScrollCycles: 10,
      commentCount: 12,
      maxComments: 100,
      endReached: true,
      noProgressCycles: 1,
      noProgressThreshold: 8
    }).reason,
    "end-of-comments"
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: false,
      elapsedMs: 1,
      maxRuntimeMs: 1000,
      scrollCycles: 2,
      maxScrollCycles: 10,
      commentCount: 12,
      maxComments: 100,
      endReached: true,
      noProgressCycles: 0,
      noProgressThreshold: 8
    }).reason,
    "end-of-comments"
  );
  assert.strictEqual(
    shouldStopCommentLoop({
      cancelled: false,
      elapsedMs: 1,
      maxRuntimeMs: 1000,
      scrollCycles: 2,
      maxScrollCycles: 10,
      commentCount: 12,
      maxComments: 100,
      canScrollDown: false,
      isLoading: true,
      noProgressCycles: 8,
      noProgressThreshold: 8
    }).stop,
    false
  );
}

function testCommentReturnToTopScript() {
  const script = createCommentReturnToTopScript();

  assert.ok(script.includes("scrollTo"));
  assert.ok(script.includes("top: 0"));
  assert.ok(script.includes("findBestCommentScrollContainer"));
}

function testCommentScrollProgressDetection() {
  assert.strictEqual(
    hasCommentScrollProgress(
      {
        containerFound: true,
        scrollTop: 0,
        scrollHeight: 1000,
        clientHeight: 400,
        commentNodeCount: 5,
        textLength: 100
      },
      {
        containerFound: true,
        scrollTop: 320,
        scrollHeight: 1000,
        clientHeight: 400,
        commentNodeCount: 5,
        textLength: 100
      }
    ),
    true
  );
  assert.strictEqual(
    hasCommentScrollProgress(
      {
        containerFound: true,
        scrollTop: 320,
        scrollHeight: 1000,
        clientHeight: 400,
        commentNodeCount: 5,
        textLength: 100
      },
      {
        containerFound: true,
        scrollTop: 320,
        scrollHeight: 1000,
        clientHeight: 400,
        commentNodeCount: 5,
        textLength: 100
      }
    ),
    false
  );
}

function testCommentScrollSnapshotDetectsLoadingText() {
  const script = createCommentScrollSnapshotScript();

  assert.ok(script.includes("isLoading"));
  assert.ok(script.includes("loadingText"));
  assert.ok(script.includes("正在加载"));
  assert.ok(script.includes("endReached"));
  assert.ok(script.includes("没有更多"));
}

function createCommentSnapshot(overrides = {}) {
  return {
    containerFound: true,
    descriptor: "div.comment",
    scrollTop: 0,
    scrollHeight: 1400,
    clientHeight: 500,
    canScrollDown: true,
    commentNodeCount: 8,
    textLength: 300,
    rect: {
      x: 100,
      y: 120,
      width: 420,
      height: 520
    },
    ...overrides
  };
}

async function testCommentScrollUsesDomScriptWithoutKeyboard() {
  const inputEvents = [];
  const executedScripts = [];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async (script) => {
      executedScripts.push(script);
      return {
        before: createCommentSnapshot(),
        after: createCommentSnapshot({
          scrollTop: 420
        }),
        moved: true,
        heightChanged: false,
        commentNodeChanged: false,
        canScrollDown: true,
        containerFound: true,
        descriptor: "div.comment"
      };
    }
  }));

  const result = await agent.scrollCommentsOnce();

  assert.strictEqual(result.domScroll, true);
  assert.strictEqual(result.moved, true);
  assert.deepStrictEqual(inputEvents, []);
  assert.strictEqual(executedScripts.length, 1);
  assert.ok(executedScripts[0].includes("container.scrollBy"));
}

async function testCommentScrollStopsBeforeDomScroll() {
  const inputEvents = [];
  const executedScripts = [];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async (script) => {
      executedScripts.push(script);
      return createCommentSnapshot();
    }
  }));

  const result = await agent.scrollCommentsOnce({
    shouldStop: () => true
  });

  assert.strictEqual(result.stopped, true);
  assert.strictEqual(result.domScroll, true);
  assert.deepStrictEqual(inputEvents, []);
  assert.strictEqual(executedScripts.length, 1);
  assert.ok(executedScripts[0].includes("createCommentScrollSnapshot"));
}

function testCommentScrollScriptScrollsTheContainer() {
  const script = createCommentScrollScript();
  const fasterScript = createCommentScrollScript({
    stepPx: 1300
  });

  assert.ok(script.includes("container.scrollBy"));
  assert.ok(script.includes("container.scrollTop = nextTop"));
  assert.ok(script.includes("WheelEvent"));
  assert.ok(fasterScript.includes("const configuredStep = 1300"));
}

async function testExpandableCommentControlsRecognizeSecondLevelLabels() {
  let executedScript = "";
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    executeJavaScript: async (script) => {
      executedScript = script;
      return {
        clicked: 0,
        containerFound: true
      };
    }
  }));

  await agent.clickExpandableCommentControls();

  assert.ok(executedScript.includes("查看全文"));
  assert.ok(executedScript.includes("展开全文"));
  assert.ok(executedScript.includes("展开更多评论"));
  assert.ok(executedScript.includes("查看全部评论"));
  assert.ok(executedScript.includes("expandablePatterns"));
  assert.ok(executedScript.includes("收起"));
}

async function testExpandVisibleCommentControlsRunsUntilNoMoreControls() {
  const clickedRounds = [2, 1, 0];
  const clickLimits = [];
  const waits = [];
  const controller = Object.create(AnalysisController.prototype);
  controller.commentStopRequested = false;
  controller.browserAgent = {
    clickExpandableCommentControls: async (limit) => {
      clickLimits.push(limit);
      return {
        clicked: clickedRounds.shift()
      };
    },
    waitForDom: async (ms) => {
      waits.push(ms);
    }
  };

  await controller.expandVisibleCommentControls();

  assert.deepStrictEqual(clickLimits, [50, 50, 50]);
  assert.deepStrictEqual(waits, [350, 350, 150]);
}

async function testCommentReturnToTopUsesDomScriptWithoutKeyboard() {
  const inputEvents = [];
  const executedScripts = [];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async (script) => {
      executedScripts.push(script);
      return {
        before: createCommentSnapshot({
          scrollTop: 600
        }),
        after: createCommentSnapshot(),
        moved: true,
        containerFound: true,
        descriptor: "div.comment"
      };
    }
  }));

  const result = await agent.restoreCommentScrollTop();

  assert.strictEqual(result.domScroll, true);
  assert.strictEqual(result.moved, true);
  assert.deepStrictEqual(inputEvents, []);
  assert.strictEqual(executedScripts.length, 1);
  assert.ok(executedScripts[0].includes("container.scrollTo"));
}

async function testCloseImageViewerSkipsEscapeWhenViewerWasNotOpened() {
  const inputEvents = [];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async () => ({
      debug: {
        isViewerRoot: true
      }
    })
  }));

  const result = await agent.closeImageViewer(
    {
      rect: {
        x: 0,
        y: 0,
        width: 500,
        height: 500
      },
      debug: {
        isViewerRoot: true
      }
    },
    "",
    {
      viewerOpened: false
    }
  );

  assert.strictEqual(result.closed, false);
  assert.strictEqual(result.reason, "viewer-was-not-opened");
  assert.deepStrictEqual(inputEvents, []);
}

async function testCloseImageViewerPressesEscape() {
  const inputEvents = [];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async () => ({
      debug: {
        isViewerRoot: false
      }
    })
  }));
  agent.waitForDom = async () => {};

  const result = await agent.closeImageViewer(
    {
      rect: {
        x: 0,
        y: 0,
        width: 500,
        height: 500
      },
      debug: {
        isViewerRoot: true
      }
    },
    "snapshotScript",
    {
      viewerOpened: true
    }
  );

  assert.strictEqual(result.closed, true);
  assert.strictEqual(result.reason, "pressed-escape");
  assert.deepStrictEqual(
    inputEvents.map((event) => event.type),
    ["keyDown", "keyUp"]
  );
  assert.deepStrictEqual(
    inputEvents.map((event) => event.keyCode),
    ["Escape", "Escape"]
  );
}

async function testAdvanceCarouselUsesOnlyRightArrowAndLoadedSnapshot() {
  const inputEvents = [];
  const snapshots = [
    {
      imageFound: true,
      imageLoaded: true,
      signature: "2|3|next.jpg|900|900"
    },
    {
      imageFound: true,
      imageLoaded: true,
      signature: "2|3|next.jpg|900|900"
    }
  ];
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push(event);
    },
    executeJavaScript: async () => snapshots.shift() || snapshots[0]
  }));
  agent.waitForDom = async () => {};

  const result = await agent.advanceCarousel(
    {
      signature: "1|3|current.jpg|900|900",
      nextButtonRect: {
        x: 10,
        y: 10,
        width: 40,
        height: 40
      },
      rootRect: {
        x: 0,
        y: 0,
        width: 500,
        height: 500
      }
    },
    "snapshotScript"
  );

  assert.strictEqual(result.clicked, true);
  assert.strictEqual(result.changed, true);
  assert.strictEqual(result.reason, "keyboard-arrow-right");
  assert.strictEqual(result.snapshot.signature, "2|3|next.jpg|900|900");
  assert.deepStrictEqual(
    inputEvents.map((event) => event.type),
    ["keyDown", "keyUp"]
  );
  assert.deepStrictEqual(
    inputEvents.map((event) => event.keyCode),
    ["Right", "Right"]
  );
}

async function testAdvanceCarouselWaitsForCurrentImageBeforeRightArrow() {
  const inputEvents = [];
  let executeCalls = 0;
  const agent = new BrowserAgent(() => ({
    isDestroyed: () => false,
    focus: () => {},
    sendInputEvent: (event) => {
      inputEvents.push({
        ...event,
        executeCallsAtInput: executeCalls
      });
    },
    executeJavaScript: async () => {
      executeCalls += 1;

      if (executeCalls === 1) {
        return {
          imageFound: true,
          imageLoaded: false,
          signature: "1|3|current.jpg|900|900"
        };
      }

      if (executeCalls === 2) {
        return {
          imageFound: true,
          imageLoaded: true,
          signature: "1|3|current.jpg|900|900"
        };
      }

      return {
        imageFound: true,
        imageLoaded: true,
        signature: "2|3|next.jpg|900|900"
      };
    }
  }));
  agent.waitForDom = async () => {};

  const result = await agent.advanceCarousel(
    {
      imageLoaded: false,
      signature: "1|3|current.jpg|900|900"
    },
    "snapshotScript"
  );

  assert.strictEqual(result.clicked, true);
  assert.strictEqual(result.changed, true);
  assert.strictEqual(result.reason, "keyboard-arrow-right");
  assert.strictEqual(result.snapshot.signature, "2|3|next.jpg|900|900");
  assert.deepStrictEqual(
    inputEvents.map((event) => event.type),
    ["keyDown", "keyUp"]
  );
  assert.strictEqual(inputEvents[0].executeCallsAtInput >= 2, true);
}

function testImageViewerTransitionDetection() {
  assert.strictEqual(
    isLikelyImageViewerTransition(
      {
        imageFound: true,
        rect: {
          width: 360,
          height: 480
        },
        debug: {
          isViewerRoot: true,
          rootSelector: "main.note-detail"
        }
      },
      {
        imageFound: true,
        rect: {
          width: 365,
          height: 480
        },
        debug: {
          isViewerRoot: true,
          rootSelector: "main.note-detail"
        }
      },
      false
    ),
    false
  );
  assert.strictEqual(
    isLikelyImageViewerTransition(
      {
        imageFound: true,
        rect: {
          width: 360,
          height: 480
        },
        debug: {
          isViewerRoot: true,
          rootSelector: "main.note-detail"
        }
      },
      {
        imageFound: true,
        rect: {
          width: 900,
          height: 900
        },
        debug: {
          isViewerRoot: true,
          rootSelector: "div.image-viewer"
        }
      },
      true
    ),
    true
  );
}

async function main() {
  testNormalization();
  testTranslationProgressStepPlacement();
  testBrowserUrlNormalization();
  testMediaPageKeyKeepsCacheOnSameVideo();
  testCommentDeduplication();
  testGeneratedCommentIdsDoNotDestabilizeDeduplication();
  testCommentCollectionDefaultsEnabled();
  testFinalAiAnalysisDefaultsEnabled();
  testDefaultPromptIncludesVideoTranscripts();
  testBilibiliPromptIsIndependentAndActionable();
  testLegacyPromptMigratesOnlyToXiaohongshu();
  testSettingsStoreSavesAndResetsPromptsPerPlatform();
  testTranslationApiProfilesMigrateAndReuseProviderCredentials();
  testAuthorExtractionPrefersVisibleNoteAuthor();
  testEvidenceIds();
  testVideoSegmentEvidenceKeepsTimestamps();
  testManualAiTextIncludesSourceCategories();
  testReportParsingFallback();
  testBilibiliStructuredReportRendersMindMapAndWorkflow();
  testBilibiliManualTextIncludesTimestampedTranscript();
  testBilibiliAiPayloadUsesTimestampedSegmentsWithoutTranscriptDuplication();
  testTruncatedJsonReportParsingFallback();
  testStructuredReportObjectDisputesRenderAsText();
  testAiPayloadIncludesAuthorImages();
  testWhisperTranscriptionNormalization();
  testWhisperProgressLineParsing();
  testSenseVoiceServiceDefaults();
  testVideoProgressFormatting();
  testAnalysisStatusFollowsBilibiliPipeline();
  testVideoUrlSelectionSkipsBlobAndImages();
  testVideoRequestHeadersDropPartialRange();
  testCatCatchVideoCandidateIsPreferred();
  testCatCatchBridgePayloadNormalization();
  testCatCatchBridgeRejectsXhsJavaScript();
  testBilibiliMediaCandidatesMergeMetadataAndRequestHeaders();
  testBilibiliTelemetryEndpointIsNotMedia();
  testMediaToolErrorsHideUrlsAndStayBounded();
  testPublicBilibiliCandidatesHideDownloadSecrets();
  testMediaProbeHeadersReadFullResourceSize();
  testBilibiliSelectionAcceptsOneResource();
  testBilibiliAnalysisSelectionRejectsVideoTracks();
  testStandaloneBilibiliDownloadUsesUserSelectedTracks();
  testStandaloneBilibiliDownloadValidatesAudioCompatibility();
  testStandaloneBilibiliDownloadUiIsIndependent();
  testBilibiliSummaryHidesOnlyAuthorFields();
  testBilibiliReportTabsStayFocused();
  testBilibiliReportActionsIncludeWordExport();
  testBilibiliWordTranscriptExport();
  testStandaloneBilibiliTempPathGuard();
  await testStandaloneBilibiliDownloadSavesWithoutAnalysis();
  testM4sResourcesUseStandardOutputContainers();
  await testAudioDownloadUsesBilibiliFlow();
  testAudioDownloadProgressUpdatesStep();
  await testBilibiliTranscriptionDownloadsUserSelectedAudioTrack();
  await testSpeechRecognitionReusesCachedAudio();
  testAudioCacheIsReleasedOnlyAfterLeavingVideoPage();
  testStaleAudioCachesAreRemovedOnStartup();
  await testBilibiliProbeVerifiesSizeWithoutDownloadingFile();
  await testBilibiliProbeFailureKeepsRecognizedResource();
  await testBilibiliDownloadContinuesPartialResponses();
  testBilibiliMediaSelectorUsesSingleResourceList();
  testVideoTranscriptUsesDedicatedTab();
  testCatCatchBridgeAcceptsBilibiliAudioAndVideo();
  testCatCatchBridgeIgnoresUnavailablePageView();
  testCatCatchBridgeRefreshesPageGetterForReusedSession();
  testMainBrowserLoadingEventsUseSafeGetter();
  testBrowserRevealsPageWhenDomIsReady();
  testBrowserToolbarControlsAndPlatformHomeTargets();
  testHomeAtomReturnsToLastVisitedPage();
  testHomePasteShowsSubmitButtonBeforeNavigation();
  testBrowserHistoryNavigation();
  testBrowserHistoryNavigationGuardsUnavailableHistory();
  testTrackpadSwipeNavigation();
  testTrackpadSwipeIgnoresVerticalAndScrollableGestures();
  testVideoTempCleanupPathGuard();
  testImageTempCleanupPathGuard();
  testMakeUpArtifactCleanupClearsTranscriptForModelRerun();
  testAnalysisResetClearsCurrentSession();
  await testBilibiliStartContinuesFromTranscriptToAiReport();
  await testManualImageRunDoesNotRunOcrAndGeneratesReport();
  await testManualAuthorRunGeneratesReport();
  testManualAiPrerequisiteUsesFinishedEvidenceSteps();
  testPrepareReportForAiRunPreservesManualTextForFinalAi();
  testPrepareReportForAiRunRefreshesManualTextForEvidenceChanges();
  testAnalysisSessionCacheCleanupKeepsLatestAndCurrent();
  testBrowsingHistoryClearByDateAndAll();
  testBrowsingHistoryMergesNearDuplicateVisits();
  testBrowsingHistoryDeduplicatesSameUrlAcrossTime();
  testBrowsingHistoryIgnoresXiaohongshuExploreHome();
  testProviderOptions();
  testImageRecognitionJsonParsing();
  testImageRecognitionFallsBackOnBrokenJson();
  testPreferredImageModelSelection();
  testPreferredTextModelSelection();
  testFullReportExportText();
  testFullReportRendersJsonReportAsPlainText();
  testFullReportHidesTruncatedJsonReport();
  testFinalReportUsesStructuredDataFirst();
  testMarkdownToPlainText();
  testTerminationLogic();
  testCommentReturnToTopScript();
  testCommentScrollProgressDetection();
  testCommentScrollSnapshotDetectsLoadingText();
  await testCommentScrollUsesDomScriptWithoutKeyboard();
  await testCommentScrollStopsBeforeDomScroll();
  testCommentScrollScriptScrollsTheContainer();
  await testExpandableCommentControlsRecognizeSecondLevelLabels();
  await testExpandVisibleCommentControlsRunsUntilNoMoreControls();
  await testCommentReturnToTopUsesDomScriptWithoutKeyboard();
  await testCloseImageViewerSkipsEscapeWhenViewerWasNotOpened();
  await testCloseImageViewerPressesEscape();
  await testAdvanceCarouselUsesOnlyRightArrowAndLoadedSnapshot();
  await testAdvanceCarouselWaitsForCurrentImageBeforeRightArrow();
  testImageViewerTransitionDetection();

  console.log("All tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
