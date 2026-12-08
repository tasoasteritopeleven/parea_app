import { useState, type ReactNode } from 'react';

/**
 * A person's photo, or their initials when there is none or it fails to load
 * (offline, blocked host, expired link). Never a broken-image icon with the
 * name printed over it. The image is decorative: the name sits beside it.
 */
export function PhotoOrInitials({
  src,
  name,
  imgClassName = 'w-full h-full object-cover',
  fallback,
}: {
  src?: string | null;
  name: string;
  imgClassName?: string;
  /** Shown instead of the initials when there is no photo or it fails to load. */
  fallback?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Hidden from screen readers like the photo (alt=""): they hear the name once, not «Al Alex».
  if (!src || failedSrc === src) return <span aria-hidden="true">{fallback ?? name.substring(0, 2)}</span>;
  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={imgClassName}
    />
  );
}
