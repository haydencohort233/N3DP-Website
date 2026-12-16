// src/components/FileDrop.jsx — drag-and-drop file picker with a removable file list
import { useRef, useState } from "react";
import { ALLOWED_EXT, MAX_FILES, MAX_FILE_MB, MAX_TOTAL_MB } from "../config/quoteOptions";

export function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const extOf = (name) => (name.match(/\.[^.]+$/)?.[0] || "").toLowerCase();

/** Problem with one file, or "" if it's fine. */
function fileProblem(f) {
  if (!ALLOWED_EXT.includes(extOf(f.name))) return "This file type can't be uploaded";
  if (f.size > MAX_FILE_MB * 1024 * 1024) return `Over ${MAX_FILE_MB} MB — zip it or email it`;
  return "";
}

/** Problem with the whole selection, or "" if it can be sent. */
export function checkFiles(files) {
  if (files.length > MAX_FILES) return `You can attach up to ${MAX_FILES} files.`;
  const bad = files.find((f) => fileProblem(f));
  if (bad) return `${bad.name}: ${fileProblem(bad).toLowerCase()}.`;
  const total = files.reduce((s, f) => s + f.size, 0);
  if (total > MAX_TOTAL_MB * 1024 * 1024) return `These files add up to more than ${MAX_TOTAL_MB} MB. Send fewer here and email the rest.`;
  return "";
}

export default function FileDrop({ files, onChange, problem, compact = false, label = "Drop files here", disabled = false }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);

  const addFiles = (list) => {
    const incoming = Array.from(list || []);
    if (!incoming.length) return;
    // Skip exact duplicates (same name + size)
    const key = (f) => `${f.name}:${f.size}`;
    const have = new Set(files.map(key));
    onChange([...files, ...incoming.filter((f) => !have.has(key(f)))]);
  };

  const removeAt = (i) => onChange(files.filter((_, j) => j !== i));
  const total = files.reduce((s, f) => s + f.size, 0);

  return (
    <div className="fd">
      <div
        className={`fd-zone${over ? " is-over" : ""}${compact ? " fd-zone--compact" : ""}${disabled ? " is-disabled" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) addFiles(e.dataTransfer.files); }}
      >
        <span className="fd-icon" aria-hidden="true">⬆</span>
        <span className="fd-text">
          <strong>{label}</strong>
          <span> or </span>
          <button type="button" className="fd-browse" onClick={() => inputRef.current?.click()} disabled={disabled}>
            browse
          </button>
        </span>
        <span className="fd-limits">
          STL, 3MF, STEP, OBJ, ZIP or photos · up to {MAX_FILES} files, {MAX_FILE_MB} MB each
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={ALLOWED_EXT.join(",")}
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      {files.length > 0 && (
        <ul className="fd-list">
          {files.map((f, i) => {
            const p = fileProblem(f);
            return (
              <li key={`${f.name}:${f.size}:${i}`} className={p ? "is-bad" : ""}>
                <span className="fd-name" title={f.name}>{f.name}</span>
                <span className="fd-size">{p || fmtSize(f.size)}</span>
                <button type="button" className="fd-remove" onClick={() => removeAt(i)} aria-label={`Remove ${f.name}`} disabled={disabled}>
                  ✕
                </button>
              </li>
            );
          })}
          {files.length > 1 && <li className="fd-total">Total {fmtSize(total)}</li>}
        </ul>
      )}

      {problem && <p className="fd-problem" role="alert">{problem}</p>}
    </div>
  );
}
