import type { ReactNode } from "react";

export interface MetaItem {
  label: string;
  value: ReactNode;
}

interface MetaGridProps {
  items: MetaItem[];
  /** Column count at the widest breakpoint. Narrow screens always use two. */
  columns: 3 | 4;
  className?: string;
}

/** How many cells short the final row is. */
function padFor(count: number, columns: number): number {
  const remainder = count % columns;
  return remainder === 0 ? 0 : columns - remainder;
}

/**
 * The hairline data strip used in the hero, on case studies and in contact.
 *
 * The rules are the container's background showing through 1px gaps, so a row
 * that isn't completely filled leaves a solid block of rule colour. Empty cells
 * square off the last row — and because the column count changes at the
 * breakpoint, each filler is shown or hidden per breakpoint independently.
 */
export default function MetaGrid({ items, columns, className }: MetaGridProps) {
  const wide = columns === 4 ? "lg" : "sm";
  const padNarrow = padFor(items.length, 2);
  const padWide = padFor(items.length, columns);

  return (
    <dl
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-rule bg-rule ${
        columns === 4 ? "lg:grid-cols-4" : "sm:grid-cols-3"
      } ${className ?? ""}`}
    >
      {items.map((item) => (
        <div key={item.label} className="bg-paper p-5">
          <dt className="label text-ink-faint">{item.label}</dt>
          <dd className="mt-2 text-sm text-ink">{item.value}</dd>
        </div>
      ))}

      {Array.from({ length: Math.max(padNarrow, padWide) }, (_, i) => {
        const onNarrow = i < padNarrow;
        const onWide = i < padWide;
        // Both class pairs are written out in full so Tailwind can see them.
        const visibility =
          onNarrow && onWide
            ? "block"
            : onNarrow
              ? wide === "lg"
                ? "block lg:hidden"
                : "block sm:hidden"
              : wide === "lg"
                ? "hidden lg:block"
                : "hidden sm:block";

        return <div key={`pad-${i}`} className={`bg-paper ${visibility}`} aria-hidden="true" />;
      })}
    </dl>
  );
}
