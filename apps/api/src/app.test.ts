import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

const app = createApp({ authResolver: () => null });

describe("API access boundaries", () => {
  it("reports process health without requiring external services", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
  });

  it("rejects protected API requests without a verified user and organization", async () => {
    await request(app).get("/api/customers").expect(401);
  });
});
