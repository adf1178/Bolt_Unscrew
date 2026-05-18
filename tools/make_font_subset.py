"""
字体子集化脚本：扫描项目里所有用到的字符，从系统字体生成一个小体积子集字体
使用：
  1. 安装依赖：pip install fonttools brotli
  2. 运行：python tools/make_font_subset.py
输出：d:/小游戏开发/Bolt_Unscrew/fonts/default_cn.ttf
"""
import os
import sys
import re
from pathlib import Path

try:
    from fontTools.subset import Subsetter, Options
    from fontTools.ttLib import TTFont, TTCollection
except ImportError:
    print("请先运行: pip install fonttools brotli")
    sys.exit(1)

# ── 配置 ──
PROJECT_ROOT = Path(r"d:\小游戏开发\Bolt_Unscrew")
SOURCE_FONT = r"C:\Windows\Fonts\msyh.ttc"     # 微软雅黑 TrueType Collection
SOURCE_FACE_INDEX = 0                            # 取 Regular 字重
OUTPUT_FONT = PROJECT_ROOT / "fonts" / "default_cn.ttf"
SCAN_DIRS = ["scripts", "scenes"]
SCAN_EXTS = {".gd", ".tscn", ".tres"}

# 始终保留的基础字符（数字、英文、常用标点）
BASE_CHARS = set(
    "0123456789"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "abcdefghijklmnopqrstuvwxyz"
    " .,:;!?()[]{}<>@#$%^&*+-=/\\'\"`~_|"
    "\u3000\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f\uff08\uff09\u2014\u2026\u201c\u201d\u2018\u2019"
    "—…·"
    "第一二三四五六七八九十"  # 数字中文
)


def collect_chars():
    """扫描项目文件收集所有非ASCII字符和显示相关字符"""
    chars = set(BASE_CHARS)
    # 只收集 text="..." 和双引号字符串中的字符 — 避免收到注释里太多字
    # 简单起见：读入文件，收集所有 非ASCII 字符 + 基础 ASCII
    for sub in SCAN_DIRS:
        root = PROJECT_ROOT / sub
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if path.suffix.lower() in SCAN_EXTS and path.is_file():
                try:
                    content = path.read_text(encoding="utf-8")
                except Exception as e:
                    print(f"跳过 {path}: {e}")
                    continue
                for ch in content:
                    # 非 ASCII 字符全收
                    if ord(ch) > 127:
                        chars.add(ch)
    return chars


def build_subset(chars):
    """从源字体构建子集"""
    print(f"来源字体: {SOURCE_FONT}")
    print(f"要保留的字符数: {len(chars)}")

    # 加载字体（TTC 需要指定 face index）
    if SOURCE_FONT.lower().endswith(".ttc"):
        coll = TTCollection(SOURCE_FONT)
        font = coll.fonts[SOURCE_FACE_INDEX]
    else:
        font = TTFont(SOURCE_FONT)

    # 子集化配置
    options = Options()
    options.layout_features = ["*"]             # 保留所有布局特性
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.name_languages = ["*"]
    options.hinting = False                     # 去掉 hinting 缩小体积
    options.desubroutinize = True
    options.drop_tables = ["GPOS", "GSUB", "GDEF", "BASE", "JSTF", "DSIG", "MATH"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.recalc_timestamp = False

    subsetter = Subsetter(options=options)
    subsetter.populate(text="".join(chars))
    subsetter.subset(font)

    # 保存
    OUTPUT_FONT.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = None                          # 输出为标准 TTF
    font.save(str(OUTPUT_FONT))
    font.close()

    size_kb = OUTPUT_FONT.stat().st_size / 1024
    print(f"输出: {OUTPUT_FONT}")
    print(f"体积: {size_kb:.1f} KB")


def main():
    chars = collect_chars()
    # 打印收集到的字符（前200个）方便检查
    sorted_chars = sorted(chars)
    print(f"收集到 {len(chars)} 个独立字符")
    print("样例:", "".join(sorted_chars[:80]))
    build_subset(chars)


if __name__ == "__main__":
    main()
