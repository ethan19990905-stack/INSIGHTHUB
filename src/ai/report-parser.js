function tryParseStructuredReport(text, options = {}) {
  const value = String(text || "").trim();

  if (!value) {
    return {
      structured: null,
      markdown: "",
      warning: "AI response was empty."
    };
  }

  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : value;

  try {
    const structured = JSON.parse(candidate);

    return {
      structured,
      markdown: renderStructuredReportMarkdown(structured, options),
      warning: null
    };
  } catch {
    if (looksLikeStructuredReportJson(candidate)) {
      return {
        structured: null,
        markdown: renderInvalidStructuredReportMarkdown(),
        warning:
          "AI response looked like structured JSON but could not be parsed; it may have been truncated."
      };
    }

    return {
      structured: null,
      markdown: value,
      warning: "AI response was not valid structured JSON; using Markdown fallback."
    };
  }
}

function renderStructuredReportMarkdown(report, options = {}) {
  if (!report || typeof report !== "object") {
    return "";
  }

  if (isBilibiliReport(report, options)) {
    return renderBilibiliReportMarkdown(report);
  }

  const lines = [];
  lines.push("# 内容概览");
  lines.push("");
  lines.push(report.summary || "");
  lines.push("");
  lines.push("# 作者表达");
  lines.push("");
  for (const item of report.authorClaims || []) {
    lines.push(`- ${formatKnowledgeItem(item, ["claim", "statement", "content", "summary"])}`);
  }
  lines.push("");
  lines.push("# 图片信息");
  lines.push("");
  for (const item of report.imageFindings || []) {
    lines.push(`- ${formatKnowledgeItem(item, ["finding", "description", "content", "summary"])}`);
  }
  lines.push("");
  lines.push("# 评论区分析");
  lines.push("");
  for (const item of report.commentThemes || []) {
    lines.push(`- ${formatKnowledgeItem(item, ["theme", "statement", "content", "summary"])}`);
  }
  lines.push("");
  lines.push("# 可信度分析");
  lines.push("");
  lines.push((report.credibility && report.credibility.assessment) || "");
  lines.push("");
  lines.push("# 争议与不确定性");
  lines.push("");
  for (const item of report.disputes || []) {
    lines.push(`- ${formatKnowledgeItem(item, ["topic", "issue", "statement", "summary", "content"])}`);
  }
  lines.push("");
  lines.push("# 综合结论");
  lines.push("");
  lines.push(report.conclusion || "");
  lines.push("");
  lines.push("# 局限性");
  lines.push("");
  for (const item of report.limitations || []) {
    lines.push(`- ${formatKnowledgeItem(item, ["limitation", "issue", "reason", "content", "summary"])}`);
  }

  return lines.join("\n").trim();
}

function renderBilibiliReportMarkdown(report) {
  const lines = [];
  lines.push("# 视频目标");
  lines.push("");
  lines.push(formatFieldValue(report.goal) || "视频未明确说明。");
  lines.push("");
  lines.push("# 完成标准");
  lines.push("");
  appendBulletItems(lines, report.successCriteria, ["criterion", "item", "content"]);
  lines.push("");
  lines.push("# 文字版思维导图");
  lines.push("");
  const mindMapLines = renderMindMapNodes(report.mindMap || []);

  if (mindMapLines.length) {
    lines.push(formatFieldValue(report.goal) || "核心目标");
    lines.push(...mindMapLines);
  } else {
    lines.push("视频没有提供足够信息生成思维导图。");
  }

  lines.push("");
  lines.push("# 执行前准备");
  lines.push("");
  appendBulletItems(lines, report.prerequisites, ["item", "name", "content"]);
  lines.push("");
  lines.push("# 可直接照做的操作流程");
  lines.push("");
  appendWorkflows(lines, report.workflows || report.workflow || []);
  lines.push("");
  lines.push("# 条件分支与替代方案");
  lines.push("");
  appendBulletItems(lines, report.decisionBranches, ["condition", "title", "content"]);
  lines.push("");
  lines.push("# 常见错误与解决方法");
  lines.push("");
  appendBulletItems(lines, report.commonProblems, ["problem", "title", "content"]);
  lines.push("");
  lines.push("# 最终检查清单");
  lines.push("");
  appendChecklist(lines, report.finalChecklist);
  lines.push("");
  lines.push("# 视频未说明或无法确认的信息");
  lines.push("");
  appendBulletItems(lines, report.missingInformation, ["item", "content", "issue"]);

  return lines.join("\n").trim();
}

