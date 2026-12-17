import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useDatasets, useSession } from "./api/hooks";
import { ApiError } from "./api/client";
import { CodeDrawer } from "./components/code/CodeDrawer";
import { DatasetView } from "./components/DatasetView";
import { ImportDialog } from "./components/import/ImportDialog";
import { Sidebar } from "./components/Sidebar";
import { Button } from "./components/ui/ui";
import { fmtNum } from "./lib/format";
import { AppStateProvider, useAppState, useDispatch } from "./state/app-state";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, staleTime: 60_000, retry: 1 },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppStateProvider>
        <Shell />
      </AppStateProvider>
    </QueryClientProvider>
  );
}

function Shell() {
  const { open, active, importOpen } = useAppState();
  const dispatch = useDispatch();
  const datasets = useDatasets();
  const [sideW, setSideW] = useState(() => Number(localStorage.getItem("darby-side-w")) || 230);

  // drop tabs for datasets that no longer exist
  useEffect(() => {
    if (datasets.data) dispatch({ type: "closeMissing", ids: datasets.data.map((d) => d.id) });
  }, [datasets.data, dispatch]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = sideW;
    const move = (ev: MouseEvent) => setSideW(Math.max(160, Math.min(480, w0 + ev.clientX - x0)));
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      setSideW((w) => {
        localStorage.setItem("darby-side-w", String(w));
        return w;
      });
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const nameOf = (id: string) => datasets.data?.find((d) => d.id === id)?.name ?? id;

  return (
    <div className="flex h-screen flex-col text-stone-800">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <div style={{ width: sideW }} className="shrink-0 border-r border-stone-300">
          <Sidebar />
        </div>
        <div className="w-1 shrink-0 cursor-col-resize hover:bg-sky-300" onMouseDown={startResize} />
        <div className="flex min-w-0 flex-1 flex-col">
          {open.length > 0 && (
            <div className="flex shrink-0 items-end gap-px overflow-x-auto border-b border-stone-300 bg-stone-200 px-1 pt-0.5">
              {open.map((id) => (
                <div
                  key={id}
                  className={`group flex items-center gap-1 rounded-t-sm px-2 py-0.5 text-xs ${id === active ? "bg-stone-50 font-semibold text-stone-900" : "cursor-pointer bg-stone-300/60 text-stone-600 hover:bg-stone-100"}`}
                  onClick={() => dispatch({ type: "open", id })}
                >
                  <span className="max-w-[180px] truncate font-mono">{nameOf(id)}</span>
                  <button
                    className="text-stone-400 hover:text-stone-900"
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({ type: "close", id });
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1">
            {active && open.includes(active) ? <DatasetView key={active} id={active} /> : <Welcome />}
          </div>
          <CodeDrawer />
        </div>
      </div>
      {importOpen && <ImportDialog onClose={() => dispatch({ type: "import", open: false })} />}
    </div>
  );
}

function TopBar() {
  const s = useSession();
  const dispatch = useDispatch();
  return (
    <header className="flex h-7 shrink-0 items-center gap-3 border-b border-stone-700 bg-stone-800 px-2 text-xs text-stone-200">
      <span className="font-semibold tracking-wide text-white">Darby</span>
      <span className="text-stone-400">data analysis with R in the browser</span>
      <span className="ml-auto flex items-center gap-3 font-mono text-[11px] text-stone-400">
        {s.data ? (
          <>
            <span>R {s.data.r_version}</span>
            <span>{fmtNum(Math.round(s.data.mem_mb))} MB used</span>
            <span title="R working directory" className="max-w-[30vw] truncate">
              {s.data.wd}
            </span>
          </>
        ) : s.error instanceof ApiError && s.error.status === 401 ? (
          <span className="text-red-300" title={s.error.message}>
            Not connected: run darby() in R to reopen
          </span>
        ) : s.error ? (
          <span className="text-red-300">R session not reachable</span>
        ) : null}
      </span>
      <Button size="xs" variant="ghost" className="text-stone-300 hover:bg-stone-700 hover:text-white" onClick={() => dispatch({ type: "drawer" })}>
        R code
      </Button>
    </header>
  );
}

function Welcome() {
  const dispatch = useDispatch();
  const datasets = useDatasets();
  const recent = (datasets.data ?? [])
    .filter((d) => d.ns !== "derived")
    .sort((a, b) => (b.opened ?? "").localeCompare(a.opened ?? ""))
    .slice(0, 12);
  return (
    <div className="max-w-3xl p-4 text-sm text-stone-700">
      <h1 className="mb-1 text-base font-semibold text-stone-900">Explore a dataset</h1>
      <p className="mb-3 text-xs text-stone-600">
        Pick a dataset on the left, or import one. Darby profiles every variable, flags what deserves a
        second look (keys, duplicates, missing codes, spikes, numbers stored as text), and lets you
        slice the data without writing code. The R code behind each view is in the drawer below.
      </p>
      <div className="mb-3">
        <Button variant="primary" onClick={() => dispatch({ type: "import", open: true })}>
          Import a file or URL…
        </Button>
      </div>
      {recent.length > 0 && (
        <table className="text-xs">
          <tbody>
            {recent.map((d) => (
              <tr key={d.id} className="cursor-pointer hover:bg-sky-50" onClick={() => dispatch({ type: "open", id: d.id })}>
                <td className="pr-3 font-mono text-sky-800">{d.name}</td>
                <td className="pr-3 font-mono text-stone-500">
                  {fmtNum(d.nrow)} × {d.ncol}
                </td>
                <td className="pr-3 text-stone-500">{d.size}</td>
                <td className="text-stone-400">{d.ns === "env" ? "R environment" : (d.source.path ?? d.source.url ?? "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
