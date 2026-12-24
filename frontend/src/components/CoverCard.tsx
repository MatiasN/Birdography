import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { fileUrl } from "@/api";

/** Cards per row, for the pages and views made of them. */
export const CARD_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

/** A species or a place as a card: its newest photo above what `children` says, all of it a link to its page. */
export default function CoverCard({ to, photoId, children }: { to: string; photoId: number; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring"
    >
      <img src={fileUrl(photoId)} alt="" loading="lazy" className="aspect-[4/3] w-full bg-muted object-cover" />
      <span className="block space-y-1 px-3 py-2 text-sm">{children}</span>
    </Link>
  );
}
