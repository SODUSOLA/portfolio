'use client';

import { matchesTrack, POST_SOURCE_LABELS } from '@portfolio/shared';
import type { NodeProps, NodeTypes } from '@xyflow/react';
import { useSiteData } from '@/components/SiteDataProvider';
import { useTrack } from '@/components/track';
import { GuestbookForm } from '@/components/mobile/GuestbookForm';
import { STATUS_LABEL } from '@/lib/project-status';
import { formatDay, formatPeriod } from '@/lib/format';
import { resumeKeyFor, taglineFor } from '@/lib/track-copy';
import { CertificateThumb } from '@/components/shared/CertificateThumb';
import { ChefAvatar } from '@/components/kitchen/ChefAvatar';
import { OrderTicket } from '@/components/kitchen/OrderTicket';
import { MemoryGame, TicTacToe } from './Kitchen';
import { Frame, Note, NoteLabel, SideHandles, noteColor } from './Frame';
import type { BoardNode } from './layout';
import { ProjectDiagram } from './ProjectDiagram';

/**
 * One component per kind of node. They read the content from the site data and the visitor's track
 * from `useTrack()`, so the nodes array itself never changes when the track does: only the
 * dimming does (Amendment 1 §E). Dimmed things stay in the DOM, readable and clickable.
 */

const RESUME_BUTTONS = [
  { key: 'backend', text: 'Backend CV' },
  { key: 'dataScience', text: 'Data Science CV' },
] as const;

const linkClass = 'font-bold underline decoration-2 underline-offset-2';

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
    </a>
  );
}

// ---------- hero (the centre node) ----------

function HeroNode() {
  const { profile } = useSiteData();
  const { track } = useTrack();
  const selected = track ? resumeKeyFor(track) : undefined;

  return (
    <Frame title={profile.preferredName} level={1}>
      <p className="-mt-3 text-xl text-cv-muted">{profile.name}</p>
      <p className="text-2xl font-bold" data-testid="canvas-tagline">
        {taglineFor(profile, track)}
      </p>
      <p className="text-lg">{profile.shortBio}</p>

      {/* The two CVs, as sticky notes (Amendment 1 §E). The selected track's one gets a ring. */}
      <div className="mt-auto flex gap-5">
        {RESUME_BUTTONS.map(({ key, text }, index) => (
          <Note
            key={key}
            color={key === 'backend' ? 'yellow' : 'mint'}
            tilt={index === 0 ? -2 : 2}
            className={selected === key ? 'ring-4 ring-cv-accent' : ''}
          >
            <a
              href={profile.resumes[key].url}
              download
              title={profile.resumes[key].label}
              aria-label={`Download ${text}`}
              className="text-lg font-extrabold"
            >
              {text}
            </a>
          </Note>
        ))}
      </div>
    </Frame>
  );
}

// ---------- the "Backend projects" / "Data science projects" labels ----------

const CLUSTER_TITLES = { backend: 'Backend projects', data: 'Data science projects' } as const;

function ClusterNode({ data }: NodeProps<BoardNode>) {
  const { track } = useTrack();
  if (data.kind !== 'cluster') return null;
  const dimmed = track !== undefined && track !== data.track;

  return (
    <div
      className={`flex h-full w-full items-center justify-center rounded-full border-2 border-cv-accent bg-cv-frame px-6 transition-opacity duration-500 ${
        dimmed ? 'cv-dim' : ''
      }`}
      data-dimmed={dimmed ? 'true' : undefined}
    >
      <SideHandles />
      <button
        type="button"
        aria-label={`Zoom to ${CLUSTER_TITLES[data.track]}`}
        className="cursor-zoom-in text-xl font-extrabold hover:underline"
      >
        {CLUSTER_TITLES[data.track]}
      </button>
      {/* Outside the button so its accessible name matches its visible text (WCAG 2.5.3). */}
      <span aria-hidden="true" className="ml-2 text-xl font-extrabold">
        · {data.count}
      </span>
    </div>
  );
}

