import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { courseCatalog, siakadRecords, students, users } from "@/app/db/schema";
const rows = [

 // Buat akun staf lebih dulu agar relasi mahasiswa ke Dosen Wali tersedia saat seed mahasiswa.
 { nama:"Pak Hadi Wali", email:"dosenwali@demo.id", role:"dosen_wali" as const },
 { nama:"Bu Maya Wali", email:"dosenwali.si@demo.id", role:"dosen_wali" as const },
 { nama:"Dr. Ratna Wijaya", email:"kaprodi@demo.id", role:"kaprodi" as const, prodi:"Informatika" },
 { nama:"Dr. Sari Wulandari", email:"kaprodi.si@demo.id", role:"kaprodi" as const, prodi:"Sistem Informasi" },
 { nama:"Dewi Fakultas", email:"fakultas@demo.id", role:"fakultas" as const, fakultas:"Teknik" },
 { nama:"Rina Fakultas Bisnis", email:"fakultas.bisnis@demo.id", role:"fakultas" as const, fakultas:"Bisnis" },
 { nama:"Arif Pimpinan", email:"pimpinan@demo.id", role:"pimpinan_bak" as const },
 { nama:"Administrator", email:"admin@demo.id", role:"admin" as const },
 { nama:"Alya Pratama", email:"mahasiswa@demo.id", role:"mahasiswa" as const, nim:"2301001", semester:4, bebas:true },
 { nama:"Bima Saputra", email:"tanggungan@demo.id", role:"mahasiswa" as const, nim:"2301002", semester:4, bebas:false },
 { nama:"Citra Lestari", email:"semester@demo.id", role:"mahasiswa" as const, nim:"2301003", semester:1, bebas:true },
 { nama:"Dimas Nugraha", email:"dimas@demo.id", role:"mahasiswa" as const, nim:"2302001", semester:4, bebas:true, prodi:"Sistem Informasi", fakultas:"Bisnis" },
];
const courses = [
 ["IF101", "Algoritma dan Pemrograman", 4], ["IF102", "Struktur Data", 4],
 ["IF201", "Basis Data", 3], ["IF202", "Jaringan Komputer", 3],
 ["IF203", "Rekayasa Perangkat Lunak", 3], ["IF204", "Matematika Diskrit", 3],
 ["IF205", "Interaksi Manusia dan Komputer", 2], ["IF206", "Sistem Operasi", 3],
 ["IF207", "Pemrograman Web", 3], ["IF208", "Kecerdasan Buatan", 3],
] as const;
async function seed() {
const passHash = await bcrypt.hash("CutiDemo123!", 10);
for (const row of rows) {
 let user = db.select().from(users).all().find((u)=>u.email===row.email);
 const programStudi = "prodi" in row ? row.prodi : null;
 const fakultas = "fakultas" in row ? row.fakultas : null;
 if(!user){const id=randomUUID();db.insert(users).values({id,nama:row.nama,email:row.email,role:row.role,passwordHash:passHash,programStudi,fakultas}).run();user=db.select().from(users).all().find((u)=>u.id===id);}
 else if(programStudi || fakultas) db.update(users).set({programStudi,fakultas}).where(eq(users.id,user.id)).run();
 if(row.role==="mahasiswa" && user && row.nim){const student=db.select().from(students).all().find(s=>s.userId===user.id);const waliEmail=("prodi" in row && row.prodi === "Sistem Informasi") ? "dosenwali.si@demo.id" : "dosenwali@demo.id";const wali=db.select().from(users).all().find((u)=>u.email===waliEmail);if(!student){const id=randomUUID();db.insert(students).values({id,userId:user.id,nim:row.nim,programStudi:"prodi" in row && row.prodi ? row.prodi : "Informatika",fakultas:"fakultas" in row && row.fakultas ? row.fakultas : "Teknik",dosenWaliId:wali?.id,semesterSaatIni:row.semester!,ukt:6000000,ipk:3.25,bebasTanggungan:row.bebas!}).run();db.insert(siakadRecords).values({id:randomUUID(),studentId:id,statusAkademik:"aktif"}).run();}else if(wali)db.update(students).set({dosenWaliId:wali.id}).where(eq(students.id,student.id)).run();}
}
for (const [kode, nama, sks] of courses) {
 const existing = db.select().from(courseCatalog).all().find((course) => course.kode === kode);
 if (!existing) db.insert(courseCatalog).values({ id: randomUUID(), kode, nama, sks, programStudi: "Informatika", semester: 4 }).run();
}
console.log("Seed demo idempoten selesai.");
sqlite.close();
}
seed().catch((error) => { console.error(error); process.exitCode = 1; });
