"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getDashboardUser } from "../../lib/api/dashboard";
import { isStaff } from "./access";

/** Staff navigation is derived from the current server session, never local-storage role claims. */
export function DashboardLink() {
  const pathname = usePathname();
  const [access, setAccess] = useState<{
    path: string | null;
    allowed: boolean;
  }>();
  useEffect(() => {
    let controller = new AbortController();
    function check() {
      const active = controller;
      void getDashboardUser(active.signal)
        .then((user) => {
          if (!active.signal.aborted)
            setAccess({ path: pathname, allowed: isStaff(user) });
        })
        .catch(() => {
          if (!active.signal.aborted)
            setAccess({ path: pathname, allowed: false });
        });
    }
    function refocus() {
      controller.abort();
      controller = new AbortController();
      setAccess(undefined);
      check();
    }
    check();
    window.addEventListener("focus", refocus);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refocus);
    };
  }, [pathname]);
  return access?.path === pathname && access.allowed ? (
    <Link
      href="/dashboard"
      className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
    >
      Staff dashboard
    </Link>
  ) : null;
}
