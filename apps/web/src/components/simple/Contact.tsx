import type { Profile } from '@portfolio/shared';
import { ExternalIcon, Icon, type IconName } from './icons';
import { BAND, CONTAINER, HEADING, LIST_BOX, LIST_ROW } from './layout';

/** `https://www.example.com/me/` -> `example.com/me`: the address as a person would read it out. */
const shortAddress = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** How to get in touch (Simple View amendment §D10): email, LinkedIn and GitHub, a row each. */
export function Contact({ profile }: { profile: Profile }) {
  const { github, linkedin } = profile.links;
  const rows: { icon: IconName; label: string; url: string; text: string; external: boolean }[] = [
    {
      icon: 'email',
      label: 'Email',
      url: `mailto:${profile.email}`,
      text: profile.email,
      external: false,
    },
    {
      icon: 'linkedin',
      label: 'LinkedIn',
      url: linkedin,
      text: shortAddress(linkedin),
      external: true,
    },
    { icon: 'github', label: 'GitHub', url: github, text: shortAddress(github), external: true },
  ];

  return (
    <section id="contact" aria-labelledby="contact-heading" className={BAND}>
      <div className={CONTAINER}>
        <h2 id="contact-heading" className={HEADING}>
          Contact
        </h2>
        <ul className={LIST_BOX}>
          {rows.map((row) => (
            <li key={row.icon} className={`flex items-center gap-3 ${LIST_ROW}`}>
              <span className="shrink-0 text-muted">
                <Icon name={row.icon} />
              </span>
              <div className="min-w-0 sm:flex sm:gap-3">
                <p className="sm:w-24 sm:shrink-0">{row.label}</p>
                <p className="min-w-0 wrap-anywhere">
                  <a
                    href={row.url}
                    {...(row.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="rounded text-accent hover:underline"
                  >
                    {row.external ? (
                      <>
                        {row.text.slice(0, -3)}
                        {/* The icon keeps the last letters company, so it never wraps alone. */}
                        <span className="whitespace-nowrap">
                          {row.text.slice(-3)}
                          <ExternalIcon />
                        </span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </>
                    ) : (
                      row.text
                    )}
                  </a>
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
