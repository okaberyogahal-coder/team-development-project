'use client';

import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

type HomeTopLinkProps = ComponentProps<typeof Link>;

export function HomeTopLink({ href, onClick, ...props }: HomeTopLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (
      href === '/' &&
      typeof window !== 'undefined' &&
      window.location.pathname === '/' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.button === 0
    ) {
      event.preventDefault();
      if (window.location.hash) {
        window.history.pushState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  return <Link href={href} onClick={handleClick} {...props} />;
}
