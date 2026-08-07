import { useCallback, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import {
  isExternalHref,
  navigate,
  normalizePath,
  RouteContext,
  type RouteState,
} from "@/lib/router";

function readLocation(): RouteState {
  return { pathname: normalizePath(window.location.pathname), hash: window.location.hash };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<RouteState>(readLocation);

  useEffect(() => {
    const sync = (event: Event) => {
      const next = readLocation();
      setRoute(next);

      const samePage = (event as CustomEvent<{ isSamePage?: boolean }>).detail?.isSamePage;
      const behavior = prefersReducedMotion() ? "auto" : "smooth";

      if (next.hash) {
        // Two frames: one for the route's render to commit, one for layout to
        // settle, so cross-page anchor links land on the right offset.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            document.querySelector(next.hash)?.scrollIntoView({ behavior, block: "start" });
          })
        );
      } else if (!samePage) {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    };

    window.addEventListener("popstate", sync);
    window.addEventListener("routechange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("routechange", sync);
    };
  }, []);

  return <RouteContext.Provider value={route}>{children}</RouteContext.Provider>;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  to: string;
  replace?: boolean;
};

/**
 * Anchor that routes in-app for internal hrefs and behaves like a plain link
 * otherwise — including for modifier-clicks, so open-in-new-tab still works.
 */
export function Link({ to, replace, onClick, target, ...rest }: LinkProps) {
  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if (target && target !== "_self") return;
      if (isExternalHref(to)) return;

      event.preventDefault();
      navigate(to, { replace });
    },
    [onClick, replace, target, to]
  );

  return <a href={to} target={target} onClick={handleClick} {...rest} />;
}
