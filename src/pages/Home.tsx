import Hero from "@/components/sections/Hero";
import About from "@/components/sections/About";
import Projects from "@/components/sections/Projects";
import Skills from "@/components/sections/Skills";
import Timeline from "@/components/sections/Timeline";
import Contact from "@/components/sections/Contact";
import { useDocumentMeta } from "@/lib/meta";
import { site } from "@/config/site";

export default function Home() {
  useDocumentMeta({
    title: `${site.name} — ${site.role}`,
    description: site.description,
    path: "/",
  });

  return (
    <>
      <Hero />
      <About />
      <Projects />
      <Skills />
      <Timeline />
      <Contact />
    </>
  );
}
