const {
  app,
  BrowserWindow,
  Menu,
  WebContentsView
} = require("electron");

const path = require("path");
const {
  PAGE_MARGIN,
  PANEL_WIDTH,
  STATUS_BAR_HEIGHT,
  TOOLBAR_HEIGHT
} = require("./src/shared/constants");
const { AnalysisController } = require("./src/main/analysis-controller");
const {
  BilibiliDownloadController
} = require("./src/main/bilibili-download-controller");
const { CatCatchBridge } = require("./src/main/cat-catch-bridge");
const { SettingsStore } = require("./src/main/settings-store");
const { BrowsingHistoryStore } = require("./src/main/browsing-history-store");
const { registerIpcHandlers } = require("./src/main/ipc-handlers");
const {
  getBrowserHistoryDirectionForSwipe,
  getBrowserNavigationState,
  navigateBrowserHistory,
  reloadBrowserPage
} = require("./src/main/browser-navigation");
const {
  isSafeHttpUrl,
  normalizeHttpUrl
} = require("./src/main/url-utils");

let mainWindow = null;
let browserView = null;
let analysisController = null;
let bilibiliDownloadController = null;
let catCatchBridge = null;
let settingsStore = null;
let browsingHistoryStore = null;
let handlersRegistered = false;
let panelOpen = false;
let historyMenuBottom = 0;
let homeMode = true;

app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");

function sendBrowserStatus(status) {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed()
  ) {
    return;
  }

  mainWindow.webContents.send("browser-status", status);
}

function getBrowserNavigationControlState() {
  const webContents = getCurrentBrowserWebContents();
  const historyState = getBrowserNavigationState(webContents);
  const currentUrl = webContents ? webContents.getURL() : "";

  return {
    ...historyState,
    canReload: Boolean(
      !homeMode &&
      currentUrl &&
      currentUrl !== "about:blank"
    )
  };
}

function sendBrowserNavigationState() {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed()
  ) {
    return;
  }

  mainWindow.webContents.send(
    "browser-navigation-state",
    getBrowserNavigationControlState()
  );
}

function sendBrowserNavigationAction(action, source) {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed()
  ) {
    return;
  }

  mainWindow.webContents.send("browser-navigation-action", {
    action,
    source
  });
}

function controlBrowserNavigation(action, source = "button") {
  const webContents = getCurrentBrowserWebContents();
  let success = false;

  if (action === "back" || action === "forward") {
    success = navigateBrowserHistory(webContents, action);
  } else if (action === "reload" && !homeMode) {
    success = reloadBrowserPage(webContents);
  }

  if (success) {
    sendBrowserNavigationAction(action, source);
  }

  const state = getBrowserNavigationControlState();
  sendBrowserNavigationState();

  return {
    success,
    action,
    state
  };
}

function sendBrowsingHistoryUpdate(history) {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed()
  ) {
    return;
  }

  mainWindow.webContents.send("browsing-history-update", history);
}

function getCurrentBrowserWebContents() {
  const webContents = browserView && browserView.webContents;

  if (!webContents || webContents.isDestroyed()) {
    return null;
  }

  return webContents;
}

function getCurrentBrowserPageUrl() {
  const webContents = getCurrentBrowserWebContents();

  if (!webContents) {
    return "";
  }

  return webContents.getURL();
}

function attachEditableContextMenu(webContents) {
  webContents.on("context-menu", (_event, params) => {
    if (!params.isEditable) {
      return;
    }

    const editFlags = params.editFlags || {};
    const menu = Menu.buildFromTemplate([
      {
        label: "剪切",
        role: "cut",
        enabled: Boolean(editFlags.canCut)
      },
      {
        label: "复制",
        role: "copy",
        enabled: Boolean(editFlags.canCopy)
      },
      {
        label: "粘贴",
        role: "paste",
        enabled: Boolean(editFlags.canPaste)
      },
      { type: "separator" },
      {
        label: "全选",
        role: "selectAll",
        enabled: Boolean(editFlags.canSelectAll)
      }
    ]);

    menu.popup({ window: mainWindow });
  });
}

function handleAnalysisPageNavigation(url) {
  if (
    analysisController &&
    typeof analysisController.handleBrowserNavigation === "function"
  ) {
    analysisController.handleBrowserNavigation(url);
  }
}

function updateBrowserBounds() {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    !getCurrentBrowserWebContents()
  ) {
    return;
  }

  const [windowWidth, windowHeight] = mainWindow.getContentSize();

  const reservedPanelWidth = panelOpen
    ? PANEL_WIDTH + PAGE_MARGIN
    : 0;

  const browserY = Math.max(TOOLBAR_HEIGHT, historyMenuBottom);

  const browserWidth = Math.max(
    300,
    windowWidth - PAGE_MARGIN * 2 - reservedPanelWidth
  );

  const browserHeight = Math.max(
    200,
    windowHeight -
      browserY -
      STATUS_BAR_HEIGHT -
      PAGE_MARGIN
  );

  browserView.setBounds({
    x: PAGE_MARGIN + reservedPanelWidth,
    y: browserY,
    width: browserWidth,
    height: browserHeight
  });
}

