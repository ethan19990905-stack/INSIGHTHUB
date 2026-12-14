const crypto = require("crypto");
const { ANALYSIS_STEPS, STEP_STATES } = require("./constants");

function createSessionId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
}

function createProgress() {
  const steps = {};

  for (const step of ANALYSIS_STEPS) {
    steps[step] = {
      state: STEP_STATES.PENDING,
      detail: "Pending",
      current: 0,
      total: null,
      error: null
    };
  }

  return {
    currentStep: "",
    status: "idle",
    startedAt: "",
    finishedAt: null,
    steps
  };
}

function createAnalysisSession(platform = "xiaohongshu") {
  return {
    sessionId: createSessionId(),
    source: {
      platform,
      url: "",
      title: "",
      author: "",
      authorText: ""
    },
    mediaSelection: {
      status: "idle",
      candidates: [],
      selectedCandidateId: "",
      retainMediaFile: false,
      retainedPath: "",
      error: null
    },
    audio: {
      status: "idle",
      cacheAvailable: false,
      sizeBytes: 0,
      format: "",
      sourceKind: "",
      error: null
    },
    images: [],
    videos: [],
    comments: [],
    evidence: [],
    report: {
      status: "pending",
      provider: "",
      model: "",
      markdown: "",
      manualText: "",
      structured: null,
      rawResponse: "",
      error: null
    },
    progress: createProgress(),
    warnings: [],
    errors: [],
    logs: []
  };
}

function cloneSerializable(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = {
  cloneSerializable,
  createAnalysisSession,
  createProgress,
  createSessionId
};
