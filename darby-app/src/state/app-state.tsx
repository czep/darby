import { createContext, use, useEffect, useReducer, type ReactNode } from "react";
import type { Recipe } from "../api/types";

export type DatasetTab = "overview" | "data" | "variable" | "analyze";

export type AnalyzeKind = "crosstab" | "summary" | "countcounts" | "dupcheck";

export interface AnalyzePrefill {
  kind: AnalyzeKind;
  a?: string[];
  b?: string[];
  nonce: number;
}

export interface DatasetView {
  tab: DatasetTab;
  variable: string | null;
  recipe: Recipe;
  overviewMode: "table" | "minimap";
  analyze?: AnalyzePrefill;
}

export interface ViewCode {
  title: string;
  code: string;
}

export interface AppState {
  open: string[];
  active: string | null;
  views: Record<string, DatasetView>;
  code: ViewCode | null;
  drawer: boolean;
  importOpen: boolean;
}

export const emptyRecipe = (): Recipe => ({
  filters: [],
  search: "",
  sample: null,
  sort: [],
  columns: null,
});

const newView = (): DatasetView => ({
  tab: "overview",
  variable: null,
  recipe: emptyRecipe(),
  overviewMode: "table",
});

type Action =
  | { type: "open"; id: string; tab?: DatasetTab; variable?: string | null; recipe?: Recipe }
  | { type: "close"; id: string }
  | { type: "closeMissing"; ids: string[] }
  | { type: "tab"; id: string; tab: DatasetTab }
  | { type: "variable"; id: string; variable: string }
  | { type: "recipe"; id: string; recipe: Recipe }
  | { type: "overviewMode"; id: string; mode: "table" | "minimap" }
  | { type: "analyze"; id: string; prefill: Omit<AnalyzePrefill, "nonce"> }
  | { type: "code"; code: ViewCode | null }
  | { type: "drawer"; open?: boolean }
  | { type: "import"; open: boolean };

function reducer(state: AppState, a: Action): AppState {
  const view = (id: string) => state.views[id] ?? newView();
  switch (a.type) {
    case "open": {
      const v = { ...view(a.id) };
      if (a.tab) v.tab = a.tab;
      if (a.variable !== undefined) v.variable = a.variable;
      if (a.recipe) v.recipe = a.recipe;
      return {
        ...state,
        open: state.open.includes(a.id) ? state.open : [...state.open, a.id],
        active: a.id,
        views: { ...state.views, [a.id]: v },
      };
    }
    case "close": {
      const open = state.open.filter((x) => x !== a.id);
      const idx = state.open.indexOf(a.id);
      const active =
        state.active === a.id ? (open[Math.min(idx, open.length - 1)] ?? null) : state.active;
      const views = { ...state.views };
      delete views[a.id];
      return { ...state, open, active, views };
    }
    case "closeMissing": {
      const keep = new Set(a.ids);
      const open = state.open.filter((x) => keep.has(x));
      if (open.length === state.open.length) return state;
      return {
        ...state,
        open,
        active: state.active && keep.has(state.active) ? state.active : (open[0] ?? null),
      };
    }
    case "tab":
      return { ...state, views: { ...state.views, [a.id]: { ...view(a.id), tab: a.tab } } };
    case "variable":
      return {
        ...state,
        views: { ...state.views, [a.id]: { ...view(a.id), tab: "variable", variable: a.variable } },
      };
    case "recipe":
      return { ...state, views: { ...state.views, [a.id]: { ...view(a.id), recipe: a.recipe } } };
    case "overviewMode":
      return {
        ...state,
        views: { ...state.views, [a.id]: { ...view(a.id), overviewMode: a.mode } },
      };
    case "analyze":
      return {
        ...state,
        views: {
          ...state.views,
          [a.id]: { ...view(a.id), tab: "analyze", analyze: { ...a.prefill, nonce: Date.now() } },
        },
      };
    case "code":
      if (state.code?.code === a.code?.code && state.code?.title === a.code?.title) return state;
      return { ...state, code: a.code };
    case "drawer":
      return { ...state, drawer: a.open ?? !state.drawer };
    case "import":
      return { ...state, importOpen: a.open };
  }
}

const STORAGE_KEY = "darby-ui-state-v1";

function loadState(): AppState {
  const base: AppState = {
    open: [],
    active: null,
    views: {},
    code: null,
    drawer: false,
    importOpen: false,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AppState>;
      Object.assign(base, {
        open: saved.open ?? [],
        active: saved.active ?? null,
        views: saved.views ?? {},
        drawer: saved.drawer ?? false,
      });
    }
  } catch {
    // storage unavailable: start fresh
  }
  // a hash like #flights/data/dep_delay selects a dataset view
  const h = parseHash();
  if (h) {
    if (!base.open.includes(h.id)) base.open = [...base.open, h.id];
    base.active = h.id;
    const v = base.views[h.id] ?? newView();
    base.views = { ...base.views, [h.id]: { ...v, tab: h.tab ?? v.tab, variable: h.variable ?? v.variable } };
  }
  return base;
}

function parseHash(): { id: string; tab?: DatasetTab; variable?: string } | null {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  if (!h) return null;
  const [id, tab, ...rest] = h.split("/");
  if (!id) return null;
  const tabs: DatasetTab[] = ["overview", "data", "variable", "analyze"];
  return {
    id,
    tab: tabs.includes(tab as DatasetTab) ? (tab as DatasetTab) : undefined,
    variable: rest.length ? rest.join("/") : undefined,
  };
}

type Dispatch = (a: Action) => void;
const StateCtx = createContext<AppState | null>(null);
const DispatchCtx = createContext<Dispatch | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);

  // follow hash navigation (back/forward, pasted links)
  useEffect(() => {
    const onHash = () => {
      const h = parseHash();
      if (!h) return;
      if (h.tab === "variable" && h.variable) dispatch({ type: "variable", id: h.id, variable: h.variable });
      else dispatch({ type: "open", id: h.id, tab: h.tab });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    try {
      const { open, active, views, drawer } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ open, active, views, drawer }));
    } catch {
      // ignore
    }
    const v = state.active ? state.views[state.active] : null;
    const hash = state.active
      ? `#/${[state.active, v?.tab ?? "overview", v?.tab === "variable" ? (v.variable ?? "") : ""]
          .filter(Boolean)
          .map(encodeURIComponent)
          .join("/")}`
      : "";
    if (location.hash !== hash) history.pushState(null, "", hash || location.pathname);
  }, [state]);

  return (
    <StateCtx value={state}>
      <DispatchCtx value={dispatch}>{children}</DispatchCtx>
    </StateCtx>
  );
}

export function useAppState(): AppState {
  const s = use(StateCtx);
  if (!s) throw new Error("useAppState outside provider");
  return s;
}

export function useDispatch(): Dispatch {
  const d = use(DispatchCtx);
  if (!d) throw new Error("useDispatch outside provider");
  return d;
}

export function useView(id: string): DatasetView {
  const s = useAppState();
  return s.views[id] ?? newView();
}
