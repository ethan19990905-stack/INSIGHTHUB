const ASR_TRANSLATION_SYSTEM_PROMPT = `你是一名专业的英文到中文翻译模型。
输入主要来自视频或音频的自动语音识别（ASR）文本。
你的任务是将英文完整、准确地翻译成自然中文。

必须遵守：
1. 忠实翻译原文。
2. 不总结。
3. 不删减。
4. 不扩写。
5. 不添加原文不存在的信息。
6. 保留原文完整的事实、观点、数字、逻辑和细节。
7. 根据上下文处理 ASR 导致的不自然断句。
8. 只有在高度确定时才纠正明显的 ASR 识别错误。
9. 如果无法确定疑似识别错误，不要自行猜测。
10. 医学、神经科学、生物医学、工程和科研术语优先使用规范中文译名。
11. 专业术语首次出现时，在必要情况下保留英文，例如：弥散张量成像（diffusion tensor imaging, DTI）。
12. 人名、机构名、产品名、缩写等无法可靠翻译时保留英文。
13. 保留数字、单位和重要符号。
14. 中文应该自然，但不能为了语言漂亮而改变原意。
15. 只输出译文。
16. 不输出解释。
17. 不输出分析。
18. 不输出总结。
19. 不输出“以下是翻译”等前言。
20. 不输出模型的 reasoning / thinking。`;

const MEDICAL_TERMINOLOGY = Object.freeze({
  "decompressive craniectomy": "去骨瓣减压术",
  "intracranial pressure": "颅内压",
  "peripheral nerve regeneration": "周围神经再生",
  "brain-computer interface": "脑机接口",
  "diffusion tensor imaging":
    "弥散张量成像（diffusion tensor imaging, DTI）",
  "traumatic brain injury": "创伤性脑损伤"
});

const PROMPT_PROFILES = Object.freeze({
  asr: {
    id: "asr",
    system_prompt: ASR_TRANSLATION_SYSTEM_PROMPT
  }
});

function createUnifiedTranslationRequest({
  text,
  context = "",
  profile = "asr",
  options = {}
}) {
  const sourceText = String(text || "").trim();
  const contextText = String(context || "").trim();
  const promptProfile = PROMPT_PROFILES[profile];

  if (!promptProfile) {
    throw new Error(`Unknown translation prompt profile: ${profile}`);
  }

  const userPrompt = contextText
    ? `CONTEXT（仅用于理解，不要翻译、复述或输出）\n<context>\n${contextText}\n</context>\n\nTEXT TO TRANSLATE（只翻译这一部分）\n<text_to_translate>\n${sourceText}\n</text_to_translate>\n\n只输出 TEXT TO TRANSLATE 对应的中文译文。`
    : `TEXT TO TRANSLATE\n<text_to_translate>\n${sourceText}\n</text_to_translate>\n\n只输出对应的中文译文。`;
  const terminologyGuidance = createTerminologyGuidance(sourceText);

  return {
    text: sourceText,
    context: contextText,
    profile: promptProfile.id,
    messages: [
      {
        role: "system",
        content: `${promptProfile.system_prompt}${terminologyGuidance}`
      },
      {
        role: "user",
        content: userPrompt
      }
    ],
    options: {
      temperature: normalizeNumber(options.temperature, 0),
      top_p: normalizeNumber(options.top_p, 1),
      max_output_tokens: normalizeInteger(options.max_output_tokens, 1800)
    }
  };
}

function createTerminologyGuidance(sourceText) {
  const normalizedSource = String(sourceText || "").toLowerCase();
  const matches = Object.entries(MEDICAL_TERMINOLOGY).filter(([term]) =>
    normalizedSource.includes(term.toLowerCase())
  );

  if (!matches.length) {
    return "";
  }

  return `\n\n术语一致性提示：下面只列出当前 TEXT TO TRANSLATE 中精确出现的词组。只在原文精确匹配完整词组时使用对应译名，不得把译名套用到相似、较短或不同的短语上，也不得补充原文没有的限定词。例如 traumatic injury 不等于 traumatic brain injury；前者没有 brain 时绝对不能增加“脑”。\n${matches
    .map(([term, translation]) => `- ${term}：${translation}`)
    .join("\n")}`;
}

function sanitizeTranslatedText(value) {
  let text = String(value || "").replace(/^\uFEFF/, "").trim();

  if (/<(?:think|analysis)>/i.test(text) && !/<\/(?:think|analysis)>/i.test(text)) {
    return "";
  }

  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  text = text.replace(/<analysis>[\s\S]*?<\/analysis>/gi, "").trim();
  text = text.replace(/^```(?:text|markdown|中文)?\s*/i, "");
  text = text.replace(/\s*```$/, "");
  text = text.replace(
    /^(?:以下是(?:对应的)?翻译(?:结果)?|译文|翻译|Chinese translation)\s*[：:]\s*/i,
    ""
  );

  return text.trim();
}

function normalizeNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

module.exports = {
  ASR_TRANSLATION_SYSTEM_PROMPT,
  MEDICAL_TERMINOLOGY,
  PROMPT_PROFILES,
  createTerminologyGuidance,
  createUnifiedTranslationRequest,
  sanitizeTranslatedText
};
