import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, Hash, Moon, Search, Sun } from "lucide-react";
import { navigate } from "@/lib/router";
import { useTheme } from "@/lib/theme";
import { useMountTransition } from "@/hooks/useMountTransition";
import { projects } from "@/data/projects";
import { navLinks, site } from "@/config/site";
import { GitHubIcon, LinkedInIcon } from "@/components/ui/Icons";

interface Command {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { theme, toggle } = useTheme();
  const { mounted, visible } = useMountTransition(open);
  const listId = useId();

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const copyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(site.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${site.email}`;
    }
  }, []);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => navigate(href);
    const openTab = (href: string) => () => window.open(href, "_blank", "noopener,noreferrer");

    return [
      ...navLinks.map((link) => ({
        id: `nav-${link.href}`,
        label: link.label,
        group: "Navigate",
        icon: <Hash className="size-4" />,
        run: go(link.href),
      })),
      ...projects.map((project) => ({
        id: `project-${project.id}`,
        label: project.title,
        group: "Projects",
        hint: project.tagline,
        icon: <ArrowUpRight className="size-4" />,
        run: go(`/work/${project.id}`),
      })),
      {
        id: "theme",
        label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        group: "Actions",
        icon: theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />,
        run: toggle,
      },
      {
        id: "copy-email",
        label: copied ? "Email copied" : "Copy email address",
        group: "Actions",
        hint: site.email,
        icon: copied ? <Check className="size-4" /> : <Copy className="size-4" />,
        run: copyEmail,
      },
      {
        id: "github",
        label: "GitHub",
        group: "Elsewhere",
        icon: <GitHubIcon className="size-4" />,
        run: openTab(site.github),
      },
      {
        id: "linkedin",
        label: "LinkedIn",
        group: "Elsewhere",
        icon: <LinkedInIcon className="size-4" />,
        run: openTab(site.linkedin),
      },
    ];
  }, [copied, copyEmail, theme, toggle]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.hint ?? ""} ${command.group}`.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Lock the page behind the dialog and hand focus back where it came from.
  useEffect(() => {
    if (!mounted) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus();

    return () => {
      document.body.style.overflow = overflow;
      previouslyFocused?.focus();
    };
  }, [mounted]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const runCommand = (command: Command) => {
    command.run();
    // The copy action stays open so its "Email copied" confirmation is visible.
    if (command.id !== "copy-email") close();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const command = results[active];
      if (command) runCommand(command);
    }
  };

  let lastGroup = "";

  return (
    <>
      {/* Held back to lg: at md the full nav plus this trigger overflows the bar. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden items-center gap-2 rounded-full border border-rule px-3 py-1.5 text-ink-muted transition-colors hover:border-rule-strong hover:text-ink lg:inline-flex"
        aria-label="Open command palette"
      >
        <Search className="size-3.5" />
        <span className="label pt-px">Search</span>
        <kbd className="ml-1 font-mono text-[10px] text-ink-faint">⌘K</kbd>
      </button>

      {mounted && (
        <div
          className={`fixed inset-0 z-100 flex items-start justify-center px-4 pt-[12vh] transition-opacity duration-150 ${
            visible ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            type="button"
            className="absolute inset-0 cursor-default bg-paper-sunken/70 backdrop-blur-sm"
            onClick={close}
            tabIndex={-1}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onKeyDown={onKeyDown}
            className={`relative w-full max-w-xl overflow-hidden rounded-2xl border border-rule-strong bg-paper-raised shadow-[var(--shadow)] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              visible ? "translate-y-0 scale-100" : "-translate-y-2 scale-[0.99]"
            }`}
          >
            <div className="flex items-center gap-3 border-b border-rule px-4">
              <Search className="size-4 shrink-0 text-ink-faint" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Jump to a section, project or link…"
                className="w-full bg-transparent py-4 text-sm text-ink outline-none placeholder:text-ink-faint"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={
                  results[active] ? `${listId}-${results[active].id}` : undefined
                }
              />
              <kbd className="shrink-0 rounded border border-rule px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                ESC
              </kbd>
            </div>

            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Commands"
              className="max-h-[52vh] overflow-y-auto p-2"
            >
              {results.length === 0 && (
                <p className="px-3 py-8 text-center text-sm text-ink-faint">
                  Nothing matches “{query}”.
                </p>
              )}

              {results.map((command, index) => {
                const showGroup = command.group !== lastGroup;
                lastGroup = command.group;
                const isActive = index === active;

                return (
                  <div key={command.id}>
                    {showGroup && (
                      <p className="label px-3 pt-3 pb-1.5 text-ink-faint">{command.group}</p>
                    )}
                    <div
                      id={`${listId}-${command.id}`}
                      role="option"
                      aria-selected={isActive}
                      data-active={isActive}
                      onMouseMove={() => setActive(index)}
                      onClick={() => runCommand(command)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                        isActive ? "bg-accent text-accent-ink" : "text-ink"
                      }`}
                    >
                      <span className={isActive ? "opacity-90" : "text-ink-faint"}>
                        {command.icon}
                      </span>
                      <span className="truncate font-medium">{command.label}</span>
                      {command.hint && (
                        <span
                          className={`ml-auto hidden truncate pl-4 text-xs sm:block ${
                            isActive ? "opacity-75" : "text-ink-faint"
                          }`}
                        >
                          {command.hint}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
