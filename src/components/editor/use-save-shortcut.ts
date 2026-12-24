import { useEffect } from "react";

/** ⌘S / Ctrl+S from anywhere on the screen, unless a closer handler already took the keystroke. */
export function useSaveShortcut(save: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function saveFromKeyboard(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s" || event.defaultPrevented) return;
      event.preventDefault();
      save();
    }
    window.addEventListener("keydown", saveFromKeyboard);
    return () => window.removeEventListener("keydown", saveFromKeyboard);
  }, [enabled, save]);
}
