import type { Metadata } from "next";
import ProDashboard from "./ProDashboard";

export const metadata: Metadata = { title: "Pro dashboard · Clicker Labs" };

/** The `.dev` in the file name keeps this page out of production builds (see next.config.ts). */
export default function ProPage() {
  return <ProDashboard />;
}
