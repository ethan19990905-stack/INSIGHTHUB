const INSIGHTHUB_CAT_CATCH_BRIDGE_URL =
  "http://127.0.0.1:51377/cat-catch/media";

function insightHubSendMedia(info) {
  try {
    if (!info || !info.url) {
      return;
    }

    const sourceText = [
      info.webUrl,
      info.initiator,
      info.url
    ].join(" ");

    if (
      !/xiaohongshu\.com|xhscdn|sns-video|bilibili\.com|b23\.tv|bilivideo\.(?:com|cn)/i.test(
        sourceText
      )
    ) {
      return;
    }

    fetch(INSIGHTHUB_CAT_CATCH_BRIDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        source: "cat-catch",
        capturedAt: Date.now(),
        info
      })
    }).catch(() => {});
  } catch {
    // Keep Cat Catch behavior unchanged if InsightHub is not listening.
  }
}
