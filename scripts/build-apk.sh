#!/usr/bin/env bash
# Quilldove APK builder — aapt2 + javac + d8 + zipalign + apksigner.
# No Gradle wrapper and no network access are required; point the environment
# at JDK 17, Android SDK 35, and (for a signed build) the release keystore.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

VERSION="${VERSION:-$(tr -d '[:space:]' < "$ROOT/VERSION")}"
IFS='.' read -r major minor patch <<< "$VERSION"
for part in "$major" "$minor" "$patch"; do
  case "$part" in ''|*[!0-9]*) echo "VERSION 必须是 x.y.z 形式：$VERSION" >&2; exit 1;; esac
done
VERSION_CODE="${VERSION_CODE:-$((10#$major * 10000 + 10#$minor * 100 + 10#$patch))}"

ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$ANDROID_HOME" ]; then
  echo "请设置 ANDROID_HOME（Android SDK 目录）。" >&2
  exit 1
fi
SDK="${ANDROID_HOME//\\//}"
BUILD_TOOLS_DIR="${BUILD_TOOLS_DIR:-$SDK/build-tools/35.0.0}"
ANDROID_JAR="${ANDROID_JAR:-$SDK/platforms/android-35/android.jar}"
BUILD_DIR="${BUILD_DIR:-$ROOT/.build-apk}"
PYTHON="${PYTHON:-python3}"

if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then
  JAVA="$JAVA_HOME/bin/java"
elif [ -x "$JAVA_HOME/bin/java.exe" ]; then
  JAVA="$JAVA_HOME/bin/java.exe"
else
  JAVA="${JAVA:-$(command -v java || true)}"
fi
if [ -z "$JAVA" ] || [ ! -x "$JAVA" ]; then
  echo "找不到 Java。请安装 JDK 17 并设置 JAVA_HOME。" >&2
  exit 1
fi
if [ ! -f "$ANDROID_JAR" ]; then
  echo "找不到 $ANDROID_JAR。请通过 sdkmanager 安装 platforms;android-35。" >&2
  exit 1
fi
BT_POSIX="$(cd "$BUILD_TOOLS_DIR" 2>/dev/null && pwd || true)"
if [ -z "$BT_POSIX" ]; then
  echo "找不到 build-tools/35.0.0，请通过 sdkmanager 安装 build-tools;35.0.0。" >&2
  exit 1
fi
BUILD_TOOLS_DIR="$BT_POSIX"

pick_bin() {
  if [ -f "$1" ]; then printf '%s' "$1"
  elif [ -f "$1.exe" ]; then printf '%s.exe' "$1"
  else echo "找不到 $1" >&2; return 1; fi
}
AAPT2="$(pick_bin "$BUILD_TOOLS_DIR/aapt2")"
ZIPALIGN="$(pick_bin "$BUILD_TOOLS_DIR/zipalign")"
D8_JAR="${D8_JAR:-$BUILD_TOOLS_DIR/lib/d8.jar}"
APKSIGNER_JAR="${APKSIGNER_JAR:-$BUILD_TOOLS_DIR/lib/apksigner.jar}"
for artifact in "$D8_JAR" "$APKSIGNER_JAR" "$ROOT/scripts/add_dex.py" "$ROOT/scripts/build-apk.sh"; do
  [ -f "$artifact" ] || { echo "缺少 $artifact" >&2; exit 1; }
done
if [ "$BUILD_DIR" = "/" ] || [ -z "$BUILD_DIR" ]; then
  echo "BUILD_DIR 不合法：$BUILD_DIR" >&2
  exit 1
fi

echo "[1/7] 准备干净的临时构建目录：$BUILD_DIR"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/res" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$BUILD_DIR/apk"
cp -R "$ROOT/app/src/main" "$BUILD_DIR/main"
SRC="$BUILD_DIR/main"
RES_ZIP="$BUILD_DIR/res/res.zip"
BASE_APK="$BUILD_DIR/apk/base.apk"

echo "[2/7] aapt2 compile + link  (versionName=$VERSION, versionCode=$VERSION_CODE)"
"$AAPT2" compile --dir "$SRC/res" -o "$RES_ZIP"
"$AAPT2" link -o "$BASE_APK" -I "$ANDROID_JAR" \
  --manifest "$SRC/AndroidManifest.xml" -R "$RES_ZIP" --java "$BUILD_DIR/gen" \
  --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION" \
  --auto-add-overlay -A "$SRC/assets"

