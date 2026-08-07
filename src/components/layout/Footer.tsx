import { ArrowUp } from "lucide-react";
import { Mail } from "lucide-react";
import { GitHubIcon, LinkedInIcon } from "@/components/ui/Icons";
import { site } from "@/config/site";

export default function Footer() {
  const scrollToTop = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <footer className="mx-auto max-w-6xl px-6 pb-12 lg:px-8">
      <div className="flex flex-col gap-6 border-t border-rule pt-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-serif text-lg text-ink">{site.name}</p>
          <p className="mt-1 text-sm text-ink-faint">
            {site.role} &middot; {site.location}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <a
            href={site.github}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full p-2.5 text-ink-faint transition-colors hover:text-ink"
            aria-label="GitHub profile"
          >
            <GitHubIcon className="size-4" />
          </a>
          <a
            href={site.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full p-2.5 text-ink-faint transition-colors hover:text-ink"
            aria-label="LinkedIn profile"
          >
            <LinkedInIcon className="size-4" />
          </a>
          <a
            href={`mailto:${site.email}`}
            className="rounded-full p-2.5 text-ink-faint transition-colors hover:text-ink"
            aria-label={`Email ${site.email}`}
          >
            <Mail className="size-4" />
          </a>
          <button
            type="button"
            onClick={scrollToTop}
            className="rounded-full p-2.5 text-ink-faint transition-colors hover:text-ink"
            aria-label="Back to top"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>

      <p className="mt-8 text-xs text-ink-faint">
        &copy; {new Date().getFullYear()} {site.name}. Built with React, Tailwind CSS and Vite.
      </p>
    </footer>
  );
}
