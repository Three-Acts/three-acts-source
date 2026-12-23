import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { refusalMessage, serviceMessage } from "../src/components/dashboard/action-toasts.ts";
import { hostingProblem, hostingProblemTitle, needsRetry, RETRY_BEFORE_OPENING } from "../src/components/dashboard/site-text.ts";

test("hosting problems name the provider and cause, and both stopped states can be retried", () => {
  const hosting = { step: "production", visibility: "private" as const };
  const site = (state: "failed" | "reconcile" | "ready" | "working") => ({ slug: "shop", name: "Shop", hosting: { ...hosting, state } });
  assert.deepEqual((["failed", "reconcile", "ready", "working"] as const).map((state) => needsRetry(site(state))), [true, true, false, false]);
  const stopped = { ...hosting, state: "reconcile" as const, problem: { provider: "vercel" as const, message: "Sign in again." } };
  assert.equal(hostingProblem(stopped), "Sign in again. Retry setup from the site’s options.");
  assert.equal(hostingProblem(stopped, RETRY_BEFORE_OPENING), "Sign in again. Retry setup before you open this site.");
  const waiting = { ...stopped, problem: { provider: "github" as const, message: "GitHub may still be creating the repository. Wait a minute, then retry." } };
  assert.equal(hostingProblem(waiting), waiting.problem.message, "it already says to retry");
  assert.equal(hostingProblemTitle({ slug: "shop", name: "Shop", hosting: stopped }), "Hosting for Shop stopped at Vercel");
  const named = { ...stopped, problem: { provider: "vercel" as const, message: "Vercel didn’t confirm the last request." } };
  assert.equal(hostingProblemTitle({ slug: "shop", name: "Shop", hosting: named }), "Hosting for Shop isn’t finished", "the message already names it");
  assert.match(hostingProblem({ ...hosting, state: "failed" }), /production step/);
});

test("a hosting failure keeps the API’s reason and can still be retried", () => {
  const error = new ApiRequestError("api", "hosting_unavailable", "GitHub isn’t set up for new sites.", 503, { provider: "github" });
  assert.equal(refusalMessage(error), undefined);
  assert.equal(serviceMessage(error), "GitHub isn’t set up for new sites.");
  assert.equal(serviceMessage(new ApiRequestError("network", "network_error", "Offline.")), undefined);
});
