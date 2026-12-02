import { NextResponse } from "next/server";
import { prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
export const runtime="nodejs";
export async function GET(request: Request) { const secret=process.env.TICK_SECRET; if(!secret || request.headers.get("authorization")!==`Bearer ${secret}`) return NextResponse.json({error:"Unauthorized"},{status:401}); return NextResponse.json({processed:await prosesMasaCutiBerakhir()}); }
