#!/usr/bin/env bash
# Android TV APK: dist/index.html in a WebView shell. Needs the Android SDK (build-tools, platform 34) and a JDK; no Gradle.
# Usage: tv/build.sh [--debug]   (--debug = debuggable, WebView DevTools on, file name ends in -debug)
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
tv="$root/tv"
# Values already in the environment win over tv/.env
if [ -f "$tv/.env" ]; then
    while IFS='=' read -r k v; do
        [[ $k =~ ^[A-Z_][A-Z0-9_]*$ ]] || continue
        [ -n "${!k:-}" ] || export "$k=$v"
    done < "$tv/.env"
fi

sdk=${ANDROID_HOME:-${LOCALAPPDATA:-$HOME}/Android/Sdk}
bt=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
jar="$sdk/platforms/android-34/android.jar"
[ -f "$jar" ] || { echo "android-34 플랫폼 없음: $jar" >&2; exit 1; }
exe() { if [ -f "$bt/$1.exe" ]; then echo "$bt/$1.exe"; elif [ -f "$bt/$1.bat" ]; then echo "$bt/$1.bat"; else echo "$bt/$1"; fi; }

debug=""
[ "${1:-}" = "--debug" ] && debug=1

version=$(cd "$root" && node -p "require('./package.json').version")
# Minutes since 2026-01-01 UTC at the HEAD commit: rises with every commit, survives squashes
code=$((($(git -C "$root" log -1 --format=%ct) - 1767225600) / 60))
name="who-pays-$version+$code-android-universal${debug:+-debug}.apk"

(cd "$root" && npm run build --silent)

work="$root/build/tv"
rm -rf "$work" && mkdir -p "$work/assets" "$work/classes"
cp "$root/dist/index.html" "$work/assets/"
"$(exe aapt2)" compile --dir "$tv/res" -o "$work/res.zip"
"$(exe aapt2)" link -o "$work/unsigned.apk" -I "$jar" --manifest "$tv/AndroidManifest.xml" -A "$work/assets" "$work/res.zip" \
    --min-sdk-version 24 --target-sdk-version 34 --version-code "$code" --version-name "$version" ${debug:+--debug-mode}
javac --release 11 -cp "$jar" -d "$work/classes" "$tv"/src/app/whopays/tv/*.java 2> >(grep -v '^warning\|^Note' >&2 || true)
"$(exe d8)" --lib "$jar" --min-api 24 $([ -n "$debug" ] && echo --debug || echo --release) --output "$work" $(find "$work/classes" -name '*.class')
(cd "$work" && jar uf unsigned.apk classes.dex)
"$(exe zipalign)" -f -p 4 "$work/unsigned.apk" "$work/aligned.apk"

ks=${WHO_PAYS_KEYSTORE:-$HOME/.android/debug.keystore}
"$(exe apksigner)" sign --ks "$ks" --ks-pass "pass:${WHO_PAYS_KEYSTORE_PASS:-android}" \
    ${WHO_PAYS_KEY_ALIAS:+--ks-key-alias "$WHO_PAYS_KEY_ALIAS"} --out "$root/dist/$name" "$work/aligned.apk"
echo "$root/dist/$name"
