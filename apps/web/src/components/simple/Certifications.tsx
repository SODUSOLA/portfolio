'use client';

import type { Certification } from '@portfolio/shared';
import Image from 'next/image';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ExternalIcon } from './icons';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW } from './layout';

/** The thumbnail's size. Certificates without a picture leave that much space, so titles line up. */
const THUMB = 'h-20 w-28 shrink-0';

type Pictured = Certification & { image: string };

/**
 * Certifications (Simple View amendment §D5): a list with a small picture of each certificate.
 * Activating a picture opens the whole image in a dialog. It is the browser's own modal dialog, so
 * focus stays inside it, Escape closes it and the page behind cannot be reached.
 */
export function Certifications({ certifications }: { certifications: Certification[] }) {
  const [shown, setShown] = useState<Pictured | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  if (certifications.length === 0) return null;

  function open(certificate: Pictured, button: HTMLButtonElement) {
    // Safari does not focus a clicked button, and focus has to come back here afterwards.
    button.focus();
    opener.current = button;
    // Fill the dialog before showing it, so there is something in it to focus.
    flushSync(() => setShown(certificate));
    dialog.current?.showModal();
  }

  const close = () => dialog.current?.close();

  return (
    <section id="certifications" aria-labelledby="certifications-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="certifications-heading" className={HEADING}>
          Certifications
        </h2>
        <ul className={LIST_BOX}>
          {certifications.map((certificate) => {
            const { id, title, issuer, year, image, credentialUrl } = certificate;
            return (
              <li key={id} className={`flex items-center gap-4 ${LIST_ROW}`}>
                {image ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`View the full ${title} certificate`}
                    onClick={(event) => open({ ...certificate, image }, event.currentTarget)}
                    className={`relative cursor-zoom-in overflow-hidden rounded border border-card-line ${THUMB}`}
                  >
                    {/* The button carries the name. Only files on this site can be resized. */}
                    <Image
                      src={image}
                      alt=""
                      fill
                      sizes="112px"
                      unoptimized={!image.startsWith('/')}
                      className="object-cover"
                    />
                  </button>
                ) : (
                  <span aria-hidden="true" className={`hidden sm:block ${THUMB}`} />
                )}
                <div className="min-w-0">
                  <h3 className="leading-snug font-medium text-balance">{title}</h3>
                  <p className="text-sm text-muted">
                    {issuer}
                    {year ? ` · ${year}` : ''}
                  </p>
                  {credentialUrl && (
                    <p className="mt-1 text-sm">
                      <a
                        href={credentialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded text-accent hover:underline"
                      >
                        View credential
                        <ExternalIcon />
                        <span className="sr-only"> ({title}, opens in a new tab)</span>
                      </a>
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby={shown ? titleId : undefined}
        onClose={() => {
          setShown(null);
          opener.current?.focus();
        }}
        // A click on the dialog element itself is a click on the dimmed page around its contents.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100%-2rem))] rounded-md border border-card-line bg-surface p-0 text-ink backdrop:bg-scrim"
      >
        {shown && (
          <div className="p-4">
            <div className="flex items-start justify-between gap-4">
              <h3 id={titleId} className="text-xl leading-tight font-medium text-balance">
                {shown.title}
              </h3>
              <button
                type="button"
                onClick={close}
                className="shrink-0 rounded-md border border-ink px-3 py-1.5 hover:bg-ink hover:text-surface"
              >
                Close
              </button>
            </div>
            {/* The original file, so small print stays readable. */}
            <img
              src={shown.image}
              alt={`${shown.title} certificate`}
              className="mt-3 max-h-[70dvh] w-full object-contain"
            />
          </div>
        )}
      </dialog>
    </section>
  );
}
