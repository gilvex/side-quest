/** An error whose message is safe to show the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const badInput = (message: string) => new HttpError(400, message);

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

export function normalizeHandle(input: unknown): string {
  return typeof input === "string" ? input.trim().replace(/^@/, "").toLowerCase() : "";
}

export function handle(input: unknown): string {
  const h = normalizeHandle(input);
  if (!HANDLE_RE.test(h)) {
    throw badInput("Handles are 3–20 characters: letters, numbers and underscores.");
  }
  return h;
}

export function text(value: unknown, field: string, max: number, required = true): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (required && !s) throw badInput(`${field} is required.`);
  if (s.length > max) throw badInput(`${field} is too long (max ${max}).`);
  return s;
}

export function password(value: unknown): string {
  if (typeof value !== "string" || value.length < 8) throw badInput("Passwords need at least 8 characters.");
  if (value.length > 200) throw badInput("That password is too long.");
  return value;
}

export function avatar(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    throw badInput("Profile picture must be an image.");
  }
  if (value.length > 120_000) throw badInput("Profile picture is too large.");
  return value;
}

export function coord(value: unknown, field: string, limit: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || Math.abs(n) > limit) throw badInput(`${field} is invalid.`);
  return Math.round(n * 1e6) / 1e6;
}
