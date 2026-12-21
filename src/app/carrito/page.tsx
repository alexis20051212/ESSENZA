import { requireUser } from "@/lib/auth";
import CartView from "./CartView";

export default async function CarritoPage() {
  const { profile } = await requireUser();
  return <CartView defaultAddress={profile.address ?? ""} />;
}
