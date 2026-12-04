import type {
  Certification,
  ChangelogRelease,
  ExperienceEntry,
  FollowAlong,
  GuestbookPublicEntry,
  Post,
  Profile,
  Project,
  SkillCategory,
} from '@portfolio/shared';
import { Certifications } from './Certifications';
import { Changelog } from './Changelog';
import { Contact } from './Contact';
import { Experience } from './Experience';
import { FollowAlongs } from './FollowAlongs';
import { Guestbook } from './Guestbook';
import { Hero } from './Hero';
import { BANDS, CONTAINER } from './layout';
import { Projects } from './Projects';
import { SimpleHeader, type SectionId } from './SimpleHeader';
import { Skills } from './Skills';
import { Writing } from './Writing';

/**
 * The simple view (Simple View amendment): what the server renders, and what visitors get on phones
 * or when they choose it. Its look follows ouimet.info, with this site's own words; the colours and
 * font live under `.simple-theme` in globals.css, so nothing here changes the canvas. It shows
 * everything: there is no track picker. It must not import canvas code.
 */
export function SimpleView({
  profile,
  projects,
  experience,
  skills,
  certifications,
  posts,
  followalongs,
  changelog,
  guestbook,
}: {
  profile: Profile;
  projects: Project[];
  experience: ExperienceEntry[];
  skills: SkillCategory[];
  certifications: Certification[];
  posts: Post[];
  followalongs: FollowAlong[];
  changelog: ChangelogRelease[];
  guestbook: GuestbookPublicEntry[];
}) {
  const empty: SectionId[] = [];
  if (experience.length === 0) empty.push('experience');
  if (posts.length === 0) empty.push('writing');
  if (followalongs.length === 0) empty.push('followalongs');
  if (changelog.length === 0) empty.push('changelog');

  return (
    <div className="simple-theme">
      <SimpleHeader name={profile.name} resumes={profile.resumes} empty={empty} />
      <main id="main" tabIndex={-1} className={BANDS}>
        <Hero profile={profile} />
        <Projects projects={projects} />
        <Experience entries={experience} />
        <Skills categories={skills} />
        <Certifications certifications={certifications} />
        <Writing posts={posts} projects={projects} />
        <FollowAlongs entries={followalongs} />
        <Changelog releases={changelog} />
        <Guestbook entries={guestbook} />
        <Contact profile={profile} />
      </main>
      {/* Where the floating "Switch to canvas view" button sits, leave it room below the words. */}
      <footer className="border-t border-line py-4 canvas-capable:pb-16">
        <div className={`${CONTAINER} text-right text-sm text-muted`}>
          © {new Date().getFullYear()} {profile.name}
        </div>
      </footer>
    </div>
  );
}
