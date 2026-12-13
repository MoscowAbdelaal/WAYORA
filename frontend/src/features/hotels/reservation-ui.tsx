"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "../../components/layout/page-header";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { formatStayDate } from "../../lib/utils/hotel-format";
import type { RoomGuests, StayDates, StayRoom } from "../../lib/api/hotel-reservations";

export const fieldStyle = "rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";
export const textLink = "font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400";
export const actionLink = "inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2";

export function ReservationPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title={title} actions={<Link className={textLink} href="/hotels/search">Find hotels</Link>} />
      {children}
    </div>
  );
}

export function ReservationAlert({ children }: { children: ReactNode }) {
  return <FeedbackMessage tone="error" title="Action needed">{children}</FeedbackMessage>;
}

export function StaySummary({
  stay, rooms, total, estimate = false,
}: {
  stay: StayDates & { nights: number };
  rooms: Array<StayRoom & RoomGuests>;
  total?: { value: number; currency: string };
  estimate?: boolean;
}) {
  return (
    <Card title={estimate ? "Review your stay" : "Stay summary"}>
      <p>{formatStayDate(stay.checkIn)} to {formatStayDate(stay.checkOut)} · {stay.nights} {stay.nights === 1 ? "night" : "nights"}</p>
      <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
        {rooms.map((room) => (
          <li key={room.roomId} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="font-medium">{room.name} · {room.type}</p>
              <p>{room.adults} {room.adults === 1 ? "adult" : "adults"}{room.children.length > 0 && ` · ${room.children.length} ${room.children.length === 1 ? "child" : "children"} (ages ${room.children.join(", ")})`}</p>
            </div>
            <div className="sm:text-right">
              <p>{formatMinorUnits(room.pricePerNight, room.currency)} per night</p>
              <p className="font-medium">{formatMinorUnits(room.totalStayPrice, room.currency)} for the stay</p>
            </div>
          </li>
        ))}
      </ul>
      {total && <p className="border-t border-zinc-200 pt-3 font-semibold dark:border-zinc-800">{estimate ? "Estimated total" : "Reservation total"} {formatMinorUnits(total.value, total.currency)}</p>}
      {estimate && <p className="mt-2 text-zinc-600 dark:text-zinc-400">You’ll see the final price when your rooms are held.</p>}
    </Card>
  );
}

export function useHoldSeconds(deadline?: string) {
  const [seconds, setSeconds] = useState<number>();
  useEffect(() => {
    if (!deadline) return;
    function update() {
      setSeconds(Math.max(0, Math.ceil((Date.parse(deadline!) - Date.now()) / 1000)));
    }
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return deadline ? seconds : undefined;
}

export function HoldCountdown({ seconds, itemLabel = "room" }: { seconds: number | undefined; itemLabel?: "room" | "seat" }) {
  if (seconds === undefined) return null;
  if (seconds === 0) return <p role="status">Your {itemLabel} hold has expired.</p>;
  return (
    <p className="font-medium" role="timer" aria-live="off">
      {itemLabel === "room" ? "Rooms" : "Seats"} held for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </p>
  );
}
