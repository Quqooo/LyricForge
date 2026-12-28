#pragma once

#include <cctype>
#include <cerrno>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

namespace lyricforge {

inline std::string JsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    return out;
}

enum class JsonType {
    Null,
    Bool,
    Number,
    String,
    Array,
    Object
};

struct JsonValue {
    JsonType type = JsonType::Null;
    bool boolVal = false;
    double numVal = 0.0;
    int64_t intVal = 0;
    bool isInt = false;
    std::string strVal;
    std::vector<JsonValue> arrVal;
    std::vector<std::pair<std::string, JsonValue>> objVal;

    bool IsNull() const { return type == JsonType::Null; }
    bool IsBool() const { return type == JsonType::Bool; }
    bool IsNumber() const { return type == JsonType::Number; }
    bool IsString() const { return type == JsonType::String; }
    bool IsArray() const { return type == JsonType::Array; }
    bool IsObject() const { return type == JsonType::Object; }

    std::string AsString(const std::string& def = "") const {
        return type == JsonType::String ? strVal : def;
    }

    int AsInt(int def = 0) const {
        if (type == JsonType::Number) {
            return isInt ? static_cast<int>(intVal) : static_cast<int>(numVal);
        }
        if (type == JsonType::Bool) return boolVal ? 1 : 0;
        return def;
    }

    int64_t AsInt64(int64_t def = 0) const {
        if (type == JsonType::Number) {
            return isInt ? intVal : static_cast<int64_t>(numVal);
        }
        if (type == JsonType::Bool) return boolVal ? 1 : 0;
        return def;
    }

    double AsDouble(double def = 0.0) const {
        if (type == JsonType::Number) return numVal;
        if (type == JsonType::Bool) return boolVal ? 1.0 : 0.0;
        return def;
    }

    bool AsBool(bool def = false) const {
        if (type == JsonType::Bool) return boolVal;
        if (type == JsonType::Number) return numVal != 0.0;
        return def;
    }

    const JsonValue* Find(const std::string& key) const {
        if (type != JsonType::Object) return nullptr;
        for (const auto& kv : objVal) {
            if (kv.first == key) return &kv.second;
        }
        return nullptr;
    }

    std::string GetString(const std::string& key, const std::string& def = "") const {
        const JsonValue* v = Find(key);
        return v ? v->AsString(def) : def;
    }

    int GetInt(const std::string& key, int def = 0) const {
        const JsonValue* v = Find(key);
        return v ? v->AsInt(def) : def;
    }

    bool GetBool(const std::string& key, bool def = false) const {
        const JsonValue* v = Find(key);
        return v ? v->AsBool(def) : def;
    }
};

class JsonParser {
public:
    static bool Parse(const std::string& input, JsonValue& out, std::string* errOut = nullptr) {
        JsonParser p(input);
        p.SkipWs();
        if (!p.ParseValue(out, 0)) {
            if (errOut) *errOut = p.err_;
            return false;
        }
        p.SkipWs();
        if (p.pos_ != p.s_.size()) {
            if (errOut) *errOut = "JSON 尾部存在多余字符";
            return false;
        }
        return true;
    }

private:
    const std::string& s_;
    size_t pos_ = 0;
    std::string err_;
    static constexpr int kMaxDepth = 128;

    explicit JsonParser(const std::string& s) : s_(s) {}

