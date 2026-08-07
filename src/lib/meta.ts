import { useEffect } from "react";
import { site } from "@/config/site";

interface Meta {
  title: string;
  description: string;
  /** Path only, e.g. "/work/halocity". */
  path: string;
}

function setTag(selector: string, create: () => HTMLElement, content: string) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = create();
    document.head.appendChild(element);
  }
  if (element instanceof HTMLLinkElement) {
    element.href = content;
  } else {
    element.setAttribute("content", content);
  }
}

function meta(name: string, value: string, attribute: "name" | "property" = "name") {
  setTag(`meta[${attribute}="${name}"]`, () => {
    const element = document.createElement("meta");
    element.setAttribute(attribute, name);
    return element;
  }, value);
}

/**
 * Keeps title, description, canonical and social tags in sync with the route.
 * The site is a static SPA, so crawlers that execute JS see the right tags and
 * the rest fall back to what index.html ships.
 */
export function useDocumentMeta({ title, description, path }: Meta): void {
  useEffect(() => {
    const url = `${site.url}${path}`;

    document.title = title;
    meta("description", description);
    setTag('link[rel="canonical"]', () => {
      const link = document.createElement("link");
      link.rel = "canonical";
      return link;
    }, url);

    meta("og:title", title, "property");
    meta("og:description", description, "property");
    meta("og:url", url, "property");
    meta("twitter:title", title);
    meta("twitter:description", description);
  }, [description, path, title]);
}
