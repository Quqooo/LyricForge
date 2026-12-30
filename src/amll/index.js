// AMLL TTML 词库模块统一导出

export {
  AMLL_TRANSLATION_LANG_OPTIONS,
  parseTtmlTimeMs,
  parseAmllTtml,
  matchAmllTranslationsToLyrics,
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
