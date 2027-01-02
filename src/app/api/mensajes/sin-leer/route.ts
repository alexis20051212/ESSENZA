import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unread_messages");
  return NextResponse.json({ unread: error ? 0 : (data ?? 0) }, { status: error ? 401 : 200, headers: { "Cache-Control": "no-store" } });
}
