import Link from "next/link";
import { money, type Listing } from "@/lib/types";
import { Avatar, PerfumeImage, Stars, VerifiedBadge } from "./ui";
import BuyButton from "./BuyButton";

export default function ProductCard({ p, loggedIn, userId }: { p: Listing; loggedIn: boolean; userId?: string }) {
  const detail = loggedIn ? `/perfume/${p.id}` : `/login?next=/perfume/${p.id}`;
  return (
    <article className="group flex flex-col">
      <Link href={detail} className="relative block overflow-hidden">
        <PerfumeImage src={p.images[0]} alt={p.name} className="aspect-[3/4] w-full transition duration-500 group-hover:scale-[1.03]" />
        <div className="absolute left-3 top-3">
          <VerifiedBadge status={p.authenticity_status} />
        </div>
        {p.stock <= 0 && (
          <span className="absolute bottom-3 left-3 bg-white px-2 py-1 text-[10px] uppercase tracking-[0.16em]">Agotado</span>
        )}
      </Link>

      <div className="flex flex-1 flex-col pt-4">
        <p className="eyebrow">{p.brand}</p>
        <div className="mt-1 flex items-start justify-between gap-3">
          <h3 className="text-sm uppercase tracking-[0.08em]">{p.name}</h3>
          <span className="whitespace-nowrap text-sm">{money(p.price)}</span>
        </div>
        <p className="mt-1 text-xs text-muted">{p.ml} ml</p>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">{p.summary}</p>

        <div className="mt-3 flex items-center gap-2">
          <Avatar src={p.seller_avatar} name={p.store_name ?? p.seller_name} size={22} />
          <span className="truncate text-[11px] uppercase tracking-[0.12em]">{p.store_name ?? p.seller_name}</span>
          <span className="ml-auto">
            <Stars value={p.seller_rating} count={p.seller_reviews} size={10} />
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <BuyButton listing={p} loggedIn={loggedIn} isOwner={userId === p.seller_id} className="btn px-2 py-2.5" />
          <Link href={detail} className="btn-outline px-2 py-2.5">
            Ver más
          </Link>
        </div>
      </div>
    </article>
  );
}
