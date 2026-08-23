export { BookViewer } from "./BookViewer";
export { sampleBook, sampleChat } from "./data";
// Reused as-is (unmodified) by src/features/create/** to render a freshly-composed book with the
// same curator's-desk editing/approval UI as the sample -- these two are generic already (no
// dependency on the sample fixture), unlike SpreadView/BlockRenderer/EvidencePanel which are
// hardwired to sampleBook/sampleChat via ./data and can't be reused for a different book without
// edits outside src/features/create/**'s ownership. See that feature's report for details.
export { ApprovalControl } from "./ApprovalControl";
export { EditableText } from "./EditableText";
