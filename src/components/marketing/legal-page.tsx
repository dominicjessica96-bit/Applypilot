import Link from "next/link";

export function LegalPage({
  title,
  updated,
  summary,
  children,
}: {
  title: string;
  updated: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[820px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
        Legal
      </p>
      <h1 className="text-h1 text-heading sm:text-display-sm mt-2">{title}</h1>
      <p className="text-muted mt-2 text-sm">Last updated {updated}</p>
      <p className="border-line bg-surface text-ink-700 mt-5 rounded-md border p-4 text-sm leading-6">
        {summary}
      </p>

      <div className="mt-8 space-y-8">{children}</div>

      <p className="border-line text-muted mt-10 border-t pt-6 text-sm">
        Questions? Email{" "}
        <a
          href="mailto:privacy@applypilot.app"
          className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          privacy@applypilot.app
        </a>
        . See also the{" "}
        <Link
          href="/terms"
          className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          terms of use
        </Link>
        .
      </p>
    </div>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <h2 id={id} className="text-h3 text-heading">
        {title}
      </h2>
      <div className="text-ink-700 mt-3 space-y-3 text-sm leading-7">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}
