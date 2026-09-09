"use client";

import Image from "next/image";
import { useHasCustomLogo } from "./auth-logo-provider";

export function AuthLogo({ alt }: { alt: string }) {
  const hasCustomLogo = useHasCustomLogo();

  if (hasCustomLogo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/api/public/logo"
        alt={alt}
        className="h-11 w-auto"
      />
    );
  }

  return (
    <Image
      src="/wrms_pro_logo.png"
      alt={alt}
      width={1447}
      height={231}
      className="h-11 w-auto mix-blend-multiply dark:invert dark:grayscale dark:brightness-200 dark:contrast-200 dark:mix-blend-screen"
      priority
    />
  );
}