async function loadBrowserUrl(input) {
  const webContents = getCurrentBrowserWebContents();

  if (!webContents) {
    throw new Error("Browser view is not ready.");
  }

  const url = normalizeHttpUrl(input);

  homeMode = false;
  browserView.setVisible(false);

  sendBrowserStatus({
    state: "loading",
    message: `正在打开：${url}`,
    url
  });
  sendBrowserNavigationState();

  let resolveDomReady;
  const domReadyPromise = new Promise((resolve) => {
    resolveDomReady = resolve;
    webContents.once("dom-ready", resolveDomReady);
  });

  try {
    const loadPromise = webContents.loadURL(url);

    // Media-heavy sites can keep network activity alive after their page is
    // already usable. Let the navigation IPC finish as soon as the DOM is
    // ready instead of waiting indefinitely for every request to settle.
    await Promise.race([loadPromise, domReadyPromise]);

    if (!homeMode) {
      browserView.setVisible(true);
    }

    return {
      success: true,
      url: getCurrentBrowserPageUrl()
    };
  } catch (error) {
    console.error("Failed to load URL:", error);

    homeMode = true;
    browserView.setVisible(false);

    sendBrowserStatus({
      state: "error",
      message: "页面加载失败",
      url
    });
    sendBrowserNavigationState();

    throw error;
  } finally {
    webContents.removeListener("dom-ready", resolveDomReady);
  }
}

function showBrowserHome() {
  const webContents = getCurrentBrowserWebContents();

  homeMode = true;
  historyMenuBottom = 0;
  handleAnalysisPageNavigation("about:blank");

  if (browserView) {
    browserView.setVisible(false);
  }

  if (webContents) {
    webContents.stop();

    if (webContents.getURL() && webContents.getURL() !== "about:blank") {
      webContents.loadURL("about:blank").catch((error) => {
        console.error("Failed to release browser page:", error);
      });
    }
  }

  sendBrowserStatus({
    state: "home",
    message: "粘贴网址即可打开",
    url: ""
  });
  sendBrowserNavigationState();

  return {
    success: true
  };
}

async function inspectCurrentPage() {
  const webContents = getCurrentBrowserWebContents();

  if (!webContents) {
    throw new Error("Browser view is not available.");
  }

  return webContents.executeJavaScript(`
    (() => {
      const html = document.documentElement
        ? document.documentElement.outerHTML
        : "";

      const visibleText = document.body
        ? document.body.innerText
        : "";

      return {
        url: window.location.href,
        title: document.title || "",
        htmlLength: html.length,
        visibleTextLength: visibleText.length,
        inspectedAt: new Date().toISOString()
      };
    })();
  `);
}

function recordCurrentBrowserHistory() {
  const webContents = getCurrentBrowserWebContents();

  if (!browsingHistoryStore || !webContents) {
    return;
  }

  const url = webContents.getURL();
  const title = webContents.getTitle();
  const history = browsingHistoryStore.addVisit({
    url,
    title
  });

  sendBrowsingHistoryUpdate(history);
}

function setPanelState(isOpen) {
  panelOpen = Boolean(isOpen);
  updateBrowserBounds();

  return {
    success: true,
    isOpen: panelOpen
  };
}

