import { prisma } from "@/lib/db";

/** Documents store who did something as an email address; this turns those into names. */
export async function namesOf(emails: (string | null | undefined)[]) {
  const known = [...new Set(emails.filter((e): e is string => !!e))];
  const users = known.length ? await prisma.user.findMany({ where: { email: { in: known } }, select: { email: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.email, u.name]));
  return (email: string | null) => (email ? names.get(email) || email : null);
}
