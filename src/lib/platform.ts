/** Whether shortcuts read "Option" and "⌘" (Apple) or "Alt" and "Ctrl" (everything else). */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
