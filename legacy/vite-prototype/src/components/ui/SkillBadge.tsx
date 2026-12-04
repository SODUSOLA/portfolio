export default function SkillBadge({ label }: { label: string }) {
  return (
    <span className="inline-block px-3 py-1.5 rounded-md bg-surface border border-white/10 text-foreground/80 text-sm hover:border-accent-blue/50 hover:text-foreground transition-colors">
      {label}
    </span>
  );
}