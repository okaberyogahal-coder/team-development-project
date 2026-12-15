"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HomeTopLink } from "./HomeTopLink";
import { homeNavItems } from "./home-nav";

export function MobileMenu({ authenticated = false }: { authenticated?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen]);

  return (
    <div className="home-mobile-menu" ref={containerRef}>
      <button
        ref={buttonRef}
        aria-controls="home-mobile-menu-panel"
        aria-expanded={isOpen}
        aria-label="メニュー"
        className="home-mobile-menu-button"
        onClick={() => setIsOpen(open => !open)}
        type="button"
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
      <nav
        aria-label="モバイルメニュー"
        className="home-mobile-menu-panel"
        hidden={!isOpen}
        id="home-mobile-menu-panel"
      >
        {homeNavItems.map(item => (
          item.href.startsWith("#") ? (
            <a href={item.href} key={item.href} onClick={() => setIsOpen(false)}>
              {item.label}
            </a>
          ) : (
            <HomeTopLink href={item.href} key={item.href} onClick={() => setIsOpen(false)}>
              {item.label}
            </HomeTopLink>
          )
        ))}
        <Link href={authenticated ? "/account" : "/login"} onClick={() => setIsOpen(false)}>{authenticated ? "マイページ" : "ログイン"}</Link>
      </nav>
    </div>
  );
}
