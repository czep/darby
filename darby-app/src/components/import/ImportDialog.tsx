import { useState } from "react";
import { useFs, useImportCommit, useImportPreview } from "../../api/hooks";
import type { ImportOptions, ImportPreview, ImportSpec } from "../../api/types";
import { fmtCell } from "../../lib/format";
import { emptyRecipe, useDispatch } from "../../state/app-state";
import { Button, CodeBlock, ErrorBox, Field, KindBadge, Modal, Select, Spinner, inputCls } from "../ui/ui";

const FORMATS = [
  { value: "", label: "auto-detect" },
  { value: "csv", label: "CSV" },
  { value: "tsv", label: "TSV" },
  { value: "delim", label: "delimited" },
  { value: "excel", label: "Excel" },
  { value: "spss", label: "SPSS" },
  { value: "stata", label: "Stata" },
  { value: "sas", label: "SAS" },
  { value: "xport", label: "SAS XPORT" },
  { value: "rds", label: "RDS" },
  { value: "rdata", label: "RData" },
  { value: "json", label: "JSON" },
  { value: "parquet", label: "Parquet" },
];

const COL_TYPES = ["guess", "character", "double", "integer", "logical", "date", "datetime", "factor", "skip"];

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const dispatch = useDispatch();
  const [mode, setMode] = useState<"file" | "url">("file");
  const [dir, setDir] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [format, setFormat] = useState("");
  const [opts, setOpts] = useState<ImportOptions>({ header: true, na: ["", "NA"], skip: 0 });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const preview = useImportPreview();
  const commit = useImportCommit();

  const spec = (o: ImportOptions = opts, src = source, fmt = format): ImportSpec => ({
    source: src,
    format: fmt || undefined,
    name: name || undefined,
    description: description || undefined,
    options: o,
  });

  const runPreview = (o: ImportOptions = opts, src = source, fmt = format) => {
    if (!src) return;
    preview.mutate(spec(o, src, fmt), {
      onSuccess: (p) => {
        if (!name) setName(p.name);
      },
    });
  };

  const setOpt = (patch: Partial<ImportOptions>) => {
    const o = { ...opts, ...patch };
    setOpts(o);
    runPreview(o);
  };

  const doImport = () =>
    commit.mutate(spec(), {
      onSuccess: (entry) => {
        dispatch({ type: "open", id: entry.id, tab: "overview", recipe: emptyRecipe() });
        onClose();
      },
    });

  const p = preview.data;
  const readr = p && ["csv", "tsv", "delim"].includes(p.format);

  return (
    <Modal title="Import data" onClose={onClose} wide>
      <div className="flex h-[84vh]">
        {/* source */}
        <div className="flex w-[340px] shrink-0 flex-col border-r border-stone-200">
          <div className="flex gap-1 border-b border-stone-200 p-1.5">
            <Button size="xs" active={mode === "file"} onClick={() => setMode("file")}>
              Local file
            </Button>
            <Button size="xs" active={mode === "url"} onClick={() => setMode("url")}>
              URL
            </Button>
          </div>
          {mode === "file" ? (
            <FileBrowser
              dir={dir}
              setDir={setDir}
              selected={source}
              onPick={(path) => {
                setSource(path);
                setName("");
                setFormat("");
                const o = { ...opts, sheet: undefined, col_types: undefined, delim: undefined };
                setOpts(o);
                preview.mutate({ source: path, options: o }, { onSuccess: (pp) => setName(pp.name) });
              }}
            />
          ) : (
            <div className="flex flex-col gap-1.5 p-2">
              <input
                className={`${inputCls} font-mono`}
                placeholder="https://…/data.csv"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runPreview()}
              />
              <Button variant="primary" onClick={() => runPreview()} disabled={!source}>
                Download &amp; preview
              </Button>
              <p className="text-[11px] text-stone-500">
                The file is downloaded once into Darby's downloads folder; the original stays untouched.
              </p>
            </div>
          )}
        </div>

        {/* options + preview */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-stone-200 p-1.5">
            <Field label="format">
              <Select
                value={format}
                onChange={(f) => {
                  setFormat(f);
                  runPreview(opts, source, f);
                }}
                options={FORMATS}
              />
            </Field>
            {p?.format === "delim" && (
              <Field label="delimiter">
                <input className={`${inputCls} w-10 font-mono`} defaultValue={p.delim ?? ","} onBlur={(e) => setOpt({ delim: e.target.value })} />
              </Field>
            )}
            {(readr || p?.format === "excel") && (
              <>
                <Field label="skip rows">
                  <input
                    type="number"
                    min={0}
                    className={`${inputCls} w-12`}
                    value={opts.skip ?? 0}
                    onChange={(e) => setOpt({ skip: Number(e.target.value) })}
                  />
                </Field>
                <label className="flex items-center gap-1 text-xs text-stone-600">
                  <input type="checkbox" checked={opts.header !== false} onChange={(e) => setOpt({ header: e.target.checked })} />
                  header row
                </label>
                <Field label="NA strings">
                  <input
                    className={`${inputCls} w-28 font-mono`}
                    defaultValue={(opts.na ?? []).map((s) => (s === "" ? '""' : s)).join(", ")}
                    onBlur={(e) =>
                      setOpt({ na: e.target.value.split(",").map((s) => s.trim()).map((s) => (s === '""' ? "" : s)) })
                    }
                  />
                </Field>
              </>
            )}
            {p?.sheets && (
              <Field label="sheet">
                <Select value={opts.sheet ?? p.sheets[0]} onChange={(s) => setOpt({ sheet: s })} options={p.sheets} />
              </Field>
            )}
            {readr && (
              <Field label="encoding">
                <Select
                  value={opts.encoding ?? "UTF-8"}
                  onChange={(e) => setOpt({ encoding: e })}
                  options={["UTF-8", "latin1", "windows-1252", "UTF-16"]}
                />
              </Field>
            )}
            {p?.format === "spss" && (
              <label className="flex items-center gap-1 text-xs text-stone-600">
                <input type="checkbox" checked={!!opts.user_na} onChange={(e) => setOpt({ user_na: e.target.checked })} />
                keep user-defined missing values
              </label>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {preview.isPending && <Spinner label="Reading preview…" />}
            <ErrorBox error={preview.error} />
            {p && !preview.isPending && (
              <PreviewTable
                p={p}
                editable={!!readr}
                colTypes={opts.col_types ?? {}}
                onType={(col, t) => setOpt({ col_types: { ...(opts.col_types ?? {}), [col]: t } })}
              />
            )}
            {!p && !preview.isPending && !preview.error && (
              <div className="p-3 text-xs text-stone-500">
                Choose a file to preview. Supported: CSV/TSV/delimited text, Excel, SPSS, Stata, SAS, RDS/RData, JSON, Parquet.
                Variable and value labels from SPSS/Stata/SAS are preserved.
              </div>
            )}
          </div>
          {p && (
            <div className="flex flex-col gap-1 border-t border-stone-200 p-1.5">
              <CodeBlock code={p.code} className="max-h-24" />
              <div className="flex flex-wrap items-center gap-2">
                <Field label="name">
                  <input className={`${inputCls} w-48 font-mono`} value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label="description">
                  <input className={`${inputCls} w-72`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="optional" />
                </Field>
                <Button variant="primary" onClick={doImport} disabled={commit.isPending}>
                  {commit.isPending ? "Importing…" : "Import"}
                </Button>
                <ErrorBox error={commit.error} />
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function FileBrowser({
  dir,
  setDir,
  selected,
  onPick,
}: {
  dir: string | null;
  setDir: (d: string) => void;
  selected: string;
  onPick: (path: string) => void;
}) {
  const q = useFs(dir);
  const data = q.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1 p-1.5">
        <input
          key={data?.dir}
          className={`${inputCls} min-w-0 flex-1 font-mono`}
          defaultValue={data?.dir ?? ""}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const typed = (e.target as HTMLInputElement).value;
            if (/\.[A-Za-z0-9]{1,8}$/.test(typed)) onPick(typed);
            else setDir(typed);
          }}
          title="Type a directory or file path and press Enter"
        />
      </div>
      {data && (
        <div className="flex gap-1 px-1.5 pb-1">
          <Button size="xs" onClick={() => setDir(data.parent)}>
            ↑ up
          </Button>
          <Button size="xs" onClick={() => setDir(data.home)}>
            ~ home
          </Button>
          <Button size="xs" onClick={() => setDir(data.wd)} title="R working directory">
            wd
          </Button>
        </div>
      )}
      <ErrorBox error={q.error} />
      <div className="min-h-0 flex-1 overflow-auto border-t border-stone-200">
        {data?.entries.map((e) => (
          <button
            key={e.path}
            className={`flex w-full items-center gap-1 px-1.5 text-left text-xs ${selected === e.path ? "bg-sky-100" : "hover:bg-stone-100"} ${!e.dir && !e.importable ? "text-stone-400" : "text-stone-800"}`}
            onClick={() => (e.dir ? setDir(e.path) : onPick(e.path))}
            onDoubleClick={() => !e.dir && onPick(e.path)}
          >
            <span className="w-3 text-stone-500">{e.dir ? "▸" : ""}</span>
            <span className="flex-1 truncate font-mono">{e.name}</span>
            <span className="text-[10px] text-stone-400">{e.size}</span>
          </button>
        ))}
        {data && data.entries.length === 0 && <div className="p-2 text-xs text-stone-400">Empty directory</div>}
      </div>
    </div>
  );
}

function PreviewTable({
  p,
  editable,
  colTypes,
  onType,
}: {
  p: ImportPreview;
  editable: boolean;
  colTypes: Record<string, string>;
  onType: (col: string, t: string) => void;
}) {
  const n = Math.min(p.nrow_preview, 100);
  return (
    <div>
      <div className="flex gap-3 px-1.5 py-1 text-[11px] text-stone-600">
        <span className="font-mono">{p.path}</span>
        <span>{p.size}</span>
        <span>
          {p.format} · {p.columns.length} columns · first {p.nrow_preview} rows
        </span>
      </div>
      {(p.problems?.length || p.warnings.length) ? (
        <div className="mx-1.5 mb-1 rounded-sm border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
          {p.warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
          {p.problems?.slice(0, 5).map((r, i) => (
            <div key={i} className="font-mono">
              row {String(r.row)}, col {String(r.col)}: expected {String(r.expected)}, got {String(r.actual)}
            </div>
          ))}
        </div>
      ) : null}
      <div className="overflow-auto">
        <table className="border-collapse font-mono text-xs">
          <thead>
            <tr>
              {p.columns.map((c) => (
                <th key={c.name} className="sticky top-0 border-b border-r border-stone-300 bg-stone-100 px-1 text-left align-top font-semibold whitespace-nowrap">
                  <div>{c.name}</div>
                  <div className="flex items-center gap-1 font-normal">
                    <span className="text-[10px] text-stone-500">{c.type}</span>
                    <KindBadge kind={c.kind} />
                  </div>
                  {c.label && <div className="max-w-[200px] truncate text-[10px] font-normal text-stone-500">{c.label}</div>}
                  {editable && (
                    <select
                      className="mt-0.5 rounded-sm border border-stone-300 bg-white text-[10px]"
                      value={colTypes[c.name] ?? "guess"}
                      onChange={(e) => onType(c.name, e.target.value)}
                    >
                      {COL_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: n }, (_, i) => (
              <tr key={i} className="border-b border-stone-100">
                {p.columns.map((c) => {
                  const v = p.data[c.name]?.[i] ?? null;
                  return (
                    <td key={c.name} className={`max-w-[240px] truncate border-r border-stone-100 px-1 ${c.numeric ? "text-right" : ""} ${v === null ? "text-stone-300 italic" : ""}`}>
                      {fmtCell(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
