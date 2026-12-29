import { useEffect } from "react";

/** O iPhone não encolhe a página quando o teclado abre. Aqui a altura acompanha. */
export function useViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      const open = window.innerHeight - viewport.height > 150 && viewport.scale === 1;
      root.classList.toggle("keyboard-open", open);
      if (open) {
        root.style.setProperty("--app-height", `${viewport.height}px`);
        root.style.setProperty("--keyboard", `${keyboard}px`);
        if (!document.querySelector("dialog[open]")) window.scrollTo(0, 0);
      } else {
        root.style.removeProperty("--app-height");
        root.style.removeProperty("--keyboard");
      }
    };
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
}
