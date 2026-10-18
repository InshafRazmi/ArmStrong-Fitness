"""Record exact build identity for independent verification before publication."""
import hashlib
import json
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
client = root / 'Client'
version = json.loads((client / 'package.json').read_text())['version']
target = client / 'src-tauri/target/x86_64-pc-windows-msvc/release'
binary = (target / 'armstrong-desktop.exe').read_bytes()
unknown, nsis = b'__TAURI_BUNDLE_TYPE_VAR_UNK', b'__TAURI_BUNDLE_TYPE_VAR_NSS'
if binary.count(unknown) == 1:
    installed = binary.replace(unknown, nsis, 1)
else:
    assert binary.count(nsis) == 1
    installed = binary
artifacts = sorted((target / 'bundle/nsis').glob('*'))
report = {
    'version': version,
    'sourceCommit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
    'workflowRun': os.environ.get('GITHUB_RUN_ID'),
    'target': 'x86_64-pc-windows-msvc',
    'features': ['desktop', 'custom-protocol', 'packaged-auth', 'windows-updater'],
    'nativeExecutableSha256': hashlib.sha256(binary).hexdigest(),
    'expectedInstalledExecutableSha256': hashlib.sha256(installed).hexdigest(),
    'frontendAssetsSha256': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((client / 'dist/assets').iterdir()) if p.is_file()},
    'artifacts': {p.name: {'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in artifacts if p.is_file()},
    'windowsRuntimeTested': False,
}
output = root / 'BUILD-INFO-WINDOWS.json'
output.write_text(json.dumps(report, indent=2) + '\n')
print(f'Recorded Windows {version} executable, frontend and installer hashes.')
