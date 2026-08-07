import { createElement, type ElementType, type ReactNode } from "react";
import { useInView } from "@/hooks/useInView";

interface RevealProps {
  children: ReactNode;
  /** Stagger position within a group; capped so long lists don't crawl in. */
  index?: number;
  as?: ElementType;
  className?: string;
}

/**
 * The site's single scroll entrance — a short rise and fade, so motion reads as
 * one system rather than per-section flourish. The transition itself lives in
 * CSS (.reveal), which means prefers-reduced-motion neutralises it for free.
 */
export default function Reveal({ children, index = 0, as = "div", className }: RevealProps) {
  const { ref, inView } = useInView<HTMLElement>();

  return createElement(
    as as ElementType,
    {
      ref,
      className: className ? `reveal ${className}` : "reveal",
      "data-visible": inView,
      style: { transitionDelay: `${Math.min(index, 6) * 60}ms` },
    },
    children
  );
}
