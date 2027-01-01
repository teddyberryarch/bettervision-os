import importlib.util
import io
import json
import pathlib
import plistlib
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("field_ready", pathlib.Path(__file__).resolve().parents[1] / "mobile/scripts/field-ready.py")
F = importlib.util.module_from_spec(spec)
spec.loader.exec_module(F)


def archive(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return buf.getvalue()


def ipa(identity, version=F.VERSION, js=True, provision=False):
    root = "Payload/Test.app/"
    info = {
        "CFBundleIdentifier": identity,
        "CFBundleShortVersionString": version,
        "CFBundleSupportedPlatforms": ["iPhoneOS"],
        "CFBundleExecutable": "App",
        "NSCameraUsageDescription": "test",
    }
    files = {root + "Info.plist": plistlib.dumps(info), root + "App": b"synthetic executable"}
    if js:
        files[root + "main.jsbundle"] = b"synthetic"
    if provision:
        files[root + "embedded.mobileprovision"] = b"must reject"
    return archive(files)


def fixture(**override):
    files = {}
    rows = []
    for name, (role, identity, platform, signing) in F.EXPECTED.items():
        payload = (archive({"AndroidManifest.xml": b"synthetic", "classes.dex": b"synthetic"})
                   if platform == "android" else ipa(identity))
        files[name] = payload
        rows.append({"name": name, "role": role, "bundleId": identity, "platform": platform,
                     "signing": signing, "bytes": len(payload), "sha256": F.sha(payload)})
    manifest = {"version": F.VERSION, "sourceCommit": F.SOURCE, "mode": "isolated-pilot",
                "origin": F.ORIGIN, "deviceInstallationVerified": False,
                "trueDepthNativeCaptureIntegrated": False, "packages": rows, **override}
    files["MANIFEST.json"] = json.dumps(manifest)
    files["READ_ME_KR.txt"] = "synthetic test only"
    return files


class FieldReadyTests(unittest.TestCase):
    def test_four_packages_and_copy(self):
        data = archive(fixture())
        payloads = F.verify_mobile(data, F.sha(data))
        self.assertEqual(set(payloads), set(F.EXPECTED))
        with tempfile.TemporaryDirectory() as tmp:
            target = pathlib.Path(tmp) / "ready"
            F.prepare(payloads, target)
            F.prepare(payloads, target)
            self.assertEqual({p.name for p in target.iterdir()}, set(F.EXPECTED))
            first = target / next(iter(payloads))
            first.write_bytes(b"not the same")
            with self.assertRaises(ValueError):
                F.prepare(payloads, target)
            self.assertEqual(first.read_bytes(), b"not the same")

    def test_reject_old_version_wrong_origin_false_readiness(self):
        for change in (
            {"version": "0.39.0"}, {"origin": "https://production.example"},
            {"deviceInstallationVerified": True}, {"trueDepthNativeCaptureIntegrated": True},
            {"sourceCommit": "0" * 40},
        ):
            data = archive(fixture(**change))
            with self.subTest(change=change), self.assertRaises(ValueError):
                F.verify_mobile(data, F.sha(data))

    def test_missing_and_tampered_package(self):
        files = fixture()
        del files[next(iter(F.EXPECTED))]
        data = archive(files)
        with self.assertRaises(ValueError):
            F.verify_mobile(data, F.sha(data))
        data = archive(fixture())
        with self.assertRaises(ValueError):
            F.verify_mobile(data)
        files = fixture()
        files[next(iter(F.EXPECTED))] = b"altered"
        data = archive(files)
        with self.assertRaises(ValueError):
            F.verify_mobile(data, F.sha(data))

    def test_ios_signing_and_wrong_identity(self):
        for replacement in (ipa("other.app"), ipa("com.bettervision.customer", provision=True)):
            files = fixture()
            name = next(n for n in F.EXPECTED if n.endswith(".ipa") and "Consumer" in n)
            files[name] = replacement
            manifest = json.loads(files["MANIFEST.json"])
            row = next(r for r in manifest["packages"] if r["name"] == name)
            row.update(bytes=len(replacement), sha256=F.sha(replacement))
            files["MANIFEST.json"] = json.dumps(manifest)
            data = archive(files)
            with self.assertRaises(ValueError):
                F.verify_mobile(data, F.sha(data))

    def test_depth_and_renamed_download(self):
        payload = ipa("com.bettervision.depthpilot.offline", "0.8", js=False)
        data = archive({F.DEPTH_MEMBER: payload, F.DEPTH_CHECK: F.sha(payload) + "  " + pathlib.PurePosixPath(F.DEPTH_MEMBER).name})
        self.assertEqual(F.verify_depth(data, F.sha(data)), {F.DEPTH_NAME: payload})
        with tempfile.TemporaryDirectory() as tmp:
            directory = pathlib.Path(tmp)
            (directory / "renamed (1).zip").write_bytes(data)
            (directory / "changed.zip").write_bytes(b"x" * len(data))
            self.assertEqual(F.locate(directory, len(data), F.sha(data)).name, "renamed (1).zip")
            self.assertIsNone(F.locate(directory, len(data), "0" * 64))


if __name__ == "__main__":
    unittest.main()
