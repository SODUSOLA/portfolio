'use client';

import { useSyncExternalStore } from 'react';

/** `#v2-0-0` or `#unreleased`: the address of one entry in the simple view's career changelog. */
const RELEASE_HASH = /^#(v\d+-\d+-\d+|unreleased)$/;

/**
 * Whether this visit came by a link to a release. The release only exists in the simple view, so
 * such a visit is shown there, even where the canvas is the default. Nothing is saved. It holds
 * until the visitor chooses a view, so moving to another section does not swap the page under them.
 */
let followed = false;
const listeners = new Set<() => void>();

function look() {
  if (RELEASE_HASH.test(window.location.hash)) followed = true;
  return followed;
}

function subscribe(notify: () => void) {
  const onHashChange = () => {
    look();
    notify();
  };
  listeners.add(notify);
  window.addEventListener('hashchange', onHashChange);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('hashchange', onHashChange);
  };
}

export function useReleaseLink(): boolean {
  // The server never sees the part of an address after `#`.
  return useSyncExternalStore(subscribe, look, () => false);
}

/** Ends it, and takes the release out of the address so that a reload does not bring it back. */
export function leaveReleaseLink() {
  followed = false;
  const { hash, pathname, search } = window.location;
  if (RELEASE_HASH.test(hash)) {
    window.history.replaceState(window.history.state, '', pathname + search);
  }
  listeners.forEach((notify) => notify());
}
