import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import RegisterSW from "@/components/RegisterSW";
import SplashScreen from "@/components/SplashScreen";
import ColorTheme from "@/components/ColorTheme";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";

// Self-hosted at build time by next/font: no third-party request, no
// render-blocking stylesheet, and no layout shift when the font arrives.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const jbMono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-jbmono", display: "swap" });

// Runs synchronously before first paint so the dark/light theme is applied
// immediately instead of flashing the default theme and then switching.
// It also decides whether the intro animation plays: once per browser
// session, never with reduced motion. Skipping is a class on <html>, so the
// server-rendered intro is hidden before it can ever paint.
const BOOT_SCRIPT = `(function(){try{
  var d=document.documentElement;
  var saved = localStorage.getItem("theme");
  var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (dark) d.classList.add("dark");
  var color = localStorage.getItem("qh-color");
  if (color) d.setAttribute("data-color", color);
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || sessionStorage.getItem("qh-intro-shown") === "1") d.classList.add("intro-skip");
  else sessionStorage.setItem("qh-intro-shown","1");
}catch(e){document.documentElement.classList.add("intro-skip");}})();`;

export const metadata = {
  title: "Quiz Hub — Civil Engineering Practice",
  description: "Practice, test and listen — civil engineering objective questions with progress sync.",
  applicationName: "Quiz Hub",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Quiz Hub",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/logo.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: [{ url: "/favicon.ico", sizes: "any" }],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0e1a" },
    { media: "(prefers-color-scheme: light)", color: "#f5f6fb" },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Quiz Hub" />
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className={`${jakarta.variable} ${jbMono.variable}`}>
        <SplashScreen />
        <AuthProvider>
          <Navbar />
          <main id="app">{children}</main>
        </AuthProvider>
        <RegisterSW />
        <ColorTheme />
      </body>
    </html>
  );
}
