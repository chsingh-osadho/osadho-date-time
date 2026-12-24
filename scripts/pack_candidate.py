"""Pack freshly compiled code with stable permissions, without touching source modes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile


def pack_candidate(destination, env):
    source = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for name in ('package.json', 'CHANGELOG.md', 'MIGRATION.md', 'README.md', 'LICENSE', 'NOTICE.md', 'SECURITY.md'):
            shutil.copyfile(source / name, stage / name)
        manifest = stage / 'package.json'
        metadata = json.loads(manifest.read_text())
        if metadata.get('private') is not True or metadata.get('license') != 'MIT':
            raise ValueError('Expected private review package')
        if metadata.get('author') != 'OSADHO Engineering' or 'publishConfig' in metadata:
            raise ValueError('Unexpected author or publishing configuration')
        if metadata['scripts'].get('prepublishOnly') != '''node -e "throw Error('Local evaluation only')"''':
            raise ValueError('Publication blocker missing')
        metadata['scripts'] = {'prepublishOnly': metadata['scripts']['prepublishOnly']}
        del metadata['devDependencies']
        manifest.write_text(json.dumps(metadata, indent=2) + '\n')
        subprocess.run([source / 'node_modules/.bin/tsc', '--outDir', stage / 'dist'],
                       cwd=source, env=env, check=True)
        for entry in stage.rglob('*'):
            entry.chmod(0o755 if entry.is_dir() else 0o644)
        name = subprocess.check_output([
            'npm', 'pack', '--offline', '--silent', '--ignore-scripts',
            '--cache', str(stage / '.cache'), '--pack-destination', str(destination.resolve()),
        ], cwd=stage, env=env, text=True).strip()
        archive = destination / name
        with tarfile.open(archive) as package:
            expected = {'package/' + str(p.relative_to(stage)) for p in (stage / 'dist').rglob('*')
                        if p.is_file()}
            expected.update('package/' + p.name for p in stage.iterdir() if p.is_file())
            members = package.getmembers()
            if (len(members) != len(expected) or {m.name for m in members} != expected
                    or any(not m.isfile() or m.mode != 0o644 for m in members)):
                raise ValueError('Package contents or permissions differ from staging')
        return archive


if __name__ == '__main__':
    print(pack_candidate(Path.cwd(), os.environ))
