import { useState } from "react";
import { useClearLog, useCodeLog } from "../../api/hooks";
import { useAppState, useDispatch } from "../../state/app-state";
import { Button, CodeBlock, CopyButton } from "../ui/ui";

/** Bottom drawer: the R code behind the current view, and the session log. */
export function CodeDrawer() {
  const { drawer, code } = useAppState();
  const dispatch = useDispatch();
  const [tab, setTab] = useState<"view" | "log">("view");
  const [height, setHeight] = useState(220);
  const log = useCodeLog(drawer && tab === "log");
  const clear = useClearLog();

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = height;
    const move = (ev: MouseEvent) => setHeight(Math.max(80, Math.min(window.innerHeight - 120, h0 - (ev.clientY - y0))));
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  return (
    <div className="shrink-0 border-t border-stone-300 bg-stone-100">
      {drawer && <div className="h-1 cursor-row-resize hover:bg-sky-300" onMouseDown={startResize} />}
      <div className="flex items-center gap-1 px-1.5 py-0.5">
        <Button size="xs" variant="ghost" onClick={() => dispatch({ type: "drawer" })}>
          {drawer ? "▾" : "▴"} R code
        </Button>
        {drawer && (
          <>
            <Button size="xs" active={tab === "view"} onClick={() => setTab("view")}>
              this view
            </Button>
            <Button size="xs" active={tab === "log"} onClick={() => setTab("log")}>
              session log {log.data ? `(${log.data.entries.length})` : ""}
            </Button>
            <span className="ml-2 truncate font-mono text-[11px] text-stone-500">
              {tab === "view" ? code?.title : log.data?.path}
            </span>
            <span className="ml-auto flex gap-1">
              {tab === "view" && code && <CopyButton text={code.code} />}
              {tab === "log" && log.data && (
                <>
                  <CopyButton text={log.data.script} label="Copy script" />
                  <Button size="xs" onClick={() => clear.mutate()}>
                    Clear
                  </Button>
                </>
              )}
            </span>
          </>
        )}
        {!drawer && code && (
          <span className="truncate font-mono text-[11px] text-stone-500">
            {code.code
              .split("\n")
              .filter((l) => l.trim() && !l.trim().startsWith("#"))
              .map((l) => l.trim())
              .join(" ")}
          </span>
        )}
      </div>
      {drawer && (
        <div style={{ height }} className="overflow-auto px-1.5 pb-1.5">
          {tab === "view" ? (
            code ? (
              <CodeBlock code={code.code} className="min-h-full" />
            ) : (
              <div className="text-xs text-stone-500">Open a dataset to see the code behind each view.</div>
            )
          ) : (
            <CodeBlock code={log.data?.script ?? "# loading…"} className="min-h-full" />
          )}
        </div>
      )}
    </div>
  );
}
