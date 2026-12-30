"""Collect only the four validated packages produced by this workflow."""
import hashlib
import json
import pathlib
import plistlib
import re
import shutil
import sys
import zipfile


def main():
    if len(sys.argv) != 4:
        raise SystemExit("usage: package-pilot.py downloaded-artifacts new-output source-sha")
    downloaded, out = (pathlib.Path(v).resolve() for v in sys.argv[1:3])
    source_sha = sys.argv[3]
    release = json.loads((pathlib.Path(__file__).resolve().parent.parent / "pilot-release.json").read_text("utf-8"))
    version = release["version"]
    if not re.fullmatch(r"[0-9a-f]{40}", source_sha):
        raise ValueError("invalid source SHA")
    expected = []
    for role, label, bundle_id in [("customer", "Consumer", "com.bettervision.customer"), ("store", "PRO", "com.bettervision.pro")]:
        expected.extend([
            (downloaded / f"bettervision-{role}-pilot-apk" / "app-release.apk",
             f"BETTERVISION_{label}_Pilot_{version}_Android.apk", role, bundle_id, "android"),
            (downloaded / f"bettervision-{role}-pilot-ios-device-unsigned" / f"bettervision-{role}-ios-device-unsigned.ipa",
             f"BETTERVISION_{label}_Pilot_{version}_iPhone_UNSIGNED.ipa", role, bundle_id, "ios"),
        ])
    # All four artifacts must be valid before creating the release directory.
    for source, _, _, bundle_id, platform in expected:
        if not source.is_file() or source.stat().st_size == 0:
            raise ValueError(f"missing package: {source.name}")
        with zipfile.ZipFile(source) as z:
            if z.testzip() is not None:
                raise ValueError(f"CRC check failed: {source.name}")
            names = set(z.namelist())
            if platform == "android":
                if not {"AndroidManifest.xml", "classes.dex"}.issubset(names):
                    raise ValueError(f"invalid APK: {source.name}")
            else:
                candidates = [n for n in names if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", n)]
                if len(candidates) != 1:
                    raise ValueError(f"invalid IPA: {source.name}")
                info = plistlib.loads(z.read(candidates[0]))
                root = candidates[0].removesuffix("Info.plist")
                if (info.get("CFBundleIdentifier") != bundle_id
                        or info.get("CFBundleShortVersionString") != version
                        or "iPhoneOS" not in info.get("CFBundleSupportedPlatforms", [])
                        or root + info.get("CFBundleExecutable", "") not in names
                        or root + "main.jsbundle" not in names
                        or root + "embedded.mobileprovision" in names):
                    raise ValueError(f"IPA identity or packaging mismatch: {source.name}")
    out.mkdir(parents=True, exist_ok=False)
    records = []
    for source, name, role, bundle_id, platform in expected:
        dest = out / name
        shutil.copyfile(source, dest)
        with dest.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        records.append({"name": name, "role": role, "bundleId": bundle_id,
                        "platform": platform, "bytes": dest.stat().st_size, "sha256": digest,
                        "signing": "unsigned-personal-signing-required" if platform == "ios" else "preview-build-verified"})
    (out / "MANIFEST.json").write_text(json.dumps({
        "version": version, "sourceCommit": source_sha, "mode": "isolated-pilot",
        "origin": release["origin"], "packages": records,
        "deviceInstallationVerified": False, "trueDepthNativeCaptureIntegrated": False,
    }, indent=2) + "\n", encoding="utf-8")
    (out / "READ_ME_KR.txt").write_text(
        "BETTERVISION 파일럿 설치 후보 " + version + "\n\n"
        "4개 패키지는 동일 소스 커밋의 격리 파일럿 전용입니다. 운영 OS/DB에 연결되지 않습니다.\n"
        "Android APK는 미리보기 서명 상태입니다. 기존 앱 서명이 다르면 신규 설치가 필요할 수 있습니다.\n"
        "iPhone IPA는 서명되지 않았습니다. 개인 테스트 서명 및 실제 기기 설치가 별도로 필요합니다.\n"
        "실제 단말 설치·실행은 이 패키지 생성으로 검증되지 않습니다. 합성 계정으로만 테스트하십시오.\n"
        "기존 BVDepth 및 오프라인 TrueDepth 0.8의 BV1/BF1 코드 또는 BV-FIT JSON 참고 검토만 지원합니다.\n"
        "TrueDepth 카메라가 이 4개 패키지에 직접 통합된 것이 아닙니다. 별도 0.8 오프라인 companion을 사용하십시오. 0.7의 온라인 연결은 운영 주소로 향하므로 사용 금지.\n"
        "MANIFEST.json에서 버전, 커밋, 파일 체크섬을 확인하십시오.\n",
        encoding="utf-8")
    print(f"Pilot release: {version}, packages={len(records)}, source={source_sha}")


if __name__ == "__main__":
    main()
