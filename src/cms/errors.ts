import { ApiRequestError } from "@three-acts/sdk";
import { isCmsError } from "./types";

const RECORD_CHANGED = "This record was changed elsewhere. Reload it to see the latest version before saving again.";

/**
 * Every 409 from the API arrives as `conflict`: a record someone else saved,
 * but also a domain in use, a changed branch or a form received twice. Only
 * the first is about reloading the record. Anything else written as a sentence
 * is the API's own explanation; short internal notes keep the general copy.
 */
function conflictMessage(message: string): string {
  const aboutRecord = /\brecord\b.*\bchanged\b|^reload the (?:current )?(?:item|record)\b/i.test(message);
  return !aboutRecord && /[.!?]$/.test(message.trim()) ? message : RECORD_CHANGED;
}

const SIGN_IN_AGAIN = "Your session ended. Sign in again, then try once more.";
const NO_PERMISSION = "You don't have permission to do that.";
const UNREACHABLE = "Couldn’t reach the server. Check your connection and try again.";
const TOO_SLOW = "The server took too long to answer. Try again.";
const SERVER_FAULT = "Something went wrong on the server. Try again shortly.";
const UNAVAILABLE = "This isn’t available right now. Try again shortly.";
const CRASH_CODES = new Set(["internal_server_error", "request_failed"]);

/** The shared client's account of a failure: whether the server answered at all, and with what status. */
function requestOf(error: unknown): ApiRequestError | undefined {
  if (error instanceof ApiRequestError) return error;
  return isCmsError(error) && error.cause instanceof ApiRequestError ? error.cause : undefined;
}

/** Only for failures with no answer from the server. A status means it did answer. */
function unanswered(request: ApiRequestError | undefined): string | undefined {
  if (request?.kind === "network") return UNREACHABLE;
  if (request?.kind === "timeout") return TOO_SLOW;
  if (request?.kind === "token") return SIGN_IN_AGAIN;
  if (request?.kind === "aborted") return "That was cancelled. Try again.";
  return undefined;
}

/**
 * Turns any thrown value into user-facing copy. Every `catch` in the
 * workspace hook should go through this instead of
 * `error instanceof Error ? error.message : ...` so a `CmsError`'s code — not
 * just its message — decides what the editor sees.
 */
export function describeCmsError(error: unknown): string {
  const request = requestOf(error);
  const silent = unanswered(request);
  if (silent) return silent;

  if (isCmsError(error) || request) {
    const { code, message } = (request && !isCmsError(error) ? request : error) as { code: string; message: string };
    const status = request ? request.status : (error as { status?: number }).status;
    if (status === 401 || code === "unauthorized") return SIGN_IN_AGAIN;
    // Something answered, but not with words from the API: a proxy or a crash page.
    if (request?.kind === "unreadable") {
      if (status === 403) return NO_PERMISSION;
      return status === 413 ? "That file or change is too large to send." : SERVER_FAULT;
    }
    switch (code) {
      case "conflict":
        return conflictMessage(message);
      case "not_found":
        return "That record no longer exists. It may have been deleted elsewhere.";
      case "readonly":
        return message || "This collection is read-only.";
      case "validation":
        return message || "Some fields need attention before this can be saved.";
      case "forbidden":
        return NO_PERMISSION;
      case "unavailable":
        // The API's reasons here are for its operator. Ones written in Source are for the person.
        return request ? UNAVAILABLE : message || UNAVAILABLE;
      default:
        // The API's catch-all for a crash, which the CMS error codes don't name.
        if (request && CRASH_CODES.has(request.code ?? "")) return SERVER_FAULT;
        return message || "Something went wrong.";
    }
  }

  return error instanceof Error ? error.message : "Something went wrong.";
}

/**
 * Hosting, branches and private files: the API refuses in words written for the
 * person (which token, which connection), which the record wording would replace.
 * A 503 is one of those refusals too; a crash is a 500.
 */
export function describeServiceError(error: unknown): string {
  const request = requestOf(error);
  const status = request?.status;
  return request?.kind === "api" && status !== undefined && status !== 401 && (status < 500 || status === 503)
    ? request.message
    : describeCmsError(error);
}

/** For an upload: a dropped connection only when the server never answered. */
export function describeUploadError(error: unknown): string {
  const request = requestOf(error);
  if (request?.kind === "network") return "The connection dropped before it finished.";
  if (request?.status !== undefined && request.status >= 500) {
    return "Uploads aren’t available right now. Try again later, or ask your developer to check file storage.";
  }
  return describeCmsError(error);
}

/** False when the same request would be refused again, so "Try again" would lead nowhere. */
export function canRetry(error: unknown): boolean {
  const request = requestOf(error);
  const status = request ? request.status : isCmsError(error) ? error.status : undefined;
  return status === undefined || ![400, 403, 404, 410, 413, 415, 422].includes(status);
}

/**
 * Sign-in and password links, where there's no session yet: a 401 means the
 * details were wrong, so the API's own refusal is kept.
 */
export function describeAccountError(error: unknown, subject = "Sign-in"): string {
  const request = requestOf(error);
  if (!request) return error instanceof Error ? error.message : "Something went wrong.";
  const silent = unanswered(request);
  if (silent) return silent;
  // Who to ask when reset links can't be sent, and what a new install needs before its first sign-in, are kept.
  // Other setup messages aren't for a screen anyone can open.
  const meant = request.code === "recovery_unavailable" || (request.code === "agency_unconfigured" && /before the first sign-in\.$/.test(request.message));
  return request.kind === "api" && request.status !== undefined && (request.status < 500 || meant)
    ? request.message
    : `${subject} isn’t working right now. Try again shortly.`;
}
