import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prosesMasaCutiBerakhir } from "@/app/lib/workflow/engine";
export type Role = "mahasiswa" | "kaprodi" | "fakultas" | "pimpinan_bak" | "dosen_wali" | "admin";
export type Session = { userId: string; nama: string; role: Role; email: string };
const key = () => {
 const secret = process.env.AUTH_SECRET;
 if (!secret || secret.length < 32) throw new Error("AUTH_SECRET wajib diisi dengan minimal 32 karakter.");
 return new TextEncoder().encode(secret);
};
export async function setSession(session: Session) { const token = await new SignJWT(session).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(key()); (await cookies()).set("cuti_session", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7 }); }
export async function getSession(): Promise<Session | null> { const token = (await cookies()).get("cuti_session")?.value; if (!token) return null; try { return (await jwtVerify(token, key())).payload as unknown as Session; } catch { return null; } }
export async function requireUser(roles?: Role[]): Promise<Session> { const user = await getSession(); if (!user) redirect("/login"); if (roles && !roles.includes(user.role)) redirect("/dashboard"); prosesMasaCutiBerakhir(); return user; }
export async function clearSession() { (await cookies()).delete("cuti_session"); }
