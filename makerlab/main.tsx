import { MakerLabHost } from "./MakerLabHost";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import StudioShell from "@/components/StudioShell";
import "@fontsource-variable/schibsted-grotesk/index.css";
import "@fontsource-variable/fredoka/index.css";
import "@/app/globals.css";
import "./fonts.css";

// app/layout.tsx does this in an inline script, which MakerLab's CSP blocks.
try {
  if (localStorage.getItem("clicker-labs.theme") === "dark") document.documentElement.classList.add("dark");
} catch { /* Storage can be blocked inside an iframe. */ }

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MakerLabHost><StudioShell /></MakerLabHost>
  </StrictMode>,
);
