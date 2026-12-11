import { ApiRequestError } from "@three-acts/sdk";

export type FieldRefusal = { field: string; code: string; message: string };

/** A refusal about one field (taken address, invalid website) that belongs under that field, not in a toast. */
export function fieldRefusal(error: unknown): FieldRefusal | undefined {
  if (!(error instanceof ApiRequestError) || (error.status !== 409 && error.status !== 422)) return undefined;
  const field = (error.details as { field?: unknown } | undefined)?.field;
  return typeof field === "string" ? { field, code: error.code, message: error.message } : undefined;
}
