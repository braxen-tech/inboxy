import { describe, expect, it } from "vitest";
import { AUTH_ERROR_FALLBACK, authErrorMessage } from "@/lib/auth-errors";

describe("authErrorMessage", () => {
  it("maps Supabase error codes to Portuguese", () => {
    expect(authErrorMessage({ code: "user_already_exists", message: "User already registered" })).toMatch(/Já existe uma conta/);
    expect(authErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe("E-mail ou senha incorretos.");
  });
  it("falls back to the message text when there is no code", () => {
    expect(authErrorMessage({ message: "Email not confirmed" })).toMatch(/Confirme seu e-mail/);
  });
  it("never shows an unknown English message", () => {
    expect(authErrorMessage({ code: "something_new", message: "Database error saving new user" })).toBe(AUTH_ERROR_FALLBACK);
  });
});
