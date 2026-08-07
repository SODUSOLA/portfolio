/** Single source of truth for identity, contact details and outbound links. */
export const site = {
  name: "Oluwasemilore Odusola",
  shortName: "Oluwasemilore",
  initials: "SO",
  role: "Fullstack Software Engineer",
  location: "Lagos, Nigeria",
  tagline:
    "I build backend systems that hold up under real conditions — payment middleware that can't lose a transaction, auth that can't leak a session, queues that can't drop a job.",
  description:
    "Fullstack software engineer in Lagos building production-grade payment systems, subscription infrastructure and real-time platforms with Node.js, TypeScript, PostgreSQL and Redis.",

  email: "odusolasemilore@gmail.com",
  phone: "+2347063912732",
  phoneDisplay: "0706 391 2732",

  github: "https://github.com/SODUSOLA",
  linkedin: "https://www.linkedin.com/in/oluwasemilore-dev",

  /**
   * Absolute origin, used for canonical URLs, Open Graph tags and the sitemap.
   * Point this at the real domain once the site is deployed.
   */
  url: "https://oluwasemilore.dev",

  /**
   * Path to a resume PDF in `public/`. The download button is hidden entirely
   * while this is null, so the site never ships a link that 404s. Drop the file
   * in `public/` and set this to "/resume.pdf" to switch it on.
   */
  resumeUrl: null as string | null,
} as const;

export const navLinks = [
  { label: "About", href: "/#about" },
  { label: "Work", href: "/#work" },
  { label: "Stack", href: "/#stack" },
  { label: "Journey", href: "/#journey" },
  { label: "Contact", href: "/#contact" },
] as const;
