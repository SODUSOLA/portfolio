import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { RouterProvider } from "@/components/Router";
import { ThemeProvider } from "@/components/ThemeProvider";
import Home from "@/pages/Home";
import NotFound from "@/pages/NotFound";
import ProjectDetail from "@/pages/ProjectDetail";
import { useRoute } from "@/lib/router";
import { getProject } from "@/data/projects";

function Routes() {
  const { pathname } = useRoute();

  if (pathname === "/") return <Home />;

  const workMatch = /^\/work\/([\w-]+)$/.exec(pathname);
  if (workMatch) {
    const project = getProject(workMatch[1]);
    if (project) return <ProjectDetail key={project.id} project={project} />;
  }

  return <NotFound />;
}

export default function App() {
  return (
    <ThemeProvider>
      <RouterProvider>
        <a
          href="#main"
          className="sr-only rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-ink focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-200"
        >
          Skip to content
        </a>

        <Navbar />
        <main id="main">
          <Routes />
        </main>
        <Footer />
      </RouterProvider>
    </ThemeProvider>
  );
}
