// M3 本地人声分离（NVS）+ Silero VAD + 本地 ASR 扩展接口占位桩
// 本期（M1 + M2）不实现具体推理逻辑，仅保留标准契约供未来无缝接入

export const M3_STATUS = {
  implemented: false,
  reason: "M3 本地 NVS 人声分离与本地 ASR 暂未实现（二期预留）",
};

export function isLocalAsrAvailable() {
  return false;
}

export async function separateVocalsStub(/* { songId, audioPath, modelVariant } */) {
  return {
    ok: false,
    implemented: false,
    reason: M3_STATUS.reason,
  };
}

export async function transcribeLocalLyricsStub(/* { songId, audioPath, useVocalSep } */) {
  return {
    ok: false,
    implemented: false,
    reason: M3_STATUS.reason,
  };
}
