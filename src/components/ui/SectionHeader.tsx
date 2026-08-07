import Reveal from "@/components/ui/Reveal";

interface SectionHeaderProps {
  /** Two-digit section number, e.g. "01". */
  number: string;
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}

/**
 * Numbered section opener — the recurring structural device across the page.
 * The rule and the number are what make consecutive sections read as one document.
 */
export default function SectionHeader({ number, eyebrow, title, children }: SectionHeaderProps) {
  return (
    <header className="grid gap-6 border-t border-rule pt-6 md:grid-cols-12 md:gap-12">
      <Reveal className="label flex items-baseline gap-3 text-ink-faint md:col-span-4">
        <span className="text-accent">{number}</span>
        <span>{eyebrow}</span>
      </Reveal>

      <div className="md:col-span-8">
        <Reveal as="h2" index={1} className="font-serif text-title text-balance text-ink">
          {title}
        </Reveal>
        {children && (
          <Reveal index={2} className="measure mt-6 text-lede text-ink-muted">
            {children}
          </Reveal>
        )}
      </div>
    </header>
  );
}