// ---------- one frame per project ----------

function ProjectNode({ data }: NodeProps<BoardNode>) {
  const { projects } = useSiteData();
  const { track } = useTrack();
  if (data.kind !== 'project') return null;
  const project = projects.find((p) => p.slug === data.slug);
  if (!project) return null;

  return (
    <Frame title={project.title} dimmed={!matchesTrack(project, track)}>
      <div className="-mt-2 flex items-center justify-between gap-3">
        <p className="text-lg text-cv-muted">{project.summary}</p>
        <span className="shrink-0 rounded-full border border-cv-line px-3 py-1 text-sm">
          {STATUS_LABEL[project.status]}
        </span>
      </div>

      <Note color="yellow" tilt={-0.8}>
        <NoteLabel>The problem</NoteLabel>
        <p className="text-base">{project.problem}</p>
      </Note>
      <Note color="mint" tilt={0.8}>
        <NoteLabel>Stack</NoteLabel>
        <ul className="flex flex-wrap gap-1.5">
          {project.stack.map((tech) => (
            <li key={tech} className="rounded-full border border-cv-note-ink/50 px-2.5 text-sm">
              {tech}
            </li>
          ))}
        </ul>
      </Note>
      <Note color="pink" tilt={-0.6}>
        <NoteLabel>The outcome</NoteLabel>
        <p className="text-base">{project.outcome}</p>
      </Note>

      {/* The architecture diagram when there is one; otherwise "what I built" fills the space. */}
      {project.diagram ? (
        <div className="min-h-0 flex-1 rounded-lg border border-cv-line p-2">
          <ProjectDiagram diagram={project.diagram} title={project.title} />
        </div>
      ) : (
        project.role && (
          <Note color="sky" tilt={0.6} className="min-h-0 flex-1 overflow-hidden">
            <NoteLabel>What I built</NoteLabel>
            <p className="text-base">{project.role}</p>
          </Note>
        )
      )}

      {(project.links.github || project.links.live) && (
        <p className="mt-auto flex gap-5 text-base">
          {project.links.github && (
            <ExternalLink href={project.links.github}>
              GitHub ↗<span className="sr-only"> ({project.title})</span>
            </ExternalLink>
          )}
          {project.links.live && (
            <ExternalLink href={project.links.live}>
              Live ↗<span className="sr-only"> ({project.title})</span>
            </ExternalLink>
          )}
        </p>
      )}
    </Frame>
  );
}

// ---------- experience ----------