    void SkipWs() {
        while (pos_ < s_.size()) {
            char c = s_[pos_];
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
                ++pos_;
            } else {
                break;
            }
        }
    }

    bool Fail(const std::string& msg) {
        err_ = msg;
        return false;
    }

    static bool ParseHex4(const std::string& s, size_t pos, uint32_t& code) {
        if (pos + 4 > s.size()) return false;
        uint32_t v = 0;
        for (size_t i = 0; i < 4; ++i) {
            char c = s[pos + i];
            v <<= 4;
            if (c >= '0' && c <= '9') v |= static_cast<uint32_t>(c - '0');
            else if (c >= 'a' && c <= 'f') v |= static_cast<uint32_t>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') v |= static_cast<uint32_t>(c - 'A' + 10);
            else return false;
        }
        code = v;
        return true;
    }

    static void AppendUtf8(uint32_t cp, std::string& out) {
        if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
            cp = 0xFFFD;
        }
        if (cp < 0x80) {
            out.push_back(static_cast<char>(cp));
        } else if (cp < 0x800) {
            out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp < 0x10000) {
            out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else {
            out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    }

    bool ParseValue(JsonValue& out, int depth) {
        if (depth > kMaxDepth) return Fail("JSON 嵌套层数超限");
        SkipWs();
        if (pos_ >= s_.size()) return Fail("意外的 JSON 结束");
        char c = s_[pos_];
        if (c == '"') {
            out = JsonValue{};
            out.type = JsonType::String;
            return ParseString(out.strVal);
        }
        if (c == '{') return ParseObject(out, depth + 1);
        if (c == '[') return ParseArray(out, depth + 1);
        if (c == 't') return ParseLiteral("true", true, out);
        if (c == 'f') return ParseLiteral("false", false, out);
        if (c == 'n') return ParseNull(out);
        if (c == '-' || (c >= '0' && c <= '9')) return ParseNumber(out);
        return Fail("非法 JSON 值起始字符");
    }

    bool ParseNull(JsonValue& out) {
        if (pos_ + 4 <= s_.size() && s_.compare(pos_, 4, "null") == 0) {
            pos_ += 4;
            out = JsonValue{};
            out.type = JsonType::Null;
            return true;
        }
        return Fail("非法 null 字面量");
    }

    bool ParseLiteral(const char* lit, bool val, JsonValue& out) {
        size_t len = std::strlen(lit);
        if (pos_ + len <= s_.size() && s_.compare(pos_, len, lit) == 0) {
            pos_ += len;
            out = JsonValue{};
            out.type = JsonType::Bool;
            out.boolVal = val;
            return true;
        }
        return Fail("非法布尔字面量");
    }

    bool ParseString(std::string& out) {
        if (pos_ >= s_.size() || s_[pos_] != '"') return Fail("期望字符串起始引号");
        ++pos_;
        out.clear();
        while (pos_ < s_.size()) {
            unsigned char uc = static_cast<unsigned char>(s_[pos_++]);
            if (uc == '"') return true;
            if (uc < 0x20) return Fail("字符串包含未转义控制字符");
            if (uc != '\\') {
                out.push_back(static_cast<char>(uc));
                continue;
            }
            if (pos_ >= s_.size()) return Fail("字符串转义未闭合");
            char e = s_[pos_++];
            switch (e) {
                case '"': out.push_back('"'); break;
                case '\\': out.push_back('\\'); break;
                case '/': out.push_back('/'); break;
                case 'b': out.push_back('\b'); break;
                case 'f': out.push_back('\f'); break;
                case 'n': out.push_back('\n'); break;
                case 'r': out.push_back('\r'); break;
                case 't': out.push_back('\t'); break;
                case 'u': {
                    uint32_t cp1 = 0;
                    if (!ParseHex4(s_, pos_, cp1)) return Fail("非法 \\uXXXX 转义");
                    pos_ += 4;
                    if (cp1 >= 0xD800 && cp1 <= 0xDBFF) {
                        // 高代理项：检查是否紧跟低代理项 \uXXXX
                        if (pos_ + 6 <= s_.size() && s_[pos_] == '\\' && s_[pos_ + 1] == 'u') {
                            uint32_t cp2 = 0;
                            if (ParseHex4(s_, pos_ + 2, cp2) && cp2 >= 0xDC00 && cp2 <= 0xDFFF) {
                                pos_ += 6;
                                uint32_t fullCp = 0x10000 + (((cp1 - 0xD800) << 10) | (cp2 - 0xDC00));
                                AppendUtf8(fullCp, out);
                                break;
                            }
                        }
                        AppendUtf8(0xFFFD, out);
                    } else if (cp1 >= 0xDC00 && cp1 <= 0xDFFF) {
                        AppendUtf8(0xFFFD, out);
                    } else {
                        AppendUtf8(cp1, out);
                    }
                    break;
                }
                default:
                    return Fail("未知字符串转义符");
            }
        }
        return Fail("字符串未闭合");
    }

    bool ParseNumber(JsonValue& out) {
        size_t start = pos_;
        if (s_[pos_] == '-') ++pos_;
        if (pos_ >= s_.size()) return Fail("非法数字");
        if (s_[pos_] == '0') {
            ++pos_;
        } else if (s_[pos_] >= '1' && s_[pos_] <= '9') {
            while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_;
        } else {
            return Fail("非法数字格式");
        }

        bool hasFracOrExp = false;
        if (pos_ < s_.size() && s_[pos_] == '.') {
            hasFracOrExp = true;
            ++pos_;
            if (pos_ >= s_.size() || s_[pos_] < '0' || s_[pos_] > '9') return Fail("小数点后缺少数字");
            while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_;
        }
        if (pos_ < s_.size() && (s_[pos_] == 'e' || s_[pos_] == 'E')) {
            hasFracOrExp = true;
            ++pos_;
            if (pos_ < s_.size() && (s_[pos_] == '+' || s_[pos_] == '-')) ++pos_;
            if (pos_ >= s_.size() || s_[pos_] < '0' || s_[pos_] > '9') return Fail("指数部分缺少数字");
            while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_;
        }

        std::string numStr = s_.substr(start, pos_ - start);
        out = JsonValue{};
        out.type = JsonType::Number;
        char* endD = nullptr;
        out.numVal = std::strtod(numStr.c_str(), &endD);
        if (!hasFracOrExp) {
            errno = 0;
            char* endI = nullptr;
            long long iv = std::strtoll(numStr.c_str(), &endI, 10);
            if (errno == 0 && endI == numStr.c_str() + numStr.size()) {
                out.isInt = true;
                out.intVal = static_cast<int64_t>(iv);
            }
        }
        return true;
    }

    bool ParseArray(JsonValue& out, int depth) {
        if (s_[pos_] != '[') return Fail("期望 '['");
        ++pos_;
        out = JsonValue{};
        out.type = JsonType::Array;
        SkipWs();
        if (pos_ < s_.size() && s_[pos_] == ']') {
            ++pos_;
            return true;
        }
        while (true) {
            JsonValue elem;
            if (!ParseValue(elem, depth)) return false;
            out.arrVal.push_back(std::move(elem));
            SkipWs();
            if (pos_ >= s_.size()) return Fail("数组未闭合");
            if (s_[pos_] == ']') {
                ++pos_;
                return true;
            }
            if (s_[pos_] != ',') return Fail("数组元素间期望 ',' 或 ']'");
            ++pos_;
        }
    }

    bool ParseObject(JsonValue& out, int depth) {
        if (s_[pos_] != '{') return Fail("期望 '{'");
        ++pos_;
        out = JsonValue{};
        out.type = JsonType::Object;
        SkipWs();
        if (pos_ < s_.size() && s_[pos_] == '}') {
            ++pos_;
            return true;
        }
        while (true) {
            SkipWs();
            if (pos_ >= s_.size() || s_[pos_] != '"') return Fail("对象键必须是字符串");
            std::string key;
            if (!ParseString(key)) return false;
            SkipWs();
            if (pos_ >= s_.size() || s_[pos_] != ':') return Fail("对象键后期望 ':'");
            ++pos_;
            JsonValue val;
            if (!ParseValue(val, depth)) return false;
            // 后出现的同名键覆盖先前值或保留最新值（符合标准 JSON 对象语义）
            bool replaced = false;
            for (auto& kv : out.objVal) {
                if (kv.first == key) {
                    kv.second = std::move(val);
                    replaced = true;
                    break;
                }
            }
            if (!replaced) {
                out.objVal.emplace_back(std::move(key), std::move(val));
            }
            SkipWs();
            if (pos_ >= s_.size()) return Fail("对象未闭合");
            if (s_[pos_] == '}') {
                ++pos_;
                return true;
            }
            if (s_[pos_] != ',') return Fail("对象成员间期望 ',' 或 '}'");
            ++pos_;
        }
    }
};

}  // namespace lyricforge
