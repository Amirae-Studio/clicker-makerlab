import type { Metadata } from "next";
import { Schibsted_Grotesk, Fredoka } from "next/font/google";
import "./globals.css";

const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin"] });
const fredoka = Fredoka({ variable: "--font-fredoka", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Clicker Labs",
  description: "Turn any picture into a 3D-printable fidget clicker with an MX switch inside.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${fredoka.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{
          __html: 'try{if(localStorage.getItem("clicker-labs.theme")==="dark")document.documentElement.classList.add("dark")}catch{}',
        }} />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
