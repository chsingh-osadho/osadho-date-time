"""Loopback-only disposable install, failure, rollback and client checks."""
import base64, hashlib, json, os, shutil, subprocess, tarfile, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from pack_candidate import pack_candidate

name = '@osadho/date-time'
pin = json.loads(Path('package.json').read_text())['version']
regression = '99.0.0-synthetic'
registry, blobs = {}, {}
failure = 0

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        key = unquote(self.path[1:])
        if failure or key not in blobs and key not in registry:
            return self.send_error(failure or 404)
        data = blobs[key] if key in blobs else json.dumps(registry[key]).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/octet-stream' if key in blobs else 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def register(path, expected=None):
    data = path.read_bytes()
    integrity = 'sha512-' + base64.b64encode(hashlib.sha512(data).digest()).decode()
    if expected and expected != integrity:
        raise ValueError('Archive integrity mismatch')
    with tarfile.open(path) as tar:
        meta = json.load(tar.extractfile('package/package.json'))
    pkg, version = meta['name'], meta['version']
    blobs[path.name] = data
    meta['dist'] = dict(tarball=url+path.name, integrity=integrity)
    reg = registry.setdefault(pkg, {'name': pkg, 'versions': {}})
    reg['versions'][version] = meta
    reg['dist-tags'] = {'latest': version}

def pack(source):
    return Path(subprocess.check_output(['npm','pack','--silent','--ignore-scripts','--pack-destination',str(root),'.'],cwd=source,env=env,text=True).strip()).name

def install(folder, pm, frozen=True):
    cache = tempfile.mkdtemp(dir=root)
    args = ['npm','ci' if frozen else 'install','--cache',cache] if pm=='npm' else ['pnpm','install','--store-dir',cache,'--frozen-lockfile' if frozen else '--no-frozen-lockfile']
    shutil.rmtree(folder/'node_modules',ignore_errors=True)
    result = subprocess.run(args+['--ignore-scripts','--registry',url],cwd=folder,env=dict(env,HOME=cache,XDG_CACHE_HOME=cache),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=60)
    if failure:
        assert result.returncode and str(failure) in result.stdout and not (folder/'node_modules'/name).exists(), result.stdout[-600:]
        assert 'registry.npmjs.org' not in result.stdout and 'Bearer ' not in result.stdout
        return
    if result.returncode:
        raise RuntimeError(result.stdout[-900:])
    pkg = folder/'node_modules'/name
    assert json.loads((pkg/'package.json').read_text())['version']==json.loads((folder/'package.json').read_text())['dependencies'][name]
    result = subprocess.check_output(['node', '-e', "console.log(require('@osadho/date-time').instant('2026-12-20T18:00:00+05:30'))"], cwd=folder, env=env, text=True).strip()
    if not failure and result == expected:
        subpath, function = consumers[folder.name][1:]
        script = f"require('node:assert/strict').equal(typeof require('{name}{subpath}').{function}, 'function')"
        subprocess.run(['node', '-e', script], cwd=folder, env=env, check=True)
    return result


# Each consumer exercises one package entry point with its own disposable lock.
consumers = {
    'server': ('pnpm', '/server', 'oneTime'),
    'dates': ('pnpm', '/core', 'plainDate'),
    'calendar': ('pnpm', '/zones', 'day'),
    'timer': ('pnpm', '/clock', 'timer'),
    'browser': ('npm', '', 'instant'),
    'format': ('npm', '/display', 'deadline'),
    'native': ('npm', '', 'preview'),
}


def manifest(folder, version):
    isolated = dict(name='fixture-' + folder.name, version='1.0.0',
                    private=True, dependencies={name: version})
    (folder/'package.json').write_text(json.dumps(isolated))


if not __debug__:
    raise RuntimeError('Assertions required')
with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
    root = Path(tmp)
    url = 'http://127.0.0.1:%d/' % server.server_port
    threading.Thread(target=server.serve_forever,daemon=True).start()
    env = dict(PATH=os.environ['PATH'],HOME=tmp,CI='true',npm_config_registry=url,npm_config_fetch_retries='0',npm_config_audit='false',npm_config_fund='false',npm_config_update_notifier='false',npm_config_userconfig=os.devnull)
    lock = json.loads(Path('package-lock.json').read_text())['packages']
    for pkg in ['@js-temporal/polyfill','jsbi']:
        item=lock['node_modules/'+pkg]
        register(Path(pkg.lstrip('@').replace('/','-')+'-'+item['version']+'.tgz'),item['integrity'])
    assert not any('@js-temporal' in f.read_text() for f in Path('dist').glob('*.d.ts'))
    archive = pack_candidate(root, env)
    register(archive)
    print('candidate sha256',hashlib.sha256(archive.read_bytes()).hexdigest())
    expected='2026-12-20T12:30:00Z'
    states={}
    for key, (pm, _, _) in consumers.items():
        folder=root/key
        folder.mkdir()
        manifest(folder,pin)
        assert install(folder,pm,False)==expected
        lockfile=folder/('pnpm-lock.yaml' if pm=='pnpm' else 'package-lock.json')
        saved=lockfile.read_bytes()
        assert registry[name]['versions'][pin]['dist']['integrity'].encode() in saved
        for _ in range(2):
            assert install(folder,pm)==expected and lockfile.read_bytes()==saved
        states[key]=(pm,lockfile,saved)
        print(key,pm,'2 frozen installs OK')
    for key in ['browser','server']:
        pm,lockfile,saved=states[key]
        for failure in [503,403]:
            install(root/key,pm)
            failure=0
            assert install(root/key,pm)==expected and lockfile.read_bytes()==saved
        print(pm,'503 and 403 rejected and recovered')
    newer=root/'newer'
    newer.mkdir()
    shutil.copytree('dist',newer/'dist')
    meta=json.loads(Path('package.json').read_text())
    meta['version']=regression
    (newer/'package.json').write_text(json.dumps(meta))
    with (newer/'dist/index.js').open('a') as f:
        f.write("\nmodule.exports={instant:()=> 'incompatible fixture'};")
    register(root/pack(newer))
    w=root/'browser'
    pm,lockfile,saved=states['browser']
    original=(w/'package.json').read_bytes()
    assert install(w,pm)==expected
    manifest(w,regression)
    assert install(w,pm,False)=='incompatible fixture'
    for key,(_,file,old) in states.items():
        if key!='browser':
            assert file.read_bytes()==old and json.loads((root/key/'node_modules'/name/'package.json').read_text())['version']==pin
    (w/'package.json').write_bytes(original)
    lockfile.write_bytes(saved)
    assert install(w,pm)==expected and lockfile.read_bytes()==saved
    print('Isolated regression detected and restored')
    server.shutdown()
    if os.environ.get('CHROME'):
        browser_env = dict(env, CHROME=os.environ['CHROME'], NODE_ENV='production',
                           HERMESC=os.environ.get('HERMESC', ''))
        for script in ['runtime.cjs', 'hydration.cjs']:
            subprocess.run(['node', 'scripts/' + script, str(w)], env=browser_env, check=True)
    else:
        print('Browser checks skipped. Set CHROME to the browser executable to enable them.')
