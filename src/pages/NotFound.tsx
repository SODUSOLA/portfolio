import { ArrowLeft } from "lucide-react";
import { Link } from "@/components/Router";
import { useDocumentMeta } from "@/lib/meta";
import { useRoute } from "@/lib/router";
import { site } from "@/config/site";

export default function NotFound() {
  const { pathname } = useRoute();

  useDocumentMeta({
    title: `Page not found — ${site.shortName}`,
    description: "That page doesn't exist.",
    path: pathname,
  });

  return (
    <section className="mx-auto flex min-h-[70vh] max-w-6xl flex-col justify-center px-6 py-32 lg:px-8">
      <p className="label text-accent">404</p>
      <h1 className="mt-6 font-serif text-title text-ink">This page doesn&apos;t exist</h1>
      <p className="measure mt-4 text-lede text-ink-muted">
        <code className="font-mono text-base text-ink-faint">{pathname}</code> didn&apos;t match
        anything. It may have moved, or the link may be wrong.
      </p>
      <div className="mt-10">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-medium text-accent-ink transition-transform duration-300 hover:-translate-y-0.5"
        >
          <ArrowLeft className="size-4" />
          Back home
        </Link>
      </div>
    </section>
  );
}
