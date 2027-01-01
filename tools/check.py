import hashlib,json,re,sys,zipfile,posixpath
from pathlib import Path
for name in sys.argv[1:]:
    with zipfile.ZipFile(name) as z:
        files=set(z.namelist())
        assert len(files)==len(z.namelist())
        m=json.loads(z.read('manifest.json'))
        assert files=={'manifest.json'}|{f['name'] for f in m['files']}
        assert name.endswith('-'+m['target']+'.zip')
        for f in m['files']:
            b=z.read(f['name'])
            assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256']
            assert not f['name'].startswith('/') and '..' not in f['name'].split('/')
        if m['target']=='server':
            assert {'server/index.js','server/package-lock.json','js/shared/version.js','js/render/assets/wardrobeLabels.js','js/render/assets/wardrobe.js'}<=files
            for f in files-{'manifest.json'}:
                assert f.startswith(('server/','js/')) and Path(f).read_bytes()==z.read(f)
        else:
            html=z.read('index.html').decode()
            assert 'findFlame' in html and '寻焰战区' in html and 'importmap' not in html
            refs=re.findall(r'(?:src|href)="([^"]+)"',html)
            for ref in refs:
                assert ref.startswith('./') and ref[2:].split('?')[0] in files,ref
            js='\n'.join(z.read(f).decode() for f in files if f.endswith('.js'))
            assert not any(f.startswith(('server/','tests/','docs/','js/')) for f in files)
            assert not any(s in js for s in ['ws://localhost','map-editor-overlay','dev-graphics-panel','https://esm.sh/','https://cdn.jsdelivr.net/'])
            toy=m['target']=='toy'
            assert ('auth-password' in html)==(not toy)
            assert ('drawer-avatar-file' in js)==(not toy)
            assert 'https://api.metalassault.online' in js
            assert ('getIdentityToken' in js)==toy and ('/api/toy/' in js)==toy
            assert any(f.startswith('app/client-') for f in files)
            assert any(f.startswith('app/garage-') for f in files)
            assert 'three 0.160.0' in z.read('licenses.txt').decode()
            assert ('colyseus.js 0.15.28' in z.read('licenses.txt').decode())==(not toy)
            if toy:
                assert all(x not in js for x in ['127.0.0.1','localhost','drawer-nick-input','/api/auth/register','输入消息 · Enter 发送'])
        print('PASS',name,len(files),'entries')
