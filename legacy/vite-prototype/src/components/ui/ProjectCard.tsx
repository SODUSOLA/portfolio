import { motion } from "framer-motion";
import { Github, ExternalLink } from "lucide-react";
import type { Project } from "@/data/projects";

const statusLabel: Record<Project["status"], string> = {
  live: "Live",
  "in-progress": "In Progress",
  "hackathon-build": "Hackathon Build",
  "demo-down": "Demo Down",
};

const statusColor: Record<Project["status"], string> = {
  live: "bg-accent-emerald/15 text-accent-emerald",
  "in-progress": "bg-accent-blue/15 text-accent-blue",
  "hackathon-build": "bg-accent-violet/15 text-accent-violet",
  "demo-down": "bg-foreground/10 text-foreground/60",
};

export default function ProjectCard({ project, index }: { project: Project; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: (index % 3) * 0.08 }}
      className="group relative bg-surface border border-white/10 rounded-xl p-6 flex flex-col h-full hover:border-accent-blue/40 transition-colors"
    >
      <div className="flex items-start justify-between mb-3 gap-3">
        <h3 className="text-foreground font-semibold text-xl">{project.title}</h3>
        <span className={`shrink-0 text-xs font-medium px-2.5 py-1 rounded-full ${statusColor[project.status]}`}>
          {statusLabel[project.status]}
        </span>
      </div>

      <p className="text-accent-blue/90 text-sm font-medium mb-3">{project.tagline}</p>

      <p className="text-foreground/60 text-sm leading-relaxed mb-4">{project.problem}</p>

      <div className="mb-4">
        <p className="text-foreground/40 text-xs font-semibold tracking-wider uppercase mb-1.5">My Role</p>
        <p className="text-foreground/70 text-sm leading-relaxed">{project.role}</p>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {project.stack.map((tech) => (
          <span key={tech} className="text-xs px-2 py-1 rounded bg-background text-foreground/60 border border-white/5">
            {tech}
          </span>
        ))}
      </div>

      <p className="text-foreground/50 text-sm italic mb-5">{project.outcome}</p>

      <div className="mt-auto flex gap-3 pt-2 border-t border-white/5">
        {project.githubUrl && (
          <a
            href={project.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-foreground/70 text-sm hover:text-foreground transition-colors"
          >
            <Github className="w-4 h-4" />
            Code
          </a>
        )}
        {project.liveUrl && (
          <a
            href={project.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-foreground/70 text-sm hover:text-foreground transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Live Demo
          </a>
        )}
      </div>
    </motion.div>
  );
}