echo "[3/7] javac (Java 8 source, android.jar bootclasspath)"
"$PYTHON" - "$BUILD_DIR" <<'PY' > "$BUILD_DIR/sources.nul"
import os, sys
root = os.path.join(sys.argv[1], "main", "java")
gen = os.path.join(sys.argv[1], "gen")
for base in (root, gen):
    for directory, _, files in os.walk(base):
        for name in sorted(files):
            if name.endswith(".java"):
                sys.stdout.write(os.path.join(directory, name) + "\0")
PY
# Read the NUL-separated source list into a Bash array.
SOURCES=()
while IFS= read -r -d '' source; do SOURCES+=("$source"); done < "$BUILD_DIR/sources.nul"
if [ "${#SOURCES[@]}" -eq 0 ]; then
  echo "没有找到 Java 源文件。" >&2
  exit 1
fi
"$JAVA" -version >/dev/null 2>&1 || { echo "Java 无法运行：$JAVA" >&2; exit 1; }
JAVAC="${JAVAC:-$(dirname "$JAVA")/javac}"
if [ -x "$JAVAC.exe" ]; then JAVAC="$JAVAC.exe"; fi
[ -x "$JAVAC" ] || { echo "找不到 javac（期望与 java 同目录，或设置 JAVAC）。" >&2; exit 1; }
"$JAVAC" -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" "${SOURCES[@]}"

echo "[4/7] d8 → classes.dex"
(
  cd "$BUILD_DIR/classes"
  find . -type f -name '*.class' -print0 \
    | xargs -0 "$JAVA" -cp "$D8_JAR" com.android.tools.r8.D8 \
        --min-api 26 --lib "$ANDROID_JAR" --output "$BUILD_DIR/dex"
)
[ -f "$BUILD_DIR/dex/classes.dex" ] || { echo "d8 没有生成 classes.dex" >&2; exit 1; }

echo "[5/7] 写入 classes.dex 并 zipalign"
"$PYTHON" "$ROOT/scripts/add_dex.py" "$BASE_APK" "$BUILD_DIR/dex/classes.dex"
ALIGNED="$BUILD_DIR/apk/aligned.apk"
"$ZIPALIGN" -f -p 4 "$BASE_APK" "$ALIGNED"
"$ZIPALIGN" -c -p 4 "$ALIGNED"

KS_ALIAS="${QUILLDOVE_KEY_ALIAS:-quilldove}"
if [ -n "${QUILLDOVE_KEYSTORE:-}" ]; then
  echo "[6/7] apksigner 签名（release keystore）"
  KS_PASS_FILE="${QUILLDOVE_KS_PASS_FILE:-}"
  [ -n "$KS_PASS_FILE" ] || { echo "已设置 QUILLDOVE_KEYSTORE，但缺少 QUILLDOVE_KS_PASS_FILE（只有密码的文本文件）。" >&2; exit 1; }
  [ -f "$QUILLDOVE_KEYSTORE" ] || { echo "找不到 keystore：$QUILLDOVE_KEYSTORE" >&2; exit 1; }
  [ -f "$KS_PASS_FILE" ] || { echo "找不到密码文件：$KS_PASS_FILE" >&2; exit 1; }
  OUT="${OUT:-$ROOT/release/Quilldove-v$VERSION.apk}"
  mkdir -p "$(dirname "$OUT")"
  # "file:" is interpreted by Java, not the shell: on Git Bash/MSYS hand it a
  # native Windows path instead of a /c/... path.
  KS_PASS_FOR_JAVA="$KS_PASS_FILE"
  if command -v cygpath >/dev/null 2>&1; then
    KS_PASS_FOR_JAVA="$(cygpath -m "$KS_PASS_FILE")"
  fi
  "$JAVA" -jar "$APKSIGNER_JAR" sign --ks "$QUILLDOVE_KEYSTORE" --ks-key-alias "$KS_ALIAS" \
    --ks-pass "file:$KS_PASS_FOR_JAVA" --out "$OUT" "$ALIGNED"
  "$JAVA" -jar "$APKSIGNER_JAR" verify --verbose --print-certs "$OUT"
else
  echo "[6/7] 未设置 QUILLDOVE_KEYSTORE — 输出未签名包（需要自行签名后才能安装/发布）"
  OUT="${OUT:-$ROOT/release/Quilldove-v$VERSION-unsigned.apk}"
  mkdir -p "$(dirname "$OUT")"
  cp "$ALIGNED" "$OUT"
fi

echo "[7/7] 产物检查"
OUT="${OUT//\\//}"
ls -lh "$OUT"
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$OUT"
fi
echo "APK OK → $OUT"
