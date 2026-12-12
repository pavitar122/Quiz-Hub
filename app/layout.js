import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import RegisterSW from "@/components/RegisterSW";
import SplashScreen from "@/components/SplashScreen";
import ColorTheme from "@/components/ColorTheme";
import localFont from "next/font/local";

// The font files live in app/fonts, so a build never depends on Google Fonts:
// next/font/google crashed a deploy when Google returned a font URL without a
// file extension. Both are variable fonts, one file for every weight.
const jakarta = localFont({ src: "./fonts/plus-jakarta-sans-latin.woff2", weight: "400 800", variable: "--font-jakarta", display: "swap" });
// Extra characters such as the rupee sign; only fetched by pages that use them.
const jakartaExt = localFont({
  src: "./fonts/plus-jakarta-sans-latin-ext.woff2", weight: "400 800", variable: "--font-jakarta-ext", display: "swap",
  preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
const jbMono = localFont({ src: "./fonts/jetbrains-mono-latin.woff2", weight: "500 600", variable: "--font-jbmono", display: "swap" });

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
      <body className={`${jakarta.variable} ${jakartaExt.variable} ${jbMono.variable}`}>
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