function isBilibiliReport(report, options = {}) {
  return (
    String(options.platform || "").toLowerCase() === "bilibili" ||
    Object.prototype.hasOwnProperty.call(report, "mindMap") ||
    Object.prototype.hasOwnProperty.call(report, "workflows") ||
    Object.prototype.hasOwnProperty.call(report, "successCriteria")
  );
}

function renderMindMapNodes(nodes, prefix = "") {
  const values = Array.isArray(nodes) ? nodes : [];
  const lines = [];

  values.forEach((node, index) => {
    const last = index === values.length - 1;
    const connector = last ? "└── " : "├── ";
    const label = typeof node === "string"
      ? node.trim()
      : formatFieldValue(
          node && (node.topic || node.title || node.name || node.content)
        );

    if (!label) {
      return;
    }

    lines.push(`${prefix}${connector}${label}`);

    if (node && typeof node === "object" && !Array.isArray(node)) {
      const children = Array.isArray(node.children) ? node.children : [];
      lines.push(
        ...renderMindMapNodes(children, `${prefix}${last ? "    " : "│   "}`)
      );
    }
  });

  return lines;
}

function appendBulletItems(lines, items, preferredKeys = []) {
  const values = Array.isArray(items) ? items : [];

  if (!values.length) {
    lines.push("- 视频未说明。");
    return;
  }

  for (const item of values) {
    const value = formatKnowledgeItem(item, preferredKeys);

    if (value) {
      lines.push(`- ${value}`);
    }
  }

  if (lines[lines.length - 1] === "") {
    lines.push("- 视频未说明。");
  }
}

function appendChecklist(lines, items) {
  const values = Array.isArray(items) ? items : [];

  if (!values.length) {
    lines.push("- [ ] 视频未提供检查项。");
    return;
  }

  for (const item of values) {
    const value = formatKnowledgeItem(item, ["item", "criterion", "content"]);

    if (value) {
      lines.push(`- [ ] ${value}`);
    }
  }
}

function appendWorkflows(lines, workflows) {
  const values = Array.isArray(workflows) ? workflows : [];

  if (!values.length) {
    lines.push("视频没有提供足够信息形成可执行流程。");
    return;
  }

  for (const [workflowIndex, workflow] of values.entries()) {
    const value = workflow && typeof workflow === "object" ? workflow : {};
    const name = formatFieldValue(value.name || value.title) ||
      `流程 ${workflowIndex + 1}`;
    lines.push(`## ${name}`);
    lines.push("");

    if (hasMeaningfulValue(value.applicableConditions)) {
      lines.push(`适用条件：${formatFieldValue(value.applicableConditions)}`);
      lines.push("");
    }

    const steps = Array.isArray(value.steps) ? value.steps : [];

    if (!steps.length) {
      lines.push("视频没有提供该流程的具体步骤。");
      lines.push("");
      continue;
    }

    for (const [stepIndex, step] of steps.entries()) {
      appendWorkflowStep(lines, step, stepIndex + 1);
    }
  }
}

function appendWorkflowStep(lines, step, fallbackNumber) {
  const value = step && typeof step === "object" ? step : {};
  const number = value.step || fallbackNumber;
  const title = formatFieldValue(value.title || value.action) || "执行操作";
  const evidenceIds = normalizeStringList(
    value.evidenceIds || value.evidence_ids || value.sourceIds || value.source_ids
  );
  const fields = [
    ["目的", value.purpose],
    ["前置条件", value.prerequisites],
    ["操作", value.actions],
    ["参数或要求", value.parameters],
    ["预期结果", value.expectedResult],
    ["验证方法", value.verification],
    ["失败处理", value.failureHandling],
    ["来源", evidenceIds]
  ];

  lines.push(`### 步骤 ${number}：${title}`);
  lines.push("");

  for (const [label, fieldValue] of fields) {
    if (!hasMeaningfulValue(fieldValue)) {
      continue;
    }

    if (Array.isArray(fieldValue)) {
      lines.push(`- ${label}：`);
      for (const item of fieldValue) {
        const text = formatFieldValue(item);
        if (text) {
          lines.push(`  - ${text}`);
        }
      }
    } else {
      lines.push(`- ${label}：${formatFieldValue(fieldValue)}`);
    }
  }

  lines.push("");
}

