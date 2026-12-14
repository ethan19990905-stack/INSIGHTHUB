function createTranslationResult(values = {}) {
  const inputTokens = nullableNumber(values.input_tokens);
  const outputTokens = nullableNumber(values.output_tokens);

  return {
    translated_text: String(values.translated_text || ""),
    provider: String(values.provider || ""),
    model: String(values.model || ""),
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: nullableNumber(values.total_tokens),
    estimated_cost: nullableNumber(values.estimated_cost),
    elapsed_time: nullableNumber(values.elapsed_time),
    metadata:
      values.metadata && typeof values.metadata === "object"
        ? values.metadata
        : null
  };
}

function aggregateUsage(results) {
  return {
    input_tokens: sumCompleteField(results, "input_tokens"),
    output_tokens: sumCompleteField(results, "output_tokens"),
    total_tokens: sumCompleteField(results, "total_tokens"),
    estimated_cost: sumCompleteField(results, "estimated_cost")
  };
}

function sumCompleteField(results, field) {
  if (!results.length) {
    return null;
  }

  const values = results.map((result) => nullableNumber(result[field]));

  if (values.some((value) => value === null)) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0);
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

module.exports = {
  aggregateUsage,
  createTranslationResult,
  nullableNumber
};
