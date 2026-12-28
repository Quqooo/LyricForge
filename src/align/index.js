// M-Align 对齐模块统一出口
export {
  createAlignController,
  detectGlobalLrcOffsetMs,
  extractPlainLineEntries,
  buildDynamicLyricWords,
  makeDynamicWord,
  getProfileIdsOrdered,
  readNcmCacheContiguousSize,
} from "./aligner-controller.js";

export {
  createPreAligner,
  parseSimpleLrcForPreAlign,
  matchPreAlignItemsToLyrics,
  getNextTrackCandidate,
  computeLineMaxEndMs,
  isBlankOrInterludeLine,
  normLyricText,
  META_LINE_RE,
} from "./pre-aligner.js";
