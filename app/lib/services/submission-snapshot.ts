import { z } from "zod";

const profileSchema = z.object({
 nim: z.string().optional(),
 nama: z.string().optional(),
 programStudi: z.string().optional(),
 fakultas: z.string().optional(),
 semester: z.number().optional(),
 nomorHp: z.string().nullable().optional(),
 ukt: z.number().optional(),
 ipk: z.number().optional(),
}).passthrough();

const submittedFormSchema = z.object({
 attemptNo: z.number().int().positive(),
 semesterCuti: z.number().int(),
 lamaCuti: z.number().int(),
 alasan: z.string(),
 kategoriAlasan: z.enum(["kesehatan", "ekonomi", "keluarga", "lainnya"]),
 submittedAt: z.string(),
 profil: profileSchema,
});

const biodataSchema = profileSchema.extend({
 submittedForm: submittedFormSchema.optional(),
 submissions: z.array(submittedFormSchema).optional(),
}).passthrough();

export type SubmittedFormSnapshot = z.infer<typeof submittedFormSchema>;
export type BiodataSnapshot = z.infer<typeof biodataSchema>;

export function parseBiodataSnapshot(value: string | null | undefined): BiodataSnapshot | null {
 if (!value) return null;
 try {
  const result = biodataSchema.safeParse(JSON.parse(value) as unknown);
  return result.success ? result.data : null;
 } catch {
  return null;
 }
}

export function appendSubmissionSnapshot(
 previousJson: string | null | undefined,
 profile: Omit<BiodataSnapshot, "submittedForm" | "submissions">,
 form: Omit<SubmittedFormSnapshot, "submittedAt" | "profil">,
) {
 const previous = parseBiodataSnapshot(previousJson);
 const submission: SubmittedFormSnapshot = { ...form, submittedAt: new Date().toISOString(), profil: profile };
 const submissions = (previous?.submissions ?? []).filter((item) => item.attemptNo !== form.attemptNo);
 submissions.push(submission);
 return JSON.stringify({
  ...previous,
  ...profile,
  submittedForm: submission,
  submissions,
 });
}
