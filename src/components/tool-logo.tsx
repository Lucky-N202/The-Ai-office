"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Hosts next/image is allowed to optimize — MUST mirror `images.remotePatterns`
 * in next.config.ts. Logos from any other host (e.g. a vendor's own CDN, which
 * is what people paste into the submit form) used to render as a broken image
 * until someone hand-added the host to the config. They now load through a
 * plain <img> instead, so no config change is needed per submission.
 */
const OPTIMIZABLE_HOSTS = [
  "www.google.com",
  "images.unsplash.com",
  "unpkg.com",
  "www.doctranslator.io",
  "photoshoot.app",
];

function canOptimize(src: string): boolean {
  if (src.startsWith("/")) return true; // our own /public assets
  try {
    const host = new URL(src).hostname;
    return OPTIMIZABLE_HOSTS.includes(host) || host.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

/**
 * Fills its (relatively positioned, overflow-hidden) parent. Shows the tool's
 * initial on a neutral tile when the logo is missing or fails to load, so a
 * dead link never leaves a blank or broken-image icon on the page.
 */
export function ToolLogo({ src, name, sizes }: { src?: string | null; name: string; sizes: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-[var(--color-primary-muted)] text-sm font-semibold text-[var(--color-primary)]"
      >
        {name.trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }

  if (canOptimize(src)) {
    return (
      <Image
        src={src}
        alt={`${name} logo`}
        fill
        sizes={sizes}
        className="object-cover"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary vendor hosts can't be allowlisted ahead of time
    <img
      src={src}
      alt={`${name} logo`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="absolute inset-0 h-full w-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}
