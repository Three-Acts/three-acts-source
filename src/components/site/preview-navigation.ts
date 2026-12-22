import { previewProblem, type PreviewChoice, type PreviewRequest } from "./preview-document";
import { accessLost } from "./preview-loader";

export type PreviewSelection = PreviewRequest & { anchor?: string; navigation?: boolean };
export type PreviewFrame = { selection: PreviewSelection; channel: string; document: string; path: string; items: PreviewChoice[] };
type Navigation = {
  current?: PreviewFrame;
  request?: PreviewSelection;
  queued?: PreviewSelection;
  incoming?: PreviewFrame;
  failure?: { request: PreviewSelection; problem: ReturnType<typeof previewProblem> };
};
type Action =
  | { type: "open"; request: PreviewSelection }
  | { type: "rendered"; request: PreviewSelection; frame: PreviewFrame }
  | { type: "failed"; request: PreviewSelection; error: unknown }
  | { type: "ready"; channel: string }
  | { type: "dismiss" };

/** Each renderer handles one build at a time. Coalesce rapid selections and
 * never replace the visible document with a superseded or unfinished page. */
export function previewNavigation(state: Navigation, action: Action): Navigation {
  const { current, request, incoming, queued } = state;
  switch (action.type) {
    case "open":
      if (request && !incoming) return { current, request, queued: action.request };
      return { current, request: action.request };
    case "rendered":
    case "failed":
      if (action.request !== request) return state;
      // A revoked session invalidates both the visible draft and the next choice.
      if (action.type === "failed" && accessLost(action.error)) {
        return { failure: { request, problem: previewProblem({ code: "forbidden" }) } };
      }
      if (queued) return { current, request: queued };
      return action.type === "rendered"
        ? { current, request, incoming: action.frame }
        : { current, failure: { request, problem: previewProblem(action.error) } };
    case "ready":
      return incoming?.channel === action.channel ? { current: incoming } : state;
    case "dismiss":
      return { ...state, failure: undefined };
  }
}
