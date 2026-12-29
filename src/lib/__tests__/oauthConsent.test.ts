import { describe, expect, it } from "vitest";
import { isAllowedCallback } from "../oauthConsent";

describe("isAllowedCallback", () => {
  it("aceita o retorno do Claude, com ou sem código", () => {
    expect(isAllowedCallback("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedCallback("https://claude.ai/api/mcp/auth_callback?code=a&state=b")).toBe(true);
  });
  it.each([
    "https://claude.ai.evil.com/api/mcp/auth_callback",
    "https://claude.ai@evil.com/api/mcp/auth_callback",
    "https://user@claude.ai/api/mcp/auth_callback",
    "http://claude.ai/api/mcp/auth_callback",
    "https://claude.ai/outra",
    "http://localhost:3118/callback",
    "javascript:alert(1)",
    "",
  ])("recusa %s", (url) => expect(isAllowedCallback(url)).toBe(false));
});
