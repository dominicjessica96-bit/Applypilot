import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Clock3,
  ExternalLink,
  MapPin,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusPill, type FitStatus } from "./status-pill";

type JobCardProps = {
  title: string;
  company: string;
  location: string;
  workMode?: string;
  employmentType?: string;
  posted?: string;
  source?: string;
  sourceHref?: string | null;
  fit?: FitStatus | null;
  summary?: string;
  mayBeClosed?: boolean;
  viewHref?: string;
  checkFitHref?: string;
  saveSlot?: React.ReactNode;
  onView?: () => void;
  onCheckFit?: () => void;
  className?: string;
};

function JobCard({
  title,
  company,
  location,
  workMode,
  employmentType,
  posted,
  source,
  sourceHref,
  fit = null,
  summary,
  mayBeClosed = false,
  viewHref,
  checkFitHref,
  saveSlot,
  onView,
  onCheckFit,
  className,
}: JobCardProps) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardHeader className="gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-h3">{title}</CardTitle>
            <p className="text-muted mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="size-4" aria-hidden="true" />
                {company}
              </span>
              <span aria-hidden="true" className="text-ink-300">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden="true" />
                {location}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {fit ? (
              <StatusPill status={fit} />
            ) : (
              <Badge variant="outline">Fit not checked</Badge>
            )}
            {mayBeClosed ? (
              <Badge variant="warning">May be closed</Badge>
            ) : null}
          </div>
        </div>

        {workMode || employmentType ? (
          <div className="flex flex-wrap gap-2">
            {workMode ? <Badge variant="neutral">{workMode}</Badge> : null}
            {employmentType ? (
              <Badge variant="outline">{employmentType}</Badge>
            ) : null}
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        <p className="text-ink-700 text-sm leading-6">
          {summary ??
            "Check this job against your verified profile to see which requirements are supported by evidence."}
        </p>
        {posted || source ? (
          <p className="text-muted mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <Clock3 className="size-3.5" aria-hidden="true" />
            {posted ? `Posted ${posted}` : null}
            {posted && source ? <span aria-hidden="true">·</span> : null}
            {source ? (
              sourceHref ? (
                <a
                  href={sourceHref}
                  target="_blank"
                  rel="noreferrer"
                  className="focus-visible:outline-focus inline-flex items-center gap-1 rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {source}
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ) : (
                source
              )
            ) : null}
          </p>
        ) : null}
      </CardContent>

      <CardFooter className="flex-wrap justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {saveSlot}
          {viewHref ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={viewHref}>
                View job
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={onView}>
              View job
              <ExternalLink aria-hidden="true" />
            </Button>
          )}
        </div>

        {checkFitHref ? (
          <Button asChild size="sm">
            <Link href={checkFitHref}>
              <Sparkles aria-hidden="true" />
              {fit ? "Review fit" : "Check fit"}
            </Link>
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={onCheckFit}
            disabled={!onCheckFit}
            title={
              onCheckFit
                ? undefined
                : "Check fit to see requirements against your verified profile."
            }
          >
            <Sparkles aria-hidden="true" />
            {fit ? "Review fit" : "Check fit"}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

export { JobCard };
