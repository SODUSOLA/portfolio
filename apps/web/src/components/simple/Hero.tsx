import type { Profile } from '@portfolio/shared';
import { isPlaceholder } from '@/lib/site';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './icons';
import { BAND, CONTAINER, HEADING } from './layout';
import { ResumeMenu } from './ResumeMenu';

/** The order of the icon row, whatever order the content lists them in. */
const ICON_ORDER: IconName[] = ['github', 'linkedin', 'email', 'medium'];

function iconLinks(profile: Profile) {
  return [
    ...profile.socials.map((social) => ({ ...social, external: true })),
    // The address lives in `profile.email`, so it is not repeated in `socials`.
    { label: 'Email', url: `mailto:${profile.email}`, icon: 'email' as const, external: false },
  ].sort((a, b) => ICON_ORDER.indexOf(a.icon) - ICON_ORDER.indexOf(b.icon));
}

/** A thin rule: the text colour, faded. */
const RULE = 'border-ink/25';

/**
 * The top of the simple view (Simple View amendment §D2, laid out after ouimet.info): on wide
 * screens a large round avatar on the left and the words on the right, stacked on phones.
 */
export function Hero({ profile }: { profile: Profile }) {
  const hasInterests = profile.interests.length > 0;

  return (
    <section aria-labelledby="hero-name" className={BAND}>
      <div className={`${CONTAINER} grid items-start gap-4 md:grid-cols-[1fr_2fr] md:gap-6`}>
        <div className="flex justify-center">
          <Avatar name={profile.name} />
        </div>

        <div className="min-w-0 text-xl font-light">
          <div className="text-center">
            <h1 id="hero-name" className={`text-balance ${HEADING}`}>
              {profile.name}
            </h1>
            {/* Hidden until it is real text: a `TODO` must not reach visitors. */}
            {!isPlaceholder(profile.headline) && (
              <p data-testid="headline" className="mt-2">
                {profile.headline}
              </p>
            )}
            <p data-testid="tagline" className="mt-2 text-balance">
              {profile.tagline}
            </p>
          </div>

          <p className="mt-4 text-pretty">{profile.shortBio}</p>

          {/* The interests sit between two thin rules; without any, one rule stays. */}
          {hasInterests && (
            <p data-testid="interests" className={`mt-6 border-y py-6 ${RULE}`}>
              Interests: {profile.interests.join(', ')}
            </p>
          )}
          <ul
            aria-label="Find me online"
            className={`flex justify-around gap-2 pt-3 ${hasInterests ? '' : `mt-6 border-t ${RULE}`}`}
          >
            {iconLinks(profile).map((link) => (
              <li key={link.icon}>
                <a
                  href={link.url}
                  aria-label={link.label}
                  title={link.label}
                  {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className="grid size-11 place-items-center rounded-full text-muted hover:text-ink"
                >
                  <Icon name={link.icon} />
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex justify-center text-base font-normal">
            <ResumeMenu label="Download CV" resumes={profile.resumes} variant="button" />
          </div>
        </div>
      </div>
    </section>
  );
}
