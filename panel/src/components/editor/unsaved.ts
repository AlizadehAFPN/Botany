"use client";

import { useEffect } from "react";

/**
 * Asks before leaving the page while any editor has unsaved changes: on reload or close (the
 * browser's own question) and on links inside the panel.
 */
let dirtyEditors = 0;
const MESSAGE = "تغییرهایی که ذخیره نکرده‌ای از بین می‌روند. از صفحه بیرون می‌روی؟";

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirtyEditors > 0) e.preventDefault();
}

function onClick(e: MouseEvent) {
  if (dirtyEditors === 0 || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
  if (!window.confirm(MESSAGE)) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}

export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    dirtyEditors++;
    if (dirtyEditors === 1) {
      window.addEventListener("beforeunload", onBeforeUnload);
      document.addEventListener("click", onClick, true);
    }
    return () => {
      dirtyEditors--;
      if (dirtyEditors === 0) {
        window.removeEventListener("beforeunload", onBeforeUnload);
        document.removeEventListener("click", onClick, true);
      }
    };
  }, [dirty]);
}