function ExperienceNode() {
  const { experience } = useSiteData();
  const { track } = useTrack();
  return (
    <Frame title="Experience">
      {/* Two newspaper-style columns: a wide frame is far easier to read when zoomed to. */}
      <ol className="columns-2 gap-4">
        {experience.map((entry, index) => (
          <li key={entry.id} className="mb-4 break-inside-avoid">
            <Note
              color={noteColor(index)}
              dimmed={!matchesTrack(entry, track)}
              tilt={index % 2 === 0 ? -0.5 : 0.5}
            >
              <h3 className="text-xl font-extrabold">{entry.role}</h3>
              <p className="text-base font-semibold">
                {entry.org} · {formatPeriod(entry.start, entry.end)}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
                {entry.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </Note>
          </li>
        ))}
      </ol>
    </Frame>
  );
}

// ---------- skills ----------

function SkillsNode() {
  const { skills } = useSiteData();
  const { track } = useTrack();
  return (
    <Frame title="Skills">
      <ul className="grid grid-cols-3 gap-4">
        {skills.map((category, index) => (
          <li key={category.category}>
            <Note
              color={noteColor(index)}
              dimmed={!matchesTrack(category, track)}
              tilt={index % 2 === 0 ? -0.8 : 0.8}
              className="h-full"
            >
              <h3 className="mb-2 text-lg font-extrabold">{category.category}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {category.skills.map((skill) => (
                  <li
                    key={skill}
                    className="rounded-full border border-cv-note-ink/50 px-2.5 text-sm"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </Note>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// ---------- achievements and certifications ----------

function RecognitionNode() {
  const { achievements, certifications } = useSiteData();
  const { track } = useTrack();
  return (
    <Frame title="Achievements & Certifications">
      {achievements.length > 0 && (
        <>
          <h3 className="text-2xl font-bold">Achievements</h3>
          <ul className="grid grid-cols-3 gap-4">
            {achievements.map((achievement, index) => (
              <li key={achievement.id}>
                <Note
                  color={noteColor(index)}
                  dimmed={!matchesTrack(achievement, track)}
                  tilt={index % 2 === 0 ? -1 : 1}
                  className="h-full"
                >
                  <h4 className="font-extrabold">{achievement.title}</h4>
                  <p className="text-sm font-semibold">
                    {achievement.issuer} · {achievement.year}
                  </p>
                  <p className="mt-1 text-sm">{achievement.description}</p>
                </Note>
              </li>
            ))}
          </ul>
        </>
      )}
      {certifications.length > 0 && (
        <>
          <h3 className="text-2xl font-bold">Certifications</h3>
          <ul className="grid grid-cols-3 gap-4">
            {certifications.map((cert, index) => (
              <li key={cert.id}>
                <Note
                  color={noteColor(index + 2)}
                  dimmed={!matchesTrack(cert, track)}
                  tilt={index % 2 === 0 ? 1 : -1}
                  className="h-full"
                >
                  {cert.image && <CertificateThumb src={cert.image} title={cert.title} />}
                  <h4 className="font-extrabold">{cert.title}</h4>
                  <p className="text-sm font-semibold">
                    {cert.issuer}
                    {cert.year ? ` · ${cert.year}` : ''}
                  </p>
                  {cert.credentialUrl && (
                    <p className="mt-1 text-sm">
                      <ExternalLink href={cert.credentialUrl}>
                        View credential ↗<span className="sr-only"> ({cert.title})</span>
                      </ExternalLink>
                    </p>
                  )}
                </Note>
              </li>
            ))}
          </ul>
        </>
      )}
    </Frame>
  );
}

// ---------- blog ----------

const POSTS_SHOWN = 5;

function BlogNode() {
  const { posts, profile } = useSiteData();
  const shown = posts.slice(0, POSTS_SHOWN);
  const hidden = posts.length - shown.length;
  return (
    <Frame title="Writing">
      {shown.length === 0 ? (
        <p className="text-lg text-cv-muted">Posts are on the way. Check back soon!</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((post, index) => (
            <li key={post.url}>
              <Note color={noteColor(index + 1)} tilt={index % 2 === 0 ? -0.6 : 0.6}>
                <p className="text-sm font-semibold">
                  {POST_SOURCE_LABELS[post.source]} ·{' '}
                  <time dateTime={post.publishedAt}>{formatDay(post.publishedAt)}</time>
                </p>
                <h3 className="text-lg font-extrabold">
                  <ExternalLink href={post.url}>
                    {post.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </ExternalLink>
                </h3>
              </Note>
            </li>
          ))}
        </ul>
      )}
      {(hidden > 0 || profile.links.medium) && (
        <p className="mt-auto text-base text-cv-muted">
          {hidden > 0 && <>{hidden} more in the simple view. </>}
          {profile.links.medium && (
            <ExternalLink href={profile.links.medium}>All on Medium ↗</ExternalLink>
          )}
        </p>
      )}
    </Frame>
  );
}

// ---------- guestbook: entries as sticky notes on the board ----------

const GUESTBOOK_SHOWN = 12;
const GUESTBOOK_TILTS = [-2.2, 1.6, -1.1, 2.4, -1.7, 1.2];

function GuestbookNode() {
  const { guestbook } = useSiteData();
  const shown = guestbook.slice(0, GUESTBOOK_SHOWN);
  return (
    <Frame title="Guestbook">
      {shown.length === 0 ? (
        <p className="text-lg text-cv-muted">No notes yet. Be the first to leave one!</p>
      ) : (
        <ul className="grid grid-cols-3 gap-5">
          {shown.map((entry, index) => (
            <li key={entry.id}>
              <Note
                color={noteColor(index)}
                tilt={GUESTBOOK_TILTS[index % GUESTBOOK_TILTS.length] ?? 0}
                className="h-full"
              >
                {/* Plain text only: React escapes it, so a visitor's markup never runs. */}
                <p className="line-clamp-5 text-base">{entry.message}</p>
                <p className="mt-2 text-sm font-extrabold">— {entry.name}</p>
              </Note>
            </li>
          ))}
        </ul>
      )}
      {/* The same form as the simple view. `nodrag nopan nowheel` let people type, select text and
          scroll the message box without moving the frame or the board. */}
      <div
        data-no-zoom
        className="nodrag nopan nowheel mt-auto [&_input]:border-cv-line [&_textarea]:border-cv-line [&>form]:border-cv-line [&>form]:bg-cv-bg [&>form]:shadow-none"
      >
        <GuestbookForm />
      </div>
    </Frame>
  );
}

// ---------- contact ----------

function ContactNode() {
  const { profile } = useSiteData();
  const links = [
    { href: `mailto:${profile.email}`, text: profile.email, external: false },
    { href: profile.links.github, text: 'GitHub ↗', external: true },
    { href: profile.links.linkedin, text: 'LinkedIn ↗', external: true },
    ...(profile.links.medium
      ? [{ href: profile.links.medium, text: 'Medium ↗', external: true }]
      : []),
  ];
  return (
    <Frame title="Say hello">
      <p className="text-lg">
        Have a project, a role, or just a question? My inbox is open.
        {profile.availability && ` ${profile.availability}.`}
      </p>
      <ul className="flex flex-wrap gap-4">
        {links.map((link, index) => (
          <li key={link.href}>
            <Note color={noteColor(index + 3)} tilt={index % 2 === 0 ? -1.2 : 1.2}>
              {link.external ? (
                <ExternalLink href={link.href}>{link.text}</ExternalLink>
              ) : (
                <a href={link.href} className={linkClass}>
                  {link.text}
                </a>
              )}
            </Note>
          </li>
        ))}
      </ul>
      <p className="mt-auto text-base text-cv-muted">{profile.location}</p>
    </Frame>
  );
}

// ---------- kitchen (order ticket first, games on the side) ----------

function KitchenNode() {
  return (
    <Frame title="The Kitchen">
      <p className="text-lg">
        Got an idea? Pick your ingredients, place an order, and I&apos;ll get back to you.
      </p>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px] grid-rows-[minmax(0,1fr)] gap-10">
        {/* The main thing: the order ticket. Frames have a fixed height, so if the ticket ever
            outgrows it (long answers, errors, larger text) this column scrolls instead of cutting
            off the "Place order" button. The padding keeps focus outlines from being clipped. */}
        <div data-testid="order-column" className="nowheel -m-1 min-h-0 overflow-y-auto p-1">
          <OrderTicket
            variant="canvas"
            renderAvatar={(state) => (
              <ChefAvatar state={state} variant="canvas" className="self-end" />
            )}
          />
        </div>
        {/* The side dish: the games, kept small and quiet. */}
        <aside aria-label="While you wait" className="flex flex-col gap-4">
          <h3 className="text-xl font-bold text-cv-muted">While you wait</h3>
          <MemoryGame />
          <TicTacToe />
        </aside>
      </div>
    </Frame>
  );
}

/** React Flow looks a node up by its `type`, which layout.ts sets to the node's kind. */
export const nodeTypes: NodeTypes = {
  hero: HeroNode,
  cluster: ClusterNode,
  project: ProjectNode,
  experience: ExperienceNode,
  skills: SkillsNode,
  recognition: RecognitionNode,
  blog: BlogNode,
  guestbook: GuestbookNode,
  contact: ContactNode,
  kitchen: KitchenNode,
};
