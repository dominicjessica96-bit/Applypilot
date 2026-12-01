"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, Upload } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FileDropzone } from "@/components/ui/file-dropzone";

import { completeCvUploadAction, createCvUploadAction } from "./cv-actions";

type Phase = "idle" | "uploading" | "reading";

const PDF = "application/pdf";
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function guessContentType(file: File): string {
  if (file.type === PDF || file.type === DOCX) return file.type;

  return file.name.toLowerCase().endsWith(".pdf") ? PDF : DOCX;
}

export function CvUpload({ willReplace }: { willReplace: boolean }) {
  const router = useRouter();
  const [file, setFile] = React.useState<File | null>(null);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{
    factCount: number;
    pageCount: number;
    filledContactFields: string[];
  } | null>(null);

  const busy = phase !== "idle";

  async function upload() {
    if (!file || busy) return;

    setError(null);
    setDone(null);
    setPhase("uploading");

    try {
      const contentType = guessContentType(file);

      const ticket = await createCvUploadAction({
        fileName: file.name,
        contentType,
        sizeBytes: file.size,
      });

      if (!ticket.ok) {
        setError(ticket.error);
        setPhase("idle");
        return;
      }

      // The signature pins this exact content type; changing it fails the upload.
      const response = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": ticket.contentType },
        body: file,
      });

      if (!response.ok) {
        setError(
          response.status === 413
            ? "That file is larger than the 10 MB limit."
            : "The upload did not finish. Check your connection and try again.",
        );
        setPhase("idle");
        return;
      }

      setPhase("reading");

      const result = await completeCvUploadAction({
        key: ticket.key,
        originalName: file.name,
        contentType: ticket.contentType,
        sizeBytes: file.size,
      });

      if (!result.ok) {
        setError(result.error);
        setPhase("idle");
        return;
      }

      setDone({
        factCount: result.factCount,
        pageCount: result.pageCount,
        filledContactFields: result.filledContactFields,
      });
      setFile(null);
      setPhase("idle");
      router.refresh();
    } catch {
      setError("The upload was interrupted. Try again.");
      setPhase("idle");
    }
  }

  return (
    <div className="space-y-4">
      <FileDropzone
        key={done ? `done-${done.factCount}` : "dropzone"}
        onFileSelect={(selected) => {
          setFile(selected);
          setError(null);
          setDone(null);
        }}
        hint={
          willReplace
            ? "Uploading a new CV replaces the facts currently listed below."
            : "Text-based PDFs work best. Scanned images cannot be read."
        }
      />

      {error ? (
        <Alert tone="danger" title="We could not read that CV">
          {error}
        </Alert>
      ) : null}

      {done ? (
        <Alert
          tone="success"
          title={`Read ${done.factCount} ${done.factCount === 1 ? "fact" : "facts"} from your CV`}
        >
          {done.pageCount} {done.pageCount === 1 ? "page" : "pages"} scanned.{" "}
          {done.filledContactFields.length > 0
            ? `We filled in your ${done.filledContactFields.join(", ")} because those fields were empty. `
            : ""}
          Check every entry below, fix anything wrong, then verify your profile.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={upload} loading={busy} disabled={!file}>
          {phase === "uploading"
            ? "Uploading"
            : phase === "reading"
              ? "Reading your CV"
              : "Upload and read CV"}
          {!busy ? <Upload aria-hidden="true" /> : null}
        </Button>
        <p className="text-muted flex items-center gap-1.5 text-sm">
          <FileCheck2 className="size-4" aria-hidden="true" />
          PDF or DOCX, up to 10 MB. Stored privately and removed when you delete
          your account.
        </p>
      </div>
    </div>
  );
}
