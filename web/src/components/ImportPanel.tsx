import { FileText, FolderOpen, FolderTree, Upload } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  readDirectoryHandle,
  readFileList,
  supportsDirectoryPicker,
  type DirectoryPickerWindow,
  type ImportOutcome,
} from "../lib/import.ts";
import { Notice, Panel } from "./primitives.tsx";

interface Props {
  onImport: (outcome: ImportOutcome) => void;
  onBusyChange?: ((busy: boolean) => void) | undefined;
  disabled: boolean;
}

/** Import step: files, drag and drop, and folder picking with fallbacks. */
export function ImportPanel({ onImport, onBusyChange, disabled }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInputLegacy = useRef<HTMLInputElement>(null);
  const folderInputRelative = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [folders, setFolders] = useState<"picker" | "attribute">("attribute");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const attribute =
      "webkitdirectory" in document.createElement("input") &&
      "webkitRelativePath" in File.prototype;
    setFolders(supportsDirectoryPicker() || attribute ? "picker" : "attribute");
  }, []);

  const run = async (task: () => Promise<ImportOutcome>): Promise<void> => {
    setImporting(true);
    onBusyChange?.(true);
    setError(null);
    try {
      onImport(await task());
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(
        `${message}. Browsers only allow folder access from a direct user action, and some (Firefox, Safari) do not support the folder picker at all — choose individual .md files instead.`,
      );
    } finally {
      setImporting(false);
      onBusyChange?.(false);
    }
  };

  const pickFolder = async (): Promise<void> => {
    const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
    if (typeof picker === "function") {
      await run(async () => readDirectoryHandle(await picker()));
      return;
    }
    const input = folderInputLegacy.current;
    if (input && "webkitdirectory" in input) input.click();
    else folderInputRelative.current?.click();
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (!files.length) {
      setError(
        "Nothing readable was dropped. Dropping a folder directly is not supported by browsers — use “Choose folder” instead.",
      );
      return;
    }
    void run(async () => readFileList(files));
  };

  const busy = disabled || importing;
  const folderHint =
    typeof window !== "undefined" &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function"
      ? "Recursively reads .md/.markdown files and skips hidden folders"
      : "Uses the browser folder input when available; pick files otherwise";

  return (
    <Panel step="01" title="Import Markdown">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={busy ? (event) => event.preventDefault() : onDrop}
        className="rounded border border-dashed px-4 py-6 text-center"
        style={{
          borderColor: dragging ? "var(--accent)" : "var(--line-strong)",
          background: dragging
            ? "color-mix(in srgb, var(--accent) 6%, var(--surface))"
            : "var(--bg)",
        }}
      >
        <Upload
          size={20}
          aria-hidden="true"
          style={{ margin: "0 auto 8px" }}
          className="opacity-60"
        />
        <p className="text-[13px] font-medium">Drop Markdown files here</p>
        <p className="hint mt-0.5">
          Files are read on this device. Nothing is uploaded anywhere.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="btn"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
          >
            <FileText size={14} aria-hidden="true" />
            Choose files
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void pickFolder()}
            disabled={busy}
          >
            <FolderOpen size={14} aria-hidden="true" />
            Choose folder
          </button>
        </div>
        <p className="hint mt-2">{folderHint}</p>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".md,.markdown,text/markdown"
        multiple
        className="sr-only"
        aria-label="Choose Markdown files"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void run(async () => readFileList(files));
        }}
      />
      <input
        ref={folderInputLegacy}
        type="file"
        multiple
        className="sr-only"
        aria-label="Choose a folder of Markdown files"
        // Directory selection is a non-standard attribute on Chromium browsers.
        {...{ webkitdirectory: "", directory: "" }}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void run(async () => readFileList(files));
        }}
      />
      <input
        ref={folderInputRelative}
        type="file"
        multiple
        className="sr-only"
        aria-label="Choose several Markdown files as a folder substitute"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void run(async () => readFileList(files));
        }}
      />

      {folders === "attribute" ? (
        <p className="hint mt-2 flex items-center gap-1.5">
          <FolderTree size={12} aria-hidden="true" />
          This browser has no folder picker: select multiple files instead.
        </p>
      ) : null}

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
    </Panel>
  );
}
