import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { db, sqlite } from "@/app/db/client";
import { courseCatalog, siakadRecords, students, users } from "@/app/db/schema";
const rows = [
 { nama:"Alya Pratama", email:"mahasiswa@demo.id", role:"mahasiswa" as const, nim:"2301001", semester:4, bebas:true },
 { nama:"Bima Saputra", email:"tanggungan@demo.id", role:"mahasiswa" as const, nim:"2301002", semester:4, bebas:false },
 { nama:"Citra Lestari", email:"semester@demo.id", role:"mahasiswa" as const, nim:"2301003", semester:1, bebas:true },
 { nama:"Dr. Ratna Wijaya", email:"kaprodi@demo.id", role:"kaprodi" as const },
 { nama:"Dewi Fakultas", email:"fakultas@demo.id", role:"fakultas" as const },
 { nama:"Arif Pimpinan", email:"pimpinan@demo.id", role:"pimpinan_bak" as const },
 { nama:"Pak Hadi Wali", email:"dosenwali@demo.id", role:"dosen_wali" as const },
 { nama:"Administrator", email:"admin@demo.id", role:"admin" as const },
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
 if(!user){const id=randomUUID();db.insert(users).values({id,nama:row.nama,email:row.email,role:row.role,passwordHash:passHash}).run();user=db.select().from(users).all().find((u)=>u.id===id);}
 if(row.role==="mahasiswa" && user && row.nim){const student=db.select().from(students).all().find(s=>s.userId===user.id);if(!student){const id=randomUUID();db.insert(students).values({id,userId:user.id,nim:row.nim,programStudi:"Informatika",fakultas:"Teknik",semesterSaatIni:row.semester!,ukt:6000000,ipk:3.25,bebasTanggungan:row.bebas!}).run();db.insert(siakadRecords).values({id:randomUUID(),studentId:id,statusAkademik:"aktif"}).run();}}
}
for (const [kode, nama, sks] of courses) {
 const existing = db.select().from(courseCatalog).all().find((course) => course.kode === kode);
 if (!existing) db.insert(courseCatalog).values({ id: randomUUID(), kode, nama, sks, programStudi: "Informatika", semester: 4 }).run();
}
console.log("Seed demo idempoten selesai.");
sqlite.close();
}
seed().catch((error) => { console.error(error); process.exitCode = 1; });
