"use client";
import { useEffect } from "react";
import { applyColorTheme } from "@/lib/themes";

// Fetches the admin-chosen color theme once per page load and applies it.
// The boot script in layout.js has already painted the last-known theme.
export default function ColorTheme() {
  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (d?.colorTheme) applyColorTheme(d.colorTheme); })
      .catch(() => {});
  }, []);
  return null;
}