function setHistoryMenuState(options = {}) {
  const isOpen = Boolean(options.isOpen);
  const bottom = Number(options.bottom || 0);

  historyMenuBottom =
    isOpen && Number.isFinite(bottom)
      ? Math.max(TOOLBAR_HEIGHT, Math.ceil(bottom) + PAGE_MARGIN)
      : 0;
  updateBrowserBounds();

  return {
    success: true,
    isOpen,
    browserTop: Math.max(TOOLBAR_HEIGHT, historyMenuBottom)
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "InsightHub",
    backgroundColor: "#050505",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  });

  attachEditableContextMenu(mainWindow.webContents);
  mainWindow.loadFile("index.html");

  browserView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "browser-preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      partition: "persist:insighthub",
      backgroundThrottling: false
    }
  });
  const browserWebContents = browserView.webContents;
  let lastGestureNavigationAt = 0;

  function navigateFromGesture(direction, isNativeSwipe = false) {
    const now = Date.now();

    if (now - lastGestureNavigationAt < 700) {
      return false;
    }

    const historyDirection = isNativeSwipe
      ? getBrowserHistoryDirectionForSwipe(direction)
      : direction;
    const result = controlBrowserNavigation(historyDirection, "gesture");
    const didNavigate = result.success;

    if (didNavigate) {
      lastGestureNavigationAt = now;
    }

    return didNavigate;
  }

  mainWindow.contentView.addChildView(browserView);
  browserView.setBackgroundColor("#ffffff");
  browserView.setVisible(false);

  if (catCatchBridge) {
    catCatchBridge.attachToSession(browserWebContents.session, {
      getPageUrl: getCurrentBrowserPageUrl
    });
  }

  browserWebContents.setWindowOpenHandler(({ url }) => {
    loadBrowserUrl(url).catch((error) => {
      console.error("Failed to open new-window URL:", error);
    });

    return { action: "deny" };
  });

  browserWebContents.on("will-navigate", (event, url) => {
    if (isSafeHttpUrl(url)) {
      return;
    }

    event.preventDefault();
    sendBrowserStatus({
      state: "warning",
      message: "已阻止不安全的网页地址",
      url: getCurrentBrowserPageUrl()
    });
  });

  browserWebContents.on(
    "ipc-message",
    (_event, channel, direction) => {
      if (
        channel !== "browser:trackpad-navigate" ||
        !["back", "forward"].includes(direction)
      ) {
        return;
      }

      navigateFromGesture(direction);
    }
  );

  browserWebContents.on("did-start-loading", () => {
    if (homeMode) {
      return;
    }

    const url = getCurrentBrowserPageUrl();

    sendBrowserStatus({
      state: "loading",
      message: "正在加载页面……",
      url
    });
    sendBrowserNavigationState();
  });

  browserWebContents.on("dom-ready", () => {
    if (homeMode) {
      return;
    }

    browserView.setVisible(true);

    sendBrowserStatus({
      state: "ready",
      message: "页面已打开",
      url: getCurrentBrowserPageUrl()
    });
    sendBrowserNavigationState();
  });

  browserWebContents.on("did-stop-loading", () => {
    if (homeMode) {
      return;
    }

    browserView.setVisible(true);
    recordCurrentBrowserHistory();

    sendBrowserStatus({
      state: "ready",
      message: "页面加载完成",
      url: getCurrentBrowserPageUrl()
    });
    sendBrowserNavigationState();
  });

  browserWebContents.on("did-navigate", (_event, url) => {
    handleAnalysisPageNavigation(url);
    sendBrowserNavigationState();
  });

  browserWebContents.on(
    "did-navigate-in-page",
    (_event, url, isMainFrame) => {
      if (!isMainFrame || homeMode) {
        return;
      }

      handleAnalysisPageNavigation(url);

      recordCurrentBrowserHistory();

      sendBrowserStatus({
        state: "ready",
        message: "页面地址已更新",
        url
      });
      sendBrowserNavigationState();
    }
  );

  browserWebContents.on(
    "did-fail-load",
    (
      _event,
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame
    ) => {
      if (!isMainFrame || errorCode === -3 || homeMode) {
        return;
      }

      homeMode = true;
      browserView.setVisible(false);

      sendBrowserStatus({
        state: "error",
        message: `加载失败：${errorDescription}`,
        url: validatedURL
      });
      sendBrowserNavigationState();
    }
  );

  mainWindow.on("resize", updateBrowserBounds);

  mainWindow.on("swipe", (event, direction) => {
    const didNavigate = navigateFromGesture(direction, true);

    if (didNavigate) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.once("did-finish-load", async () => {
    mainWindow.webContents.send("analysis-settings", settingsStore.read());
    updateBrowserBounds();
    showBrowserHome();
  });

  mainWindow.on("closed", () => {
    if (analysisController) {
      analysisController.dispose();
    }
    browserView = null;
    mainWindow = null;
    panelOpen = false;
    historyMenuBottom = 0;
    homeMode = true;
  });
}

app.whenReady().then(() => {
  settingsStore = new SettingsStore();
  browsingHistoryStore = new BrowsingHistoryStore();
  catCatchBridge = new CatCatchBridge();
  catCatchBridge.start();
  createWindow();
  analysisController = new AnalysisController({
    getBrowserWebContents: () => {
      return getCurrentBrowserWebContents();
    },
    sendUpdate: (session) => {
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        !mainWindow.webContents.isDestroyed()
      ) {
        mainWindow.webContents.send("analysis-update", session);
      }
    },
    catCatchBridge
  });
  bilibiliDownloadController = new BilibiliDownloadController({
    getBrowserWebContents: () => {
      return getCurrentBrowserWebContents();
    },
    sendUpdate: (state) => {
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        !mainWindow.webContents.isDestroyed()
      ) {
        mainWindow.webContents.send("bilibili-download-update", state);
      }
    },
    catCatchBridge
  });

  if (!handlersRegistered) {
    registerIpcHandlers({
      mainWindow: () => mainWindow,
      analysisController,
      bilibiliDownloadController,
      settingsStore,
      browsingHistoryStore,
      getCurrentSession: () => analysisController.getCurrentSession(),
      getBrowserSessions: () => {
        return [
          mainWindow &&
          !mainWindow.isDestroyed() &&
          !mainWindow.webContents.isDestroyed()
            ? mainWindow.webContents.session
            : null,
          getCurrentBrowserWebContents()
            ? getCurrentBrowserWebContents().session
            : null
        ].filter(Boolean);
      },
      navigate: loadBrowserUrl,
      showHome: showBrowserHome,
      inspectPage: inspectCurrentPage,
      setPanelOpen: setPanelState,
      setHistoryMenuOpen: setHistoryMenuState,
      controlBrowser: controlBrowserNavigation
    });
    handlersRegistered = true;
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (analysisController) {
    analysisController.dispose();
  }

  if (bilibiliDownloadController) {
    bilibiliDownloadController.cancel();
  }

  if (catCatchBridge) {
    catCatchBridge.stop();
  }
});
