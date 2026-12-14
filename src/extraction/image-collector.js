const crypto = require("crypto");

function createCarouselSnapshotScript() {
  return `
    (() => {
      function cleanText(value) {
        return String(value || "").replace(/\\s+/g, " ").trim();
      }

      function isVisible(element) {
        if (!element) {
          return false;
        }

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);

        return (
          rect.width > 80 &&
          rect.height > 80 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < window.innerHeight &&
          rect.left < window.innerWidth &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity || 1) > 0.05
        );
      }

      function scoreRoot(element) {
        if (!element || !isVisible(element)) {
          return -1;
        }

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const text = [
          element.className,
          element.id,
          element.getAttribute("aria-label"),
          element.getAttribute("role")
        ].join(" ").toLowerCase();
        const images = Array.from(element.querySelectorAll("img")).filter(isVisible);
        let score = 0;

        if (/dialog|modal|viewer|preview|lightbox|overlay|mask|大图|查看图片/.test(text)) {
          score += 80;
        }

        if (style.position === "fixed" || style.position === "sticky") {
          score += 45;
        }

        if (Number(style.zIndex || 0) > 10) {
          score += 25;
        }

        if (/swiper|carousel|slider|slide|media|note/.test(text)) {
          score += 20;
        }

        score += Math.min(images.length, 10) * 4;
        score += Math.min(rect.width * rect.height / 10000, 40);

        if (cleanText(element.innerText || element.textContent).includes("评论")) {
          score -= 25;
        }

        return score;
      }

      function findCarouselRoot() {
        const selectors = [
          "[role='dialog']",
          "[class*='viewer' i]",
          "[class*='preview' i]",
          "[class*='modal' i]",
          "[class*='overlay' i]",
          "[class*='lightbox' i]",
          "[class*='mask' i]",
          "[class*='carousel' i]",
          "[class*='swiper' i]",
          "[class*='slider' i]",
          "[class*='slide' i]",
          "[class*='media' i]",
          "[class*='note' i] [class*='image' i]",
          "article",
          "main"
        ];
        const candidates = [];

        for (const selector of selectors) {
          candidates.push(...document.querySelectorAll(selector));
        }

        candidates.push(
          ...Array.from(document.querySelectorAll("div, section")).filter((element) => {
            const style = window.getComputedStyle(element);

            return (
              (style.position === "fixed" || style.position === "sticky") &&
              element.querySelector("img")
            );
          })
        );

        const unique = Array.from(new Set(candidates));
        unique.sort((a, b) => scoreRoot(b) - scoreRoot(a));

        return unique[0] || null;
      }

      function parseSrcset(value) {
        return String(value || "")
          .split(",")
          .map((part) => {
            const pieces = part.trim().split(/\\s+/);
            const url = pieces[0] || "";
            const descriptor = pieces[1] || "";
            const width = descriptor.endsWith("w")
              ? Number(descriptor.slice(0, -1))
              : descriptor.endsWith("x")
                ? Number(descriptor.slice(0, -1)) * 1000
                : 0;
            return { url, width };
          })
          .filter((item) => item.url)
          .sort((a, b) => b.width - a.width);
      }

      function resolveUrl(value) {
        if (!value) {
          return "";
        }

        try {
          return new URL(value, window.location.href).toString();
        } catch {
          return "";
        }
      }

      function backgroundImageUrl(element) {
        if (!element) {
          return "";
        }

        const match = window
          .getComputedStyle(element)
          .backgroundImage
          .match(/url\\(["']?(.+?)["']?\\)/);

        return match ? resolveUrl(match[1]) : "";
      }

      function bestImageSource(img) {
        if (!img) {
          return {
            src: "",
            sourceType: "none"
          };
        }

        if (img.currentSrc) {
          return {
            src: resolveUrl(img.currentSrc),
            sourceType: "currentSrc"
          };
        }

        const srcset = parseSrcset(img.getAttribute("srcset"));

        if (srcset[0]) {
          return {
            src: resolveUrl(srcset[0].url),
            sourceType: "srcset"
          };
        }

        if (img.src || img.getAttribute("data-src")) {
          return {
            src: resolveUrl(img.src || img.getAttribute("data-src")),
            sourceType: "src"
          };
        }

        return {
          src: backgroundImageUrl(img),
          sourceType: "background"
        };
      }

      function bestMediaSource(element) {
        if (!element) {
          return {
            src: "",
            sourceType: "none",
            rawSrc: "",
            currentSrc: "",
            srcset: ""
          };
        }

        if (element.tagName && element.tagName.toLowerCase() === "img") {
          return {
            ...bestImageSource(element),
            rawSrc: element.getAttribute("src") || "",
            currentSrc: element.currentSrc || "",
            srcset: element.getAttribute("srcset") || ""
          };
        }

        return {
          src: backgroundImageUrl(element),
          sourceType: "background",
          rawSrc: "",
          currentSrc: "",
          srcset: ""
        };
      }

      function visibleImageInRoot(root) {
        if (!root) {
          return null;
        }

        const images = Array.from(root.querySelectorAll("img"))
          .filter((img) => {
            if (!isVisible(img)) {
              return false;
            }

            const rect = img.getBoundingClientRect();
            const text = [
              img.alt,
              img.className,
              img.parentElement && img.parentElement.className
            ].join(" ").toLowerCase();

            if (/avatar|emoji|icon|头像|表情|评论/.test(text)) {
              return false;
            }

            return rect.width >= 180 && rect.height >= 180;
          })
          .sort((a, b) => {
            const ar = a.getBoundingClientRect();
            const br = b.getBoundingClientRect();
            return br.width * br.height - ar.width * ar.height;
          });

        return images[0] || null;
      }

      function visibleBackgroundInRoot(root) {
        if (!root) {
          return null;
        }

        const elements = Array.from(root.querySelectorAll("div, figure, picture, section"))
          .filter((element) => {
            if (!isVisible(element)) {
              return false;
            }

            const rect = element.getBoundingClientRect();

            return rect.width >= 180 && rect.height >= 180 && backgroundImageUrl(element);
          })
          .sort((a, b) => {
            const ar = a.getBoundingClientRect();
            const br = b.getBoundingClientRect();
            return br.width * br.height - ar.width * ar.height;
          });

        return elements[0] || null;
      }

      function parseCounter(root) {
        const text = cleanText(root ? root.innerText || root.textContent : "");
        const match = text.match(/(\\d+)\\s*[/／]\\s*(\\d+)/);

        if (!match) {
          return {
            current: null,
            total: null
          };
        }

        return {
          current: Number(match[1]),
          total: Number(match[2])
        };
      }

      function findNextButton(root) {
        if (!root) {
          return null;
        }

        const candidates = Array.from(root.querySelectorAll("button, [role='button'], .next, [class*='next' i]"));

        return candidates.find((button) => {
          const rect = button.getBoundingClientRect();
          const style = window.getComputedStyle(button);
          const buttonVisible =
            rect.width > 0 &&
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.right > 0 &&
            rect.top < window.innerHeight &&
            rect.left < window.innerWidth &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity || 1) > 0.05;

          if (!buttonVisible) {
            return false;
          }

          const label = cleanText(
            button.innerText ||
              button.textContent ||
              button.getAttribute("aria-label") ||
              button.getAttribute("title") ||
              button.className
          ).toLowerCase();
          const disabled =
            button.disabled ||
            button.getAttribute("aria-disabled") === "true" ||
            /disabled/.test(String(button.className).toLowerCase());

          if (disabled) {
            return false;
          }

          return /next|下一|后|右|arrow/.test(label);
        }) || null;
      }

      function rectFromElement(element) {
        if (!element) {
          return null;
        }

        const rect = element.getBoundingClientRect();

        return {
          x: Math.max(0, Math.round(rect.x)),
          y: Math.max(0, Math.round(rect.y)),
          width: Math.max(1, Math.round(rect.width)),
          height: Math.max(1, Math.round(rect.height))
        };
      }

      function describeElement(element) {
        if (!element) {
          return "";
        }

        return [
          element.tagName ? element.tagName.toLowerCase() : "",
          element.id ? "#" + element.id : "",
          element.className ? "." + String(element.className).trim().replace(/\\s+/g, ".").slice(0, 140) : ""
        ].join("");
      }

      const root = findCarouselRoot();
      const media = visibleImageInRoot(root) || visibleBackgroundInRoot(root);
      const source = bestMediaSource(media);
      const rootStyle = root ? window.getComputedStyle(root) : null;
      const rootText = root
        ? [
            root.className,
            root.id,
            root.getAttribute("aria-label"),
            root.getAttribute("role")
          ].join(" ").toLowerCase()
        : "";
      const isViewerRoot = Boolean(
        root &&
          (
            /dialog|modal|viewer|preview|lightbox|overlay|mask|大图|查看图片/.test(rootText) ||
            root.getAttribute("role") === "dialog" ||
            (rootStyle && rootStyle.position === "fixed" && Number(rootStyle.zIndex || 0) > 10)
          )
      );
      const imageLoaded = media && media.tagName && media.tagName.toLowerCase() === "img"
        ? Boolean(media.complete && media.naturalWidth > 10 && media.naturalHeight > 10)
        : Boolean(media);
      const rect = media
        ? media.getBoundingClientRect()
        : root
          ? root.getBoundingClientRect()
          : null;
      const counter = parseCounter(root);
      const nextButton = findNextButton(root);
      const counterShowsNext = Boolean(
        counter.current &&
          counter.total &&
          counter.current < counter.total
      );
      const signature = [
        counter.current || "",
        counter.total || "",
        source.src || "",
        rect ? Math.round(rect.width) : "",
        rect ? Math.round(rect.height) : ""
      ].join("|");

      return {
        rootFound: Boolean(root),
        imageFound: Boolean(media),
        src: source.src,
        sourceType: source.sourceType,
        width: media ? media.naturalWidth || media.width || Math.round(rect.width) : null,
        height: media ? media.naturalHeight || media.height || Math.round(rect.height) : null,
        imageLoaded,
        rect: rectFromElement(media || root),
        rootRect: rectFromElement(root),
        nextButtonRect: rectFromElement(nextButton),
        counter,
        hasNext: Boolean(nextButton) || counterShowsNext,
        signature,
        debug: {
          rootClass: root ? String(root.className || "") : "",
          rootSelector: describeElement(root),
          rootPosition: rootStyle ? rootStyle.position : "",
          rootZIndex: rootStyle ? rootStyle.zIndex : "",
          isViewerRoot,
          mediaSelector: describeElement(media),
          nearestAncestor: describeElement(media && media.parentElement),
          imageClass: media ? String(media.className || "") : "",
          imageAlt: media ? String(media.alt || "") : "",
          imageSrc: source.rawSrc,
          imageCurrentSrc: source.currentSrc,
          imageSrcset: source.srcset,
          visible: media ? isVisible(media) : false,
          imageLoaded,
          classification: media ? "author-carousel-visible-image" : "not-found",
          duplicateBasis: signature
        }
      };
    })();
  `;
}

