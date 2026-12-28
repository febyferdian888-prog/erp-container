"use client";

import { useEffect } from "react";

let wanted = "";
let watching = false;

const apply = () => { if (wanted && document.title !== wanted) document.title = wanted; };

/** Next streams the layout's general title in late, over the one set here, so the page's own title is put back. */
export function usePageTitle(title: string) {
  useEffect(() => {
    const mine = `${title} · ERP MDA`;
    wanted = mine;
    apply();
    if (!watching) {
      watching = true;
      new MutationObserver(apply).observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    }
    return () => { if (wanted === mine) wanted = ""; };
  }, [title]);
}
