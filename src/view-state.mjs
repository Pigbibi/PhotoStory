export const OUTAGE_MESSAGE = "暂时无法连接网站服务。";

/** The selected draft if the current view contains it, otherwise the first one in the view. */
export const currentDraft = (filtered, selected) => filtered.find((d) => d.id === selected) ?? filtered[0];

/** The full-page outage replaces the workspace only when there is nothing else to show. */
export const showOutage = ({ loadFailed, demo, drafts, view }) =>
  loadFailed && !demo && !drafts.length && view !== "settings";

/** ZIP export reads approved originals, so the control exists only for approved drafts. */
export const showExport = (draft) => draft.status === "approved";
