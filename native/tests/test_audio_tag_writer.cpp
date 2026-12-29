#include "../audio_tag_writer.h"

#include <cassert>
#include <cstring>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

using namespace lyricforge;
using namespace lyricforge::detail;

static std::vector<uint8_t> ReadFileBytes(const std::wstring& path) {
    std::vector<uint8_t> buf;
    std::string ec, em;
    assert(ReadWholeFileW(path, buf, &ec, &em));
    return buf;
}

static void WriteBytes(const std::wstring& path, const std::vector<uint8_t>& buf) {
    HANDLE h = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    assert(h != INVALID_HANDLE_VALUE);
    assert(WriteAllBytesToHandle(h, buf));
    CloseHandle(h);
}

static bool ContainsBytes(const std::vector<uint8_t>& hay, const std::string& needle) {
    if (needle.empty() || hay.size() < needle.size()) return false;
    for (size_t i = 0; i + needle.size() <= hay.size(); ++i) {
        if (std::memcmp(hay.data() + i, needle.data(), needle.size()) == 0) return true;
    }
    return false;
}

int main() {
    wchar_t tmpDirBuf[MAX_PATH] = {0};
    GetTempPathW(MAX_PATH, tmpDirBuf);
    std::wstring baseDir = std::wstring(tmpDirBuf) + L"lf_tag_test_" + std::to_wstring(GetCurrentProcessId());
    CreateDirectoryW(baseDir.c_str(), nullptr);

    const std::string lrc = "[00:01.23]Breaking my wings\n[00:01.23]\xE6\x8A\x98\xE6\x96\xAD\xE5\x8F\x8C\xE7\xBF\xBC";

    // 1. MP3 with existing ID3v2.3 TIT2 + raw MPEG tail
    {
        std::wstring p = baseDir + L"\\sample.mp3";
        std::vector<uint8_t> mp3;
        // Build ID3v2.3 with TIT2="Song"
        std::vector<uint8_t> tit2 = {'T', 'I', 'T', '2', 0, 0, 0, 5, 0, 0, 0x00, 'S', 'o', 'n', 'g'};
        mp3.insert(mp3.end(), {'I', 'D', '3', 3, 0, 0});
        AppendSynchsafe(mp3, static_cast<uint32_t>(tit2.size()));
        mp3.insert(mp3.end(), tit2.begin(), tit2.end());
        std::vector<uint8_t> audioTail = {0xFF, 0xFB, 0x90, 0x64, 0x11, 0x22, 0x33, 0x44};
        mp3.insert(mp3.end(), audioTail.begin(), audioTail.end());
        WriteBytes(p, mp3);

        auto r = WriteLyricsTagToAudioFile(p, lrc);
        assert(r.ok && r.format == "mp3");
        auto out = ReadFileBytes(p);
        assert(ContainsBytes(out, "TIT2"));
        assert(ContainsBytes(out, "USLT"));
        size_t tagLen = MeasureLeadingId3v2Size(out);
        assert(tagLen > 0 && out.size() == tagLen + audioTail.size());
        assert(std::memcmp(out.data() + tagLen, audioTail.data(), audioTail.size()) == 0);

        // Second write should replace USLT without duplicating it
        auto r2 = WriteLyricsTagToAudioFile(p, "[00:05.00]Updated");
        assert(r2.ok);
        auto out2 = ReadFileBytes(p);
        int usltCount = 0;
        for (size_t i = 0; i + 4 <= out2.size(); ++i) {
            if (std::memcmp(out2.data() + i, "USLT", 4) == 0) ++usltCount;
        }
        assert(usltCount == 1);
        DeleteFileW(p.c_str());
    }

    // 2. FLAC with STREAMINFO + existing VORBIS_COMMENT + raw frames
    {
        std::wstring p = baseDir + L"\\sample.flac";
        std::vector<uint8_t> flac = {'f', 'L', 'a', 'C'};
        // STREAMINFO (type 0, len 34)
        flac.push_back(0x00);
        flac.push_back(0x00);
        flac.push_back(0x00);
        flac.push_back(34);
        flac.insert(flac.end(), 34, 0x55);
        // VORBIS_COMMENT (type 4, isLast=1) with ARTIST=Mili + old LYRICS=old
        std::vector<uint8_t> vc;
        AppendLE32(vc, 4);
        vc.insert(vc.end(), {'t', 'e', 's', 't'});
        AppendLE32(vc, 2);
        std::string c1 = "ARTIST=Mili";
        std::string c2 = "LYRICS=old";
        AppendLE32(vc, static_cast<uint32_t>(c1.size()));
        vc.insert(vc.end(), c1.begin(), c1.end());
        AppendLE32(vc, static_cast<uint32_t>(c2.size()));
        vc.insert(vc.end(), c2.begin(), c2.end());

        uint8_t hdr[4];
        hdr[0] = 0x84;
        WriteBE24(hdr + 1, static_cast<uint32_t>(vc.size()));
        flac.insert(flac.end(), hdr, hdr + 4);
        flac.insert(flac.end(), vc.begin(), vc.end());

        std::vector<uint8_t> audioFrames = {0xFF, 0xF8, 0xAA, 0xBB, 0xCC, 0xDD};
        flac.insert(flac.end(), audioFrames.begin(), audioFrames.end());
        WriteBytes(p, flac);

        auto r = WriteLyricsTagToAudioFile(p, lrc);
        assert(r.ok && r.format == "flac");
        auto out = ReadFileBytes(p);
        assert(ContainsBytes(out, "ARTIST=Mili"));
        assert(ContainsBytes(out, "LYRICS=" + lrc));
        assert(!ContainsBytes(out, "LYRICS=old"));
        assert(std::memcmp(out.data() + out.size() - audioFrames.size(), audioFrames.data(), audioFrames.size()) == 0);
        DeleteFileW(p.c_str());
    }

    // 3. M4A with moov BEFORE mdat and stco chunk offset pointing into mdat
    {
        std::wstring p = baseDir + L"\\sample.m4a";
        std::vector<uint8_t> ftyp = WrapMp4Box("ftyp", {'M', '4', 'A', ' ', 0, 0, 0, 0, 'M', '4', 'A', ' '});

        // Build placeholder stco -> stbl -> minf -> mdia -> trak -> moov
        std::vector<uint8_t> stcoBody = {0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0};  // 1 offset placeholder
        auto makeMoovWithOffset = [&](uint32_t off) {
            WriteBE32(stcoBody.data() + 8, off);
            auto stco = WrapMp4Box("stco", stcoBody);
            auto stbl = WrapMp4Box("stbl", stco);
            auto minf = WrapMp4Box("minf", stbl);
            auto mdia = WrapMp4Box("mdia", minf);
            auto trak = WrapMp4Box("trak", mdia);
            return WrapMp4Box("moov", trak);
        };
        auto moovProbe = makeMoovWithOffset(0);
        uint32_t mdatPayloadOffset = static_cast<uint32_t>(ftyp.size() + moovProbe.size() + 8);
        auto moov = makeMoovWithOffset(mdatPayloadOffset);
        std::vector<uint8_t> mdatAudio = {0xDE, 0xAD, 0xBE, 0xEF, 0xCA, 0xFE};
        auto mdat = WrapMp4Box("mdat", mdatAudio);

        std::vector<uint8_t> m4a;
        m4a.insert(m4a.end(), ftyp.begin(), ftyp.end());
        m4a.insert(m4a.end(), moov.begin(), moov.end());
        m4a.insert(m4a.end(), mdat.begin(), mdat.end());
        WriteBytes(p, m4a);

        auto r = WriteLyricsTagToAudioFile(p, lrc);
        assert(r.ok && r.format == "m4a");
        auto out = ReadFileBytes(p);
        assert(ContainsBytes(out, lrc));
        // Find stco in rewritten M4A and verify offset STILL points to 0xDE 0xAD 0xBE 0xEF!
        size_t stcoPos = 0;
        for (size_t i = 0; i + 16 <= out.size(); ++i) {
            if (std::memcmp(out.data() + i, "stco", 4) == 0) {
                stcoPos = i;
                break;
            }
        }
        assert(stcoPos > 0);
        uint32_t updatedOff = ReadBE32(out.data() + stcoPos + 12);
        assert(updatedOff + mdatAudio.size() <= out.size());
        assert(std::memcmp(out.data() + updatedOff, mdatAudio.data(), mdatAudio.size()) == 0);
        DeleteFileW(p.c_str());
    }

    // 4. OGG Opus with OpusHead + OpusTags + Audio Page (CRC + sequence check)
    {
        std::wstring p = baseDir + L"\\sample.opus";
        std::vector<uint8_t> ogg;
        uint32_t serial = 0x12345678u;

        OggPage p0;
        p0.headerType = 0x02;
        p0.granulePos = 0;
        p0.serial = serial;
        p0.sequence = 0;
        p0.payload = {'O', 'p', 'u', 's', 'H', 'e', 'a', 'd', 1, 2, 0, 0, 0x80, 0xBB, 0, 0, 0, 0, 0};
        p0.segTable = {static_cast<uint8_t>(p0.payload.size())};
        SerializeOggPage(p0, ogg);

        std::vector<uint8_t> p1Payload = {'O', 'p', 'u', 's', 'T', 'a', 'g', 's'};
        AppendLE32(p1Payload, 4);
        p1Payload.insert(p1Payload.end(), {'o', 'p', 'u', 's'});
        AppendLE32(p1Payload, 1);
        std::string t1 = "TITLE=Track";
        AppendLE32(p1Payload, static_cast<uint32_t>(t1.size()));
        p1Payload.insert(p1Payload.end(), t1.begin(), t1.end());
        uint32_t seq = 1;
        EmitOggPacketAsPages(p1Payload, serial, 0, seq, ogg);

        OggPage p2;
        p2.headerType = 0x04;
        p2.granulePos = 9600;
        p2.serial = serial;
        p2.sequence = seq++;
        p2.payload = {0x78, 0x56, 0x34, 0x12};
        p2.segTable = {4};
        SerializeOggPage(p2, ogg);
        WriteBytes(p, ogg);

        auto r = WriteLyricsTagToAudioFile(p, lrc);
        assert(r.ok && r.format == "ogg");
        auto out = ReadFileBytes(p);
        assert(ContainsBytes(out, "TITLE=Track"));
        assert(ContainsBytes(out, "LYRICS=" + lrc));

        // Re-parse every page and check sequence numbers and CRC32
        size_t pos = 0;
        uint32_t expectedSeq = 0;
        OggPage lastPage;
        while (pos < out.size()) {
            size_t pageStart = pos;
            OggPage pg;
            assert(ReadOggPage(out, pos, pg));
            assert(pg.sequence == expectedSeq++);
            std::vector<uint8_t> check(out.begin() + static_cast<std::ptrdiff_t>(pageStart),
                                       out.begin() + static_cast<std::ptrdiff_t>(pos));
            uint32_t storedCrc = ReadLE32(check.data() + 22);
            WriteLE32(check.data() + 22, 0);
            assert(ComputeOggCrc(check.data(), check.size()) == storedCrc);
            lastPage = pg;
        }
        assert(lastPage.payload == p2.payload);
        assert(lastPage.granulePos == 9600);
        DeleteFileW(p.c_str());
    }

    // 5. WAV RIFF id3 chunk
    {
        std::wstring p = baseDir + L"\\sample.wav";
        std::vector<uint8_t> wav = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
        // fmt chunk (16 bytes)
        wav.insert(wav.end(), {'f', 'm', 't', ' '});
        AppendLE32(wav, 16);
        wav.insert(wav.end(), 16, 0x01);
        // data chunk (6 bytes)
        wav.insert(wav.end(), {'d', 'a', 't', 'a'});
        AppendLE32(wav, 6);
        wav.insert(wav.end(), {1, 2, 3, 4, 5, 6});
        WriteLE32(wav.data() + 4, static_cast<uint32_t>(wav.size() - 8));
        WriteBytes(p, wav);

        auto r = WriteLyricsTagToAudioFile(p, lrc);
        assert(r.ok && r.format == "wav");
        auto out = ReadFileBytes(p);
        assert(ContainsBytes(out, "id3 "));
        assert(ContainsBytes(out, "USLT"));
        assert(ReadLE32(out.data() + 4) == static_cast<uint32_t>(out.size() - 8));
        DeleteFileW(p.c_str());
    }

    // 6. Reject .ncm and .uc files
    {
        auto r1 = WriteLyricsTagToAudioFile(baseDir + L"\\a.ncm", lrc);
        assert(!r1.ok && r1.errorCode == "ENCRYPTED_NCM");
        auto r2 = WriteLyricsTagToAudioFile(baseDir + L"\\123-320.uc!", lrc);
        assert(!r2.ok && r2.errorCode == "NOT_LOCAL_AUDIO");
    }

    RemoveDirectoryW(baseDir.c_str());
    std::cout << "ALL_AUDIO_TAG_WRITER_TESTS_PASSED" << std::endl;
    return 0;
}
