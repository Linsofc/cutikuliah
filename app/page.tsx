import { redirect } from "next/navigation";
import { getSession } from "@/app/lib/auth/session";
export const runtime="nodejs";
export default async function Home(){redirect(await getSession()?"/dashboard":"/login");}
