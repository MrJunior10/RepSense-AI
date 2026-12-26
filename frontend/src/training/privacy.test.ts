// @vitest-environment node
import { expect, test } from "vitest";
import config from "../../vite.config";

test.each(["server", "preview"] as const)(
  "%s confines capture and SDK connections to local use",
  (key) => {
    const local = config[key];
    expect(local?.host).toBe("127.0.0.1");
    const headers = local?.headers;
    expect(headers?.["Permissions-Policy"]).toBe(
      "camera=(self), microphone=(self), geolocation=()",
    );
    const directives = String(headers?.["Content-Security-Policy"])
      .split(";")
      .map((value) => value.trim());
    expect(directives).toContain("worker-src 'self'");
    expect(directives).toContain("connect-src 'self' ws://127.0.0.1:*");
  },
);
