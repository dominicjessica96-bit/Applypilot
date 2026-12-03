import Link from "next/link";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";

import type { FeedView } from "@/lib/jobs/types";

export function JobFilters({
  defaults,
}: {
  defaults: {
    q: string;
    mode: string;
    location: string;
    view: FeedView;
  };
}) {
  const clearHref = defaults.view === "saved" ? "/jobs?view=saved" : "/jobs";

  return (
    <form
      action="/jobs"
      method="get"
      className="border-line bg-surface rounded-md border p-4"
      role="search"
    >
      {defaults.view === "saved" ? (
        <input type="hidden" name="view" value="saved" />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] lg:items-end">
        <Field label="Keywords" htmlFor="job-q">
          <Input
            id="job-q"
            name="q"
            type="search"
            defaultValue={defaults.q}
            placeholder="Title, company, or skill"
          />
        </Field>

        <Field label="Work mode" htmlFor="job-mode">
          <Select id="job-mode" name="mode" defaultValue={defaults.mode}>
            <option value="all">Any mode</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">On-site</option>
          </Select>
        </Field>

        <Field label="Location" htmlFor="job-location">
          <Input
            id="job-location"
            name="location"
            defaultValue={defaults.location}
            placeholder="Lagos, Nigeria, or Remote"
          />
        </Field>

        <div className="flex items-center gap-2">
          <Button type="submit">
            <Search aria-hidden="true" />
            Apply filters
          </Button>
          <Button asChild variant="ghost">
            <Link href={clearHref}>
              <X aria-hidden="true" />
              Clear
            </Link>
          </Button>
        </div>
      </div>
    </form>
  );
}
