// AMLL TTML 词库模块统一导出

export {
  parseTtmlTimeMs,
  parseAmllTtml,
  serializeAmllLinesToLrc,
  serializeAmllLinesToSecondaryLrc,
  serializeAmllLinesToYrc,
} from "./ttml-parser.js";

export {
  AMLL_MIRRORS,
  AMLL_MIRROR_OPTIONS,
  isValidNcmNumericSongId,
  buildAmllUrl,
  createAmllClient,
} from "./client.js";
