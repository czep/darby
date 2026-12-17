import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, enc } from "./client";
import type {
  AnalysisResult,
  CodeLog,
  DatasetEntry,
  DatasetProfile,
  FsListing,
  ImportPreview,
  ImportSpec,
  Minimap,
  Session,
  TransformOp,
  VarDetail,
} from "./types";

//
// queries
//

export function useDatasets() {
  return useQuery({
    queryKey: ["datasets"],
    queryFn: () => api.get<DatasetEntry[]>("/datasets"),
    refetchInterval: 8000,
    refetchOnWindowFocus: true,
  });
}

/** Look up a dataset's registry entry; its version keys all derived queries. */
export function useDatasetEntry(id: string | null) {
  const { data } = useDatasets();
  return data?.find((d) => d.id === id) ?? null;
}

export function useDatasetProfile(id: string, version: string | number | undefined) {
  return useQuery({
    queryKey: ["profile", id, version],
    queryFn: () => api.get<DatasetProfile>(`/datasets/${enc(id)}`),
    enabled: version !== undefined,
  });
}

export function useMinimap(id: string, version: string | number | undefined, enabled = true) {
  return useQuery({
    queryKey: ["minimap", id, version],
    queryFn: () => api.get<Minimap>(`/datasets/${enc(id)}/minimap`),
    enabled: enabled && version !== undefined,
  });
}

export function useVarDetail(id: string, version: string | number | undefined, v: string | null) {
  return useQuery({
    queryKey: ["var", id, version, v],
    queryFn: () => api.get<VarDetail>(`/datasets/${enc(id)}/vars/${enc(v ?? "")}`),
    enabled: version !== undefined && !!v,
  });
}

export function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: () => api.get<Session>("/session"),
    refetchInterval: 15000,
  });
}

export function useCodeLog(enabled: boolean) {
  return useQuery({
    queryKey: ["log"],
    queryFn: () => api.get<CodeLog>("/log"),
    enabled,
    refetchInterval: enabled ? 3000 : false,
  });
}

export function useFs(dir: string | null) {
  return useQuery({
    queryKey: ["fs", dir],
    queryFn: () => api.get<FsListing>(`/fs${dir ? `?dir=${enc(dir)}` : ""}`),
    placeholderData: keepPreviousData,
  });
}

//
// mutations
//

function useInvalidateDatasets() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["datasets"] });
    void qc.invalidateQueries({ queryKey: ["log"] });
  };
}

export function useAdopt() {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: (name: string) => api.post<DatasetEntry>(`/env/${enc(name)}/adopt`),
    onSuccess: invalidate,
  });
}

export function usePromote() {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: (id: string) => api.post<DatasetEntry>(`/datasets/${enc(id)}/promote`),
    onSuccess: invalidate,
  });
}

export function useDeleteDataset() {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/datasets/${enc(id)}`),
    onSuccess: invalidate,
  });
}

export function usePatchDataset(id: string) {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: (body: { name?: string; description?: string; labels?: Record<string, string> }) =>
      api.patch<DatasetEntry>(`/datasets/${enc(id)}`, body),
    onSuccess: invalidate,
  });
}

export function useImportPreview() {
  return useMutation({
    mutationFn: (spec: ImportSpec) => api.post<ImportPreview>("/import/preview", spec),
  });
}

export function useImportCommit() {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: (spec: ImportSpec) => api.post<DatasetEntry>("/import/commit", spec),
    onSuccess: invalidate,
  });
}

export type AnalysisKind = "crosstab" | "summary" | "countcounts" | "dupcheck";

export function useAnalysis(id: string) {
  const invalidate = useInvalidateDatasets();
  return useMutation({
    mutationFn: ({ kind, body }: { kind: AnalysisKind; body: Record<string, unknown> }) =>
      api.post<AnalysisResult>(`/datasets/${enc(id)}/${kind}`, body),
    onSuccess: invalidate,
  });
}

export function useClearLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del<{ ok: boolean }>("/log"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["log"] }),
  });
}

/**
 * Apply a fix to a variable. Environment data frames are adopted first (Darby
 * never modifies objects in the R session); returns the id that was changed.
 */
export function useTransform() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { dataset: DatasetEntry; op: TransformOp; v: string; values?: (string | number)[] }) => {
      let id = args.dataset.id;
      if (args.dataset.ns === "env") {
        const adopted = await api.post<DatasetEntry>(`/env/${enc(args.dataset.name)}/adopt`);
        id = adopted.id;
      }
      await api.post(`/datasets/${enc(id)}/transform`, { op: args.op, var: args.v, values: args.values });
      return id;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["datasets"] });
      void qc.invalidateQueries({ queryKey: ["log"] });
    },
  });
}
