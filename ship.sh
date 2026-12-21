#!/bin/bash
# One order, no skips: bump -> build.sh -> gradle -> sign -> cmp the APK's page against the built page.
# usage: bash ship.sh 0.31.491 519
set -e
VER="$1"; VC="$2"
cd "$(dirname "$0")"
python3 - "$VER" "$VC" <<'PY'
import re,sys
v,vc=sys.argv[1],sys.argv[2]
p='android/app/build.gradle'
s=open(p).read()
s=re.sub(r"versionCode \d+","versionCode "+vc,s)
s=re.sub(r"versionName '[^']*'","versionName '"+v+"'",s)
open(p,'w').write(s)
print("bumped to",v,"vc",vc)
PY
(cd cad && sh build.sh >/tmp/build.log 2>&1) || { tail -5 /tmp/build.log; exit 1; }
tail -2 /tmp/build.log
export JAVA_HOME=/home/sandbox/dev/jdk-17.0.21.1+2 ANDROID_HOME=/home/sandbox/dev/sdk PATH=/home/sandbox/dev/gradle-8.7/bin:$PATH
gradle -p android assembleFullRelease --offline -Dorg.gradle.jvmargs=-Xmx3g -q
BLDGEN_KS=/home/sandbox/dev/keys/release.jks BLDGEN_KS_PASS=/home/sandbox/dev/keys/ks.pass \
  sh sign_release.sh android/app/build/outputs/apk/full/release/app-full-release-unsigned.apk /downloads/OSACAD-$VER.apk >/tmp/sign.log 2>&1
if cmp -s <(unzip -p /downloads/OSACAD-$VER.apk assets/cad.html) cad/cad.html; then echo "PAGE OK $VER"; else echo "PAGE MISMATCH - DO NOT SHIP"; exit 1; fi
grep -o "0\.31\.[0-9]\{3\}" cad/cad.html | sort -u | tail -2
sha256sum /downloads/OSACAD-$VER.apk
