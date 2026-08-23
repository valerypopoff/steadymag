import { randomUUID } from "node:crypto";

import argon2 from "argon2";
import { and, eq, sql } from "drizzle-orm";

import type { Database } from "../db/client.js";
import { users, workspaceMembers, workspaces } from "../db/schema.js";

export interface SessionIdentity {
  userId: string;
  workspaceId: string;
  email: string;
}

export class AuthenticationError extends Error {
  public constructor(message = "Authentication failed") {
    super(message);
    this.name = "AuthenticationError";
  }
}

export class BootstrapUnavailableError extends Error {
  public constructor() {
    super("The initial owner has already been created");
    this.name = "BootstrapUnavailableError";
  }
}

export class AuthService {
  public constructor(private readonly database: Database["db"]) {}

  public async canBootstrap(): Promise<boolean> {
    const [firstUser] = await this.database.select({ id: users.id }).from(users).limit(1);
    return !firstUser;
  }

  public async bootstrap(input: {
    email: string;
    password: string;
    workspaceName: string;
  }): Promise<SessionIdentity> {
    assertCredentials(input);
    return this.database.transaction(async (transaction) => {
      // Serializes only the one-time bootstrap decision; ordinary auth remains lock-free.
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(76254317)`);
      const [firstUser] = await transaction.select({ id: users.id }).from(users).limit(1);
      if (firstUser) {
        throw new BootstrapUnavailableError();
      }

      const userId = randomUUID();
      const workspaceId = randomUUID();
      const email = normalizeEmail(input.email);
      const passwordHash = await hashPassword(input.password);

      await transaction.insert(users).values({ id: userId, email, passwordHash });
      await transaction.insert(workspaces).values({ id: workspaceId, name: input.workspaceName.trim(), ownerUserId: userId });
      await transaction.insert(workspaceMembers).values({ workspaceId, userId, role: "owner" });
      return { userId, workspaceId, email };
    });
  }

  public async login(input: { email: string; password: string }): Promise<SessionIdentity> {
    const email = normalizeEmail(input.email);
    const [user] = await this.database.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !(await argon2.verify(user.passwordHash, input.password))) {
      throw new AuthenticationError("Email or password is incorrect");
    }

    const identity = await this.getIdentity(user.id);
    if (!identity) {
      throw new AuthenticationError("This account does not have a workspace");
    }
    return identity;
  }

  public async getIdentity(userId: string): Promise<SessionIdentity | null> {
    const [row] = await this.database.select({
      userId: users.id,
      email: users.email,
      workspaceId: workspaceMembers.workspaceId
    }).from(users).innerJoin(
      workspaceMembers,
      eq(workspaceMembers.userId, users.id)
    ).where(and(eq(users.id, userId), eq(workspaceMembers.role, "owner"))).limit(1);

    return row ?? null;
  }
}

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

const assertCredentials = (input: { email: string; password: string; workspaceName?: string }): void => {
  if (!/^\S+@\S+\.\S+$/.test(normalizeEmail(input.email))) {
    throw new AuthenticationError("A valid email address is required");
  }
  if (input.password.length < 12) {
    throw new AuthenticationError("Use a password of at least 12 characters");
  }
  if (input.workspaceName !== undefined && input.workspaceName.trim().length < 2) {
    throw new AuthenticationError("Workspace name must contain at least two characters");
  }
};

const hashPassword = (password: string): Promise<string> => argon2.hash(password, {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1
});
