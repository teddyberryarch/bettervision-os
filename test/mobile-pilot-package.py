import json
import pathlib
import plistlib
import subprocess
import sys
import tempfile
import zipfile

root = pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as t:
    d = pathlib.Path(t)
    for role, bundle in [('customer', 'com.bettervision.customer'), ('store', 'com.bettervision.pro')]:
        apk = d / f'bettervision-{role}-pilot-apk' / 'app-release.apk'
        apk.parent.mkdir()
        with zipfile.ZipFile(apk, 'w') as z:
            z.writestr('AndroidManifest.xml', 'synthetic fixture')
            z.writestr('classes.dex', 'synthetic fixture')
        ipa = d / f'bettervision-{role}-pilot-ios-device-unsigned' / f'bettervision-{role}-ios-device-unsigned.ipa'
        ipa.parent.mkdir()
        with zipfile.ZipFile(ipa, 'w') as z:
            z.writestr('Payload/Fixture.app/Info.plist', plistlib.dumps({'CFBundleIdentifier':bundle,'CFBundleShortVersionString':'0.37.0','CFBundleSupportedPlatforms':['iPhoneOS'],'CFBundleExecutable':'Fixture'}))
            z.writestr('Payload/Fixture.app/Fixture', 'fixture only')
            z.writestr('Payload/Fixture.app/main.jsbundle', 'fixture only')
    args=[sys.executable,str(root/'mobile/scripts/package-pilot.py'),str(d),str(d/'out'),'a'*40]
    subprocess.run(args,check=True)
    manifest=json.loads((d/'out/MANIFEST.json').read_text())
    assert len(manifest['packages'])==4 and not manifest['deviceInstallationVerified'] and not manifest['trueDepthNativeCaptureIntegrated']
    assert all((d/'out'/r['name']).is_file() for r in manifest['packages'])
    ipa.unlink()
    args[3]=str(d/'refused')
    assert subprocess.run(args,capture_output=True).returncode!=0 and not (d/'refused').exists()
    print('Packaging smoke: 4 synthetic fixtures assembled; missing package refused before output')