function renderInvalidStructuredReportMarkdown() {
  return [
    "# AI 报告生成失败",
    "",
    "AI 返回了疑似结构化 JSON，但内容不完整或格式错误，InsightHub 无法生成最终报告。",
    "",
    "# 建议处理",
    "",
    "- 调高 AI Provider 中的 Max tokens 后重新运行最终 AI 分析。",
    "- 如果输入内容很多，可以减少输入范围或提高模型的上下文与输出上限后重试。"
  ].join("\n");
}

function looksLikeStructuredReportJson(value) {
  const text = String(value || "").trim();

  if (!text || !/^\{/.test(text)) {
    return false;
  }

  return [
    "\"summary\"",
    "\"authorClaims\"",
    "\"imageFindings\"",
    "\"commentThemes\"",
    "\"credibility\"",
    "\"conclusion\"",
    "\"goal\"",
    "\"mindMap\"",
    "\"workflows\"",
    "\"successCriteria\""
  ].some((key) => text.includes(key));
}

function formatKnowledgeItem(item, preferredKeys = []) {
  if (item === null || item === undefined) {
    return "";
  }

  if (typeof item === "string") {
    return item.trim();
  }

  if (typeof item !== "object") {
    return String(item);
  }

  if (Array.isArray(item)) {
    return item
      .map((value) => formatKnowledgeItem(value))
      .filter(Boolean)
      .join("；");
  }

  const evidenceIds = normalizeStringList(
    item.evidenceIds || item.evidence_ids || item.sourceIds || item.source_ids
  );
  const parts = [];

  for (const key of preferredKeys) {
    if (hasMeaningfulValue(item[key])) {
      parts.push(formatFieldValue(item[key]));
      break;
    }
  }

  for (const [key, value] of Object.entries(item)) {
    if (isMetadataKey(key) || preferredKeys.includes(key) || !hasMeaningfulValue(value)) {
      continue;
    }
    parts.push(`${humanizeKey(key)}：${formatFieldValue(value)}`);
  }

  if (evidenceIds.length) {
    parts.push(evidenceIds.join(" "));
  }

  return parts.filter(Boolean).join("；");
}

function formatFieldValue(value) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value !== "object") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => formatFieldValue(item))
      .filter(Boolean)
      .join("；");
  }

  return Object.entries(value)
    .filter(([, childValue]) => hasMeaningfulValue(childValue))
    .map(([childKey, childValue]) => `${humanizeKey(childKey)}：${formatFieldValue(childValue)}`)
    .join("；");
}

function normalizeStringList(value) {
  if (!value) {
    return [];
  }

  const values = Array.isArray(value) ? value : [value];
  return values
    .map((item) => formatFieldValue(item))
    .map((item) => item.trim())
    .filter(Boolean);
}

function hasMeaningfulValue(value) {
  if (value === null || value === undefined) {
    return false;
  }

  if (typeof value === "string") {
    return value.trim().length > 0;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasMeaningfulValue(item));
  }

  if (typeof value === "object") {
    return Object.values(value).some((item) => hasMeaningfulValue(item));
  }

  return true;
}

function isMetadataKey(key) {
  return [
    "evidenceIds",
    "evidence_ids",
    "sourceIds",
    "source_ids",
    "id"
  ].includes(key);
}

function humanizeKey(key) {
  const labels = {
    topic: "主题",
    issue: "问题",
    statement: "说法",
    claim: "主张",
    finding: "发现",
    theme: "主题",
    stance: "立场",
    reason: "理由",
    reasons: "理由",
    conditions: "适用条件",
    applicableConditions: "适用条件",
    opposingView: "反方观点",
    opposingReason: "反方理由",
    supportingView: "支持观点",
    supportingReason: "支持理由",
    uncertainty: "不确定性",
    source: "来源",
    sources: "来源",
    respondsTo: "回应对象",
    responds_to: "回应对象",
    details: "具体要求",
    action: "操作",
    result: "结果",
    recommendedWhen: "适用场景",
    expectedResult: "预期结果",
    verification: "验证方法",
    failureHandling: "失败处理",
    solution: "解决方法",
    cause: "原因",
    parameters: "参数或要求",
    prerequisites: "前置条件",
    purpose: "目的"
  };

  return labels[key] || key;
}

module.exports = {
  formatKnowledgeItem,
  looksLikeStructuredReportJson,
  renderInvalidStructuredReportMarkdown,
  renderStructuredReportMarkdown,
  tryParseStructuredReport
};
