import { motion } from "framer-motion";
import type { TimelineEntry } from "@/data/timeline";

export default function TimelineItem({ entry, index }: { entry: TimelineEntry; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay: index * 0.08 }}
      className="relative pl-8 pb-10 border-l border-white/10 last:border-transparent last:pb-0"
    >
      <span
        className={`absolute -left-[5px] top-1 w-[9px] h-[9px] rounded-full ${
          entry.current ? "bg-accent-emerald" : "bg-foreground/30"
        }`}
      />
      <p className="text-accent-blue text-xs font-medium tracking-wider uppercase mb-1">
        {entry.period}
      </p>
      <h3 className="text-foreground font-semibold text-lg">{entry.title}</h3>
      <p className="text-foreground/50 text-sm mb-2">{entry.org}</p>
      <p className="text-foreground/70 text-sm leading-relaxed">{entry.description}</p>
    </motion.div>
  );
}