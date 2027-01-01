"""Read-only release verification and copy of the pinned BetterVision pilot files.

Never installs, signs, connects to a phone, accesses a patient record or changes
Windows settings. Download the exact pinned GitHub artifact before running.
"""
import argparse
import hashlib
import io
import json
import pathlib
import plistlib
import re
import sys
import zipfile

VERSION = "0.50.0"
SOURCE = "5b00fcc1b746f43fa0b04eb519a1a288faa1a82c"
ORIGIN = "https://bettervision-mobile-api-pilot.up.railway.app"
ARTIFACT_URL = "https://github.com/teddyberryarch/bettervision-os/actions/runs/53138982319/artifacts/18401814584"
ARCHIVE_BYTES = 190324912
ARCHIVE_SHA = "b92b0c730647398d4acb455a85b083e11f3e8afd7b295d4cf727cf2ea4301d47"
DEPTH_BYTES = 149131
DEPTH_SHA = "ff08dd12bc1a6514d254aa6e15e7058aa643b0ee3ed79059bf6b0f3795378209"
DEPTH_MEMBER = "_temp/BETTERVISION-TrueDepth-0.8-pilot-unsigned.ipa"
DEPTH_CHECK = "_temp/BETTERVISION-TrueDepth-0.8-pilot-unsigned.sha256"
DEPTH_NAME = "BETTERVISION_TrueDepth_0.8_iPhone_UNSIGNED.ipa"
EXPECTED = {}
for role, label, identity in (
    ("customer", "Consumer", "com.bettervision.customer"),
    ("store", "PRO", "com.bettervision.pro"),
):
    for platform, suffix, sign in (
        ("android", "Android.apk", "preview-build-verified"),
        ("ios", "iPhone_UNSIGNED.ipa", "unsigned-personal-signing-required"),
    ):
        EXPECTED[f"BETTERVISION_{label}_Pilot_{VERSION}_{suffix}"] = (role, identity, platform, sign)


def require(ok, why):
    if not ok:
        raise ValueError(why)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_pinned(path, length, digest):
    require(path.is_file() and path.stat().st_size == length, "Archive size mismatch")
    data = path.read_bytes()
    require(sha(data) == digest, "Archive SHA256 mismatch")
    return data


def check_ios(z, identity, version, js=True):
    names = set(z.namelist())
    files = [n for n in names if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", n)]
    require(len(files) == 1, "IPA app identity missing")
    info = plistlib.loads(z.read(files[0]))
    root = files[0].removesuffix("Info.plist")
    require(
        info.get("CFBundleIdentifier") == identity
        and info.get("CFBundleShortVersionString") == version
        and info.get("CFBundleSupportedPlatforms") == ["iPhoneOS"]
        and root + info.get("CFBundleExecutable", "") in names
        and (not js or root + "main.jsbundle" in names)
        and (js or bool(info.get("NSCameraUsageDescription")))
        and not any(n.endswith((".mobileprovision", ".p12", ".key")) for n in names),
        "IPA identity, executable or unsigned status mismatch",
    )


def verify_mobile(data, expected_sha=ARCHIVE_SHA):
    require(sha(data) == expected_sha, "Mobile ZIP SHA256 mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        require(len(names) == 6 and set(names) == set(EXPECTED) | {"MANIFEST.json", "READ_ME_KR.txt"},
                "Mobile ZIP member mismatch")
        require(z.testzip() is None, "Mobile ZIP CRC mismatch")
        manifest = json.loads(z.read("MANIFEST.json"))
        for key, value in {
            "version": VERSION, "sourceCommit": SOURCE, "mode": "isolated-pilot", "origin": ORIGIN,
            "deviceInstallationVerified": False, "trueDepthNativeCaptureIntegrated": False,
        }.items():
            require(type(manifest.get(key)) is type(value) and manifest.get(key) == value,
                    "Manifest provenance mismatch: " + key)
        rows = manifest.get("packages")
        require(isinstance(rows, list) and len(rows) == 4 and {r["name"] for r in rows} == set(EXPECTED),
                "Manifest package list mismatch")
        payloads = {}
        for row in rows:
            name = row["name"]
            role, identity, platform, signing = EXPECTED[name]
            payload = z.read(name)
            require((row.get("role"), row.get("bundleId"), row.get("platform"), row.get("signing"))
                    == (role, identity, platform, signing) and row.get("bytes") == len(payload)
                    and row.get("sha256") == sha(payload), "Package provenance mismatch: " + name)
            with zipfile.ZipFile(io.BytesIO(payload)) as inner:
                require(inner.testzip() is None, "Package CRC mismatch")
                if platform == "android":
                    require({"AndroidManifest.xml", "classes.dex"} <= set(inner.namelist()), "APK identity missing")
                else:
                    check_ios(inner, identity, VERSION)
            payloads[name] = payload
        return payloads


def verify_depth(data, expected_sha=DEPTH_SHA):
    require(sha(data) == expected_sha, "TrueDepth ZIP SHA256 mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        require(z.testzip() is None and z.namelist().count(DEPTH_MEMBER) == 1
                and z.namelist().count(DEPTH_CHECK) == 1, "TrueDepth ZIP mismatch")
        payload = z.read(DEPTH_MEMBER)
        require(z.read(DEPTH_CHECK).decode("ascii").split() == [
            sha(payload), pathlib.PurePosixPath(DEPTH_MEMBER).name], "TrueDepth IPA SHA256 mismatch")
        with zipfile.ZipFile(io.BytesIO(payload)) as inner:
            require(inner.testzip() is None, "TrueDepth IPA CRC mismatch")
            check_ios(inner, "com.bettervision.depthpilot.offline", "0.8", js=False)
        return {DEPTH_NAME: payload}


def locate(directory, size, digest):
    if not directory.is_dir():
        return None
    matches = sorted(p for p in directory.iterdir()
                     if p.is_file() and p.suffix.lower() == ".zip" and p.stat().st_size == size)
    for path in matches:
        with path.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() == digest:
                return path
    return None


def prepare(payloads, directory):
    # Reject all conflicts before creating anything. Never overwrite a different file.
    for name, data in payloads.items():
        path = directory / name
        require(not path.exists() or (path.is_file() and sha(path.read_bytes()) == sha(data)),
                "Existing file differs; no overwrite: " + name)
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in payloads.items():
        path = directory / name
        if not path.exists():
            with path.open("xb") as f:
                f.write(data)
        require(sha(path.read_bytes()) == sha(data), "Copy verification failed: " + name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=pathlib.Path)
    parser.add_argument("--depth", type=pathlib.Path)
    parser.add_argument("--downloads", type=pathlib.Path, default=pathlib.Path.home() / "Downloads")
    parser.add_argument("--out", type=pathlib.Path, default=pathlib.Path(__file__).resolve().parent / "device-ready-050")
    parser.add_argument("--require-depth", action="store_true")
    args = parser.parse_args()
    archive = args.archive or locate(args.downloads, ARCHIVE_BYTES, ARCHIVE_SHA)
    depth = args.depth or locate(args.downloads, DEPTH_BYTES, DEPTH_SHA)
    payloads = {}
    if archive:
        payloads.update(verify_mobile(read_pinned(archive, ARCHIVE_BYTES, ARCHIVE_SHA)))
        print("Mobile 0.50.0: verified 4/4")
    else:
        print("Mobile 0.50.0: missing or mismatched. Download: " + ARTIFACT_URL)
    if depth:
        payloads.update(verify_depth(read_pinned(depth, DEPTH_BYTES, DEPTH_SHA)))
        print("TrueDepth 0.8: verified 1/1")
    else:
        print("TrueDepth 0.8: missing or mismatched; optional unless --require-depth is set.")
    if payloads:
        prepare(payloads, args.out)
        print("Prepared:", args.out)
        for name, data in payloads.items():
            print(name, len(data), sha(data))
    print("Device installation, sensor accuracy and clinical readiness: NOT VERIFIED.")
    if not archive or (args.require_depth and not depth):
        return 2
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError, zipfile.BadZipFile, KeyError, TypeError) as exc:
        print("Verification stopped:", exc, file=sys.stderr)
        sys.exit(1)
