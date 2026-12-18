import { describe, expect, it } from "vitest";
import { parseEnv } from "@/env";
import { echoPayloadSchema } from "@/shared/schemas";

describe("M0 scaffold", () => {
  it("validates required environment variables", () => {
    const parsed = parseEnv({
      DATABASE_URL: "postgresql://user:pass@localhost:5432/syncora",
      NODE_ENV: "test",
    });

    expect(parsed.DATABASE_URL).toBe(
      "postgresql://user:pass@localhost:5432/syncora"
    );
    expect(parsed.NODE_ENV).toBe("test");
    expect(parsed.PORT).toBe(3000);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() => parseEnv({ NODE_ENV: "test" })).toThrow();
  });

  it("validates echo payloads", () => {
    expect(echoPayloadSchema.safeParse({ message: "hello" }).success).toBe(
      true
    );
    expect(echoPayloadSchema.safeParse({ message: "" }).success).toBe(false);
  });
});
