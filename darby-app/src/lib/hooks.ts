import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDispatch } from "../state/app-state";

/** Track an element's content width. */
export function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setWidth(Math.floor(e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Publish the R code behind the current view to the code drawer. */
export function useViewCode(title: string, code: string | null | undefined) {
  const dispatch = useDispatch();
  useEffect(() => {
    if (code) dispatch({ type: "code", code: { title, code } });
  }, [title, code, dispatch]);
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
