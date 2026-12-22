"use client";

import { useEffect, useState } from "react";

const links = [
  ["Overview", "#overview"],
  ["Messages", "#messages"],
  ["Approvals", "#approvals"],
  ["Orders", "#orders"],
  ["Inventory", "#inventory"],
  ["Customers", "#customers"],
] as const;

export function WorkspaceNav() {
  const [activeHash, setActiveHash] = useState("#overview");

  useEffect(() => {
    const syncActiveLink = () => {
      setActiveHash(window.location.hash || "#overview");
    };

    syncActiveLink();
    window.addEventListener("hashchange", syncActiveLink);
    return () => window.removeEventListener("hashchange", syncActiveLink);
  }, []);

  return (
    <nav className="mt-3 space-y-1" aria-label="Main navigation">
      {links.map(([label, href]) => {
        const isActive = activeHash === href;

        return (
          <a
            key={href}
            href={href}
            aria-current={isActive ? "location" : undefined}
            className={
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition " +
              (isActive
                ? "bg-[#eaf2ef] text-[#174b40]"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-950")
            }
          >
            <span
              className={
                "h-1.5 w-1.5 rounded-full " +
                (isActive ? "bg-[#24745e]" : "bg-slate-300")
              }
            />
            {label}
          </a>
        );
      })}
    </nav>
  );
}
