function isUsableWebContents(webContents) {
  return Boolean(
    webContents &&
    typeof webContents.isDestroyed === "function" &&
    !webContents.isDestroyed()
  );
}

function getBrowserNavigationState(webContents) {
  if (!isUsableWebContents(webContents)) {
    return {
      canGoBack: false,
      canGoForward: false
    };
  }

  const navigationHistory = webContents.navigationHistory;

  if (!navigationHistory) {
    return {
      canGoBack: false,
      canGoForward: false
    };
  }

  return {
    canGoBack: navigationHistory.canGoBack(),
    canGoForward: navigationHistory.canGoForward()
  };
}

function navigateBrowserHistory(webContents, direction) {
  if (
    !isUsableWebContents(webContents)
  ) {
    return false;
  }

  const navigationHistory = webContents.navigationHistory;
  const isBack = direction === "back";
  const isForward = direction === "forward";

  if (!navigationHistory || (!isBack && !isForward)) {
    return false;
  }

  const canNavigate = isBack
    ? navigationHistory.canGoBack()
    : navigationHistory.canGoForward();

  if (!canNavigate) {
    return false;
  }

  if (isBack) {
    navigationHistory.goBack();
  } else {
    navigationHistory.goForward();
  }

  return true;
}

function getBrowserHistoryDirectionForSwipe(direction) {
  if (direction === "right") {
    return "back";
  }

  if (direction === "left") {
    return "forward";
  }

  return "";
}

function navigateBrowserHistoryForSwipe(webContents, direction) {
  return navigateBrowserHistory(
    webContents,
    getBrowserHistoryDirectionForSwipe(direction)
  );
}

function reloadBrowserPage(webContents) {
  if (
    !isUsableWebContents(webContents) ||
    typeof webContents.reload !== "function"
  ) {
    return false;
  }

  webContents.reload();
  return true;
}

module.exports = {
  getBrowserHistoryDirectionForSwipe,
  getBrowserNavigationState,
  navigateBrowserHistory,
  navigateBrowserHistoryForSwipe,
  reloadBrowserPage
};