function createClickNextCarouselScript() {
  return `
    (() => {
      function cleanText(value) {
        return String(value || "").replace(/\\s+/g, " ").trim();
      }

      function isVisible(element) {
        if (!element) {
          return false;
        }

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      }

      function centerPoint(element) {
        const rect = element && element.getBoundingClientRect
          ? element.getBoundingClientRect()
          : {
              left: 0,
              top: 0,
              width: window.innerWidth,
              height: window.innerHeight
            };

        return {
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          left: Math.round(rect.left),
          right: Math.round(rect.right || rect.left + rect.width),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      }

      function dispatchKeyboardNext(target) {
        const eventInit = {
          key: "ArrowRight",
          code: "ArrowRight",
          keyCode: 39,
          which: 39,
          bubbles: true,
          cancelable: true
        };

        (target || document.body).dispatchEvent(new KeyboardEvent("keydown", eventInit));
        document.dispatchEvent(new KeyboardEvent("keydown", eventInit));
        window.dispatchEvent(new KeyboardEvent("keydown", eventInit));

        return {
          clicked: true,
          reason: "keyboard-arrow-right"
        };
      }

      function dispatchSwipeNext(target) {
        const point = centerPoint(target);
        const startX = Math.min(point.right - 20, point.x + Math.max(80, point.width * 0.3));
        const endX = Math.max(point.left + 20, point.x - Math.max(80, point.width * 0.3));
        const y = point.y;
        const eventTarget = document.elementFromPoint(startX, y) || target || document.body;

        if (typeof PointerEvent === "function") {
          const pointerBase = {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true,
            clientY: y
          };

          eventTarget.dispatchEvent(new PointerEvent("pointerdown", {
            ...pointerBase,
            clientX: startX
          }));
          eventTarget.dispatchEvent(new PointerEvent("pointermove", {
            ...pointerBase,
            clientX: Math.round((startX + endX) / 2)
          }));
          eventTarget.dispatchEvent(new PointerEvent("pointermove", {
            ...pointerBase,
            clientX: endX
          }));
          eventTarget.dispatchEvent(new PointerEvent("pointerup", {
            ...pointerBase,
            clientX: endX
          }));
        }

        eventTarget.dispatchEvent(new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true,
          clientX: startX,
          clientY: y
        }));
        eventTarget.dispatchEvent(new MouseEvent("mousemove", {
          bubbles: true,
          cancelable: true,
          clientX: endX,
          clientY: y
        }));
        eventTarget.dispatchEvent(new MouseEvent("mouseup", {
          bubbles: true,
          cancelable: true,
          clientX: endX,
          clientY: y
        }));

        return {
          clicked: true,
          reason: "swipe-left"
        };
      }

      function scoreRoot(element) {
        if (!element || !isVisible(element)) {
          return -1;
        }

        const rect = element.getBoundingClientRect();
        const text = cleanText(element.innerText || element.textContent);
        const attrs = [
          element.className,
          element.id,
          element.getAttribute("aria-label")
        ].join(" ").toLowerCase();
        const images = Array.from(element.querySelectorAll("img")).filter(isVisible);
        let score = 0;

        if (/swiper|carousel|slider|slide|media|note/.test(attrs)) {
          score += 20;
        }

        score += Math.min(images.length, 10) * 4;
        score += Math.min(rect.width * rect.height / 10000, 40);

        if (text.includes("评论")) {
          score -= 25;
        }

        return score;
      }

      const roots = Array.from(new Set(Array.from(document.querySelectorAll(
        "[class*='carousel' i], [class*='swiper' i], [class*='slider' i], [class*='slide' i], [class*='media' i], [class*='note' i] [class*='image' i], article, main"
      ))));
      roots.sort((a, b) => scoreRoot(b) - scoreRoot(a));
      const root = roots[0] || document.body;
      const candidates = Array.from(root.querySelectorAll("button, [role='button'], .next, [class*='next' i]"));
      const nextButton = candidates.find((button) => {
        const label = cleanText(
          button.innerText ||
            button.textContent ||
            button.getAttribute("aria-label") ||
            button.getAttribute("title") ||
            button.className
        ).toLowerCase();
        const disabled =
          button.disabled ||
          button.getAttribute("aria-disabled") === "true" ||
          /disabled/.test(String(button.className).toLowerCase());

        return isVisible(button) && !disabled && /next|下一|后|右|arrow/.test(label);
      });

      if (!nextButton) {
        const active = document.activeElement || root || document.body;
        dispatchKeyboardNext(active);
        return dispatchSwipeNext(root);
      }

      nextButton.click();

      return {
        clicked: true,
        reason: "clicked"
      };
    })();
  `;
}

function createSnapshotId(snapshot, fallbackIndex) {
  const key = [
    snapshot.src,
    snapshot.signature,
    snapshot.width,
    snapshot.height,
    fallbackIndex
  ].join("|");

  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function normalizeCarouselImage(snapshot, index) {
  const hash = createSnapshotId(snapshot, index);

  return {
    id: `image-${index + 1}`,
    index,
    src: snapshot.src || "",
    resolvedSrc: snapshot.src || "",
    sourceType: snapshot.sourceType || "unknown",
    width: snapshot.width || null,
    height: snapshot.height || null,
    rect: snapshot.rect || null,
    hash,
    ocrText: "",
    ocrStatus: "pending",
    error: null,
    debug: snapshot.debug || {}
  };
}

module.exports = {
  createCarouselSnapshotScript,
  createClickNextCarouselScript,
  normalizeCarouselImage
};
