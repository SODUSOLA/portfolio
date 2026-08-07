import { useEffect, useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Link } from "@/components/Router";
import CommandPalette from "@/components/ui/CommandPalette";
import { useRoute } from "@/lib/router";
import { useTheme } from "@/lib/theme";
import { navLinks, site } from "@/config/site";

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const { theme, toggle } = useTheme();
  const { pathname } = useRoute();
  const onHome = pathname === "/";

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlight the section currently occupying the upper half of the viewport.
  useEffect(() => {
    if (!onHome) {
      setActiveSection("");
      return;
    }
    const ids = navLinks.map((link) => link.href.split("#")[1]);
    const sections = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [onHome]);

  // A route change while the sheet is open should close it.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-90 transition-colors duration-300 ${
        scrolled || menuOpen
          ? "border-b border-rule bg-paper/85 backdrop-blur-xl"
          : "border-b border-transparent"
      }`}
    >
      <div
        className="absolute inset-x-0 bottom-0 h-px origin-left bg-accent"
        style={{ transform: `scaleX(${progress / 100})` }}
        aria-hidden="true"
      />

      <nav
        aria-label="Primary"
        className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6 lg:px-8"
      >
        <Link
          to="/"
          className="shrink-0 font-serif text-xl tracking-tight text-ink transition-colors hover:text-accent"
        >
          <span className="hidden sm:inline">{site.name}</span>
          <span className="sm:hidden">S. Odusola</span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => {
            const id = link.href.split("#")[1];
            const isActive = onHome && activeSection === id;
            return (
              <Link
                key={link.href}
                to={link.href}
                aria-current={isActive ? "true" : undefined}
                className={`label px-3 py-2 transition-colors ${
                  isActive ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <CommandPalette />

          <button
            type="button"
            onClick={toggle}
            className="rounded-full border border-rule p-2 text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded-full border border-rule p-2 text-ink-muted transition-colors hover:text-ink md:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </nav>

      {/*
        grid-template-rows 0fr -> 1fr animates to the sheet's natural height
        without measuring it, and collapses cleanly on close.
      */}
      <div
        className={`grid overflow-hidden transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:hidden ${
          menuOpen ? "grid-rows-[1fr] border-t border-rule" : "grid-rows-[0fr]"
        }`}
      >
        <div className="min-h-0">
          <div className="flex flex-col px-6 py-4" inert={!menuOpen}>
            {navLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                onClick={() => setMenuOpen(false)}
                className="border-b border-rule py-4 font-serif text-3xl text-ink last:border-b-0"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
