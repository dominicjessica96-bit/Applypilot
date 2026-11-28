"use client";

import * as React from "react";
import { FileText, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

type FileDropzoneProps = {
  id?: string;
  accept?: string;
  maxSizeMb?: number;
  hint?: React.ReactNode;
  onFileSelect?: (file: File) => void;
  className?: string;
};

function FileDropzone({
  id = "cv-file",
  accept = ".pdf,.docx",
  maxSizeMb = 10,
  hint,
  onFileSelect,
  className,
}: FileDropzoneProps) {
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [isOver, setIsOver] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;

    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(
        `This file is larger than ${maxSizeMb} MB. Choose a smaller file.`,
      );
      return;
    }

    setError(null);
    setFileName(file.name);
    onFileSelect?.(file);
  }

  return (
    <div className={className}>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsOver(false);
          handleFiles(event.dataTransfer.files);
        }}
        className={cn(
          "ease-brand focus-within:outline-focus flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-6 py-8 text-center transition-colors duration-[120ms] focus-within:outline-2 focus-within:outline-offset-2",
          isOver
            ? "border-accent bg-accent-100/60"
            : "border-line-strong bg-surface hover:bg-paper-100",
        )}
      >
        {fileName ? (
          <FileText className="text-accent-700 size-6" aria-hidden="true" />
        ) : (
          <Upload className="text-muted size-6" aria-hidden="true" />
        )}
        <span className="text-ink-900 mt-3 text-sm font-medium">
          {fileName ?? "Choose a file or drag it here"}
        </span>
        <span className="text-muted mt-1 text-sm">
          PDF or DOCX · up to {maxSizeMb} MB
        </span>
        <input
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(event) => handleFiles(event.target.files)}
        />
      </label>
      {error ? (
        <p role="alert" className="text-danger-700 mt-2 text-sm">
          {error}
        </p>
      ) : null}
      {hint ? <p className="text-muted mt-2 text-sm">{hint}</p> : null}
    </div>
  );
}

export { FileDropzone };
