import { createContext, useContext } from "react";

export interface RouteState {
  /** Pathname with any trailing slash stripped, e.g. "/work/halocity". */
  pathname: string;
  /** Fragment including the leading "#", or "" when absent. */
  hash: string;
}

export const RouteContext = createContext<RouteState>({ pathname: "/", hash: "" });

export function useRoute(): RouteState {
  return useContext(RouteContext);
}

export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
}

/**
 * Client-side navigation. Emits a "routechange" event that RouterProvider
 * listens for, since pushState alone fires nothing.
 */
export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const url = new URL(to, window.location.origin);
  const isSamePage =
    url.pathname === window.location.pathname && url.search === window.location.search;

  if (options.replace) {
    window.history.replaceState(null, "", url);
  } else {
    window.history.pushState(null, "", url);
  }

  window.dispatchEvent(new CustomEvent("routechange", { detail: { isSamePage } }));
}

/** True for links that must fall through to the browser (external, new tab, download). */
export function isExternalHref(href: string): boolean {
  return /^([a-z][a-z\d+\-.]*:|\/\/)/i.test(href) && !href.startsWith("/");
}
