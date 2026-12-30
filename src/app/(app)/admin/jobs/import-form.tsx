"use client";

import * as React from "react";
import { FileUp, Upload } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

type ImportError = { line: number; message: string };

type PreviewRow = {
  line: number;
  title: string;
  company: string;
  location: string | null;
  workMode: string | null;
  sourceName: string;
  sourceUrl: string;
  postedAt: string | null;
  expiresAt: string | null;
};

type ImportSummary = {
  dryRun: boolean;
  validRows: number;
  uniqueRows: number;
  duplicates: number;
  created: number;
  updated: number;
  errors: ImportError[];
  preview: PreviewRow[];
};

type ImportResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  summary?: ImportSummary;
};

const ERROR_COPY: Record<string, string> = {
  unauthorized: "You do not have access to import jobs.",
  invalid_form: "The upload was not a valid file form.",
  file_required: "Choose a CSV file first.",
  empty_file: "That CSV file is empty.",
  file_too_large: "That CSV is larger than 2 MB. Split it into smaller files.",
  import_failed:
    "The import could not finish. Check the server logs and try again.",
};

export function JobImportForm() {
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState<"preview" | "import" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ImportResponse | null>(null);

  async function submit(dryRun: boolean) {
    if (!file || busy) {
      if (!file) setError("Choose a CSV file first.");
      return;
    }

    setBusy(dryRun ? "preview" : "import");
    setError(null);
    setResult(null);

    try {
      const form = new FormData();
      form.append("file", file);
      form.append("dryRun", dryRun ? "true" : "false");

      const response = await fetch("/api/admin/jobs/import", {
        method: "POST",
        body: form,
      });

      const body = (await response
        .json()
        .catch(() => null)) as ImportResponse | null;

      if (!body) {
        setError("The server returned an unreadable response. Try again.");
        return;
      }

      setResult(body);

      if (!response.ok) {
        setError(
          body.message ??
            ERROR_COPY[body.error ?? ""] ??
            "The CSV could not be processed. Check the file and try again.",
        );
      }
    } catch {
      setError(
        "The upload was interrupted. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  const summary = result?.summary;
  const preview = summary?.preview ?? [];
  const csvErrors = summary?.errors ?? [];
  const errors = csvErrors.filter((item) => item.line > 0);

  return (
    <div className="space-y-5">
      <Field
        label="Curation CSV"
        htmlFor="jobs-csv-file"
        hint="Up to 2 MB and 500 rows. Required columns: title, company, source_url. Optional: location, work_mode, employment_type, seniority, source_name, source_terms_url, posted_at, expires_at, description."
      >
        <input
          id="jobs-csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setError(null);
            setResult(null);
          }}
          className="border-line-strong bg-surface text-foreground focus-visible:outline-focus file:border-line file:bg-paper-100 file:text-ink-900 hover:file:bg-paper-200 block w-full cursor-pointer rounded-sm border text-sm shadow-xs file:mr-3 file:cursor-pointer file:border-0 file:border-r file:border-solid file:px-3 file:py-3 file:text-sm file:font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </Field>

      {error ? (
        <Alert tone="danger" title="Import problem">
          <p>{error}</p>
          {errors.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {errors.map((item) => (
                <li key={`${item.line}-${item.message}`}>
                  Line {item.line}: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      {result?.ok && summary ? (
        <Alert
          tone="success"
          title={
            summary.dryRun
              ? "Preview ready — nothing was saved"
              : `Import finished — ${summary.created} created, ${summary.updated} updated`
          }
        >
          {summary.validRows} valid row(s), {summary.uniqueRows} unique,{" "}
          {summary.duplicates} duplicate row(s) skipped inside the file.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={() => submit(true)}
          loading={busy === "preview"}
          disabled={!file || busy !== null}
        >
          Preview CSV (dry run)
          {busy !== "preview" ? <FileUp aria-hidden="true" /> : null}
        </Button>
        <Button
          type="button"
          onClick={() => submit(false)}
          loading={busy === "import"}
          disabled={!file || busy !== null}
        >
          Import jobs
          {busy !== "import" ? <Upload aria-hidden="true" /> : null}
        </Button>
      </div>

      {preview.length > 0 ? (
        <div className="overflow-x-auto">
          <p className="text-ink-950 mb-2 text-sm font-medium">
            Preview ({preview.length} of {summary?.uniqueRows ?? 0} row(s))
          </p>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-line border-b">
                <th scope="col" className="text-muted py-2 pr-3 font-medium">
                  Title
                </th>
                <th scope="col" className="text-muted py-2 pr-3 font-medium">
                  Company
                </th>
                <th scope="col" className="text-muted py-2 pr-3 font-medium">
                  Location
                </th>
                <th scope="col" className="text-muted py-2 pr-3 font-medium">
                  Source
                </th>
                <th scope="col" className="text-muted py-2 font-medium">
                  Link
                </th>
              </tr>
            </thead>
            <tbody>
              {preview.map((row) => (
                <tr key={row.line} className="border-line border-b">
                  <td className="py-2 pr-3 align-top">{row.title}</td>
                  <td className="py-2 pr-3 align-top">{row.company}</td>
                  <td className="py-2 pr-3 align-top">
                    {row.location ?? "—"}
                    {row.workMode ? ` · ${row.workMode}` : ""}
                  </td>
                  <td className="py-2 pr-3 align-top">{row.sourceName}</td>
                  <td className="py-2 align-top">
                    <a
                      href={row.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-accent-700 underline underline-offset-2"
                    >
                      Original posting
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
