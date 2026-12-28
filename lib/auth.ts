import { type NextAuthOptions, type DefaultSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { CHECK_FAILED } from "./sign-in";
import { z } from "zod";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
  }
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const typed = loginSchema.safeParse(credentials);
        if (!typed.success) return null;
        try {
          const user = await prisma.user.findUnique({
            where: { email: typed.data.email },
            select: { id: true, email: true, name: true, password: true, isActive: true, memberships: { where: { isActive: true }, select: { id: true } } },
          });
          if (!user || !user.isActive || user.memberships.length === 0) return null;
          if (!(await bcrypt.compare(typed.data.password, user.password))) return null;
          await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
          return { id: user.id, email: user.email, name: user.name };
        } catch (error) {
          // The message ends up in the address bar, so it must not carry details of the failure.
          console.error("Login check failed:", error);
          throw new Error(CHECK_FAILED);
        }
      },
    }),
  ],
  pages: {
    signIn: "/auth/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
      }
      return session;
    },
  },
  session: {
    strategy: "jwt",
    maxAge: parseInt(process.env.SESSION_MAX_AGE || "86400"),
  },
  secret: process.env.NEXTAUTH_SECRET,
};
