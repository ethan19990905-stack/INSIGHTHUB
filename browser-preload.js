const TRACKPAD_NAVIGATION_CHANNEL = "browser:trackpad-navigate";
const DEFAULT_SWIPE_THRESHOLD = 180;
const DEFAULT_DOMINANCE_RATIO = 2.5;
const DEFAULT_IDLE_MS = 90;
const DEFAULT_COOLDOWN_MS = 700;

function canElementScrollHorizontally(element, deltaX) {
  if (!element || element.nodeType !== 1 || !deltaX) {
    return false;
  }

  const maxScrollLeft = element.scrollWidth - element.clientWidth;

  if (maxScrollLeft <= 1) {
    return false;
  }

  const ownerDocument = element.ownerDocument;

  if (!ownerDocument || !ownerDocument.defaultView) {
    return false;
  }

  const isDocumentScroller = ownerDocument.scrollingElement === element;
  const style = ownerDocument.defaultView.getComputedStyle(element);
  const overflowX = style.overflowX;
  const isScrollable =
    isDocumentScroller || /^(auto|scroll|overlay)$/.test(overflowX);

  if (!isScrollable) {
    return false;
  }

  if (style.direction === "rtl") {
    return true;
  }

  const edgeTolerance = 1;

  if (deltaX < 0 && element.scrollLeft > edgeTolerance) {
    return true;
  }

  if (
    deltaX > 0 &&
    element.scrollLeft < maxScrollLeft - edgeTolerance
  ) {
    return true;
  }

  return /^(contain|none)$/.test(style.overscrollBehaviorX);
}

function canScrollHorizontally(event, deltaX) {
  const path =
    typeof event.composedPath === "function"
      ? event.composedPath()
      : [];

  if (path.length > 0) {
    return path.some((element) => {
      return canElementScrollHorizontally(element, deltaX);
    });
  }

  let element = event.target;

  while (element) {
    if (canElementScrollHorizontally(element, deltaX)) {
      return true;
    }

    element = element.parentElement;
  }

  return false;
}

function createTrackpadSwipeDetector(options = {}) {
  const navigate =
    typeof options.navigate === "function" ? options.navigate : () => {};
  const canScroll =
    typeof options.canScroll === "function"
      ? options.canScroll
      : canScrollHorizontally;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const threshold = Number(options.threshold || DEFAULT_SWIPE_THRESHOLD);
  const dominanceRatio = Number(
    options.dominanceRatio || DEFAULT_DOMINANCE_RATIO
  );
  const idleMs = Number(options.idleMs || DEFAULT_IDLE_MS);
  const cooldownMs = Number(options.cooldownMs || DEFAULT_COOLDOWN_MS);
  let accumulatedX = 0;
  let accumulatedY = 0;
  let blocked = false;
  let finishTimer = null;
  let cooldownUntil = 0;

  function clearFinishTimer() {
    if (finishTimer) {
      clearTimeout(finishTimer);
      finishTimer = null;
    }
  }

  function reset() {
    clearFinishTimer();
    accumulatedX = 0;
    accumulatedY = 0;
    blocked = false;
  }

  function finish() {
    clearFinishTimer();

    const horizontalDistance = Math.abs(accumulatedX);
    const verticalDistance = Math.abs(accumulatedY);
    const isHorizontal =
      horizontalDistance >= threshold &&
      horizontalDistance > verticalDistance * dominanceRatio;
    const direction = accumulatedX < 0 ? "back" : "forward";

    accumulatedX = 0;
    accumulatedY = 0;

    if (blocked || !isHorizontal || now() < cooldownUntil) {
      blocked = false;
      return false;
    }

    blocked = false;
    cooldownUntil = now() + cooldownMs;
    navigate(direction);
    return true;
  }

  function scheduleFinish() {
    clearFinishTimer();
    finishTimer = setTimeout(finish, idleMs);
  }

  function handleWheel(event) {
    const deltaX = Number(event && event.deltaX);
    const deltaY = Number(event && event.deltaY);
    const isPixelScroll = !event || event.deltaMode === 0;

    if (
      !event ||
      !isPixelScroll ||
      event.ctrlKey ||
      event.shiftKey ||
      !Number.isFinite(deltaX) ||
      !Number.isFinite(deltaY)
    ) {
      reset();
      return false;
    }

    if (!deltaX && !deltaY) {
      return false;
    }

    if (now() < cooldownUntil) {
      reset();
      return false;
    }

    accumulatedX += deltaX;
    accumulatedY += deltaY;

    if (canScroll(event, deltaX)) {
      blocked = true;
    }

    scheduleFinish();
    return true;
  }

  return {
    dispose: reset,
    finish,
    handleWheel,
    reset
  };
}

function installTrackpadSwipeNavigation() {
  if (
    typeof process === "undefined" ||
    process.type !== "renderer" ||
    process.platform !== "darwin" ||
    typeof window === "undefined"
  ) {
    return;
  }

  const { ipcRenderer } = require("electron");
  const detector = createTrackpadSwipeDetector({
    navigate: (direction) => {
      ipcRenderer.send(TRACKPAD_NAVIGATION_CHANNEL, direction);
    }
  });

  window.addEventListener("wheel", detector.handleWheel, {
    capture: true,
    passive: true
  });
  window.addEventListener("unload", detector.dispose, { once: true });
}

installTrackpadSwipeNavigation();

if (typeof module !== "undefined") {
  module.exports = {
    canElementScrollHorizontally,
    canScrollHorizontally,
    createTrackpadSwipeDetector
  };
}
