"""Browser-only smoke test against the LOCAL bundle with every API intercepted.
Server authorization and UDM persistence are tested separately by the Node suites.
No corporate data or credentials are used.
"""
import io, os, json
from urllib.parse import urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright, expect
URL=os.environ['IDNTL_TEST_URL']
assert urlsplit(URL).hostname in ('localhost','127.0.0.1')
person={'uid':'demo.user','displayName':'Pessoa de demonstração','isAdmin':False}
admin={'uid':'demo.admin','displayName':'Admin de demonstração','isAdmin':True}
png=io.BytesIO(); Image.new('RGB',(32,32),'#334466').save(png,format='PNG')
jpeg=io.BytesIO(); Image.new('RGB',(32,32),'#334466').save(jpeg,format='JPEG')
def overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
def run():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':390,'height':844},color_scheme='light',reduced_motion='reduce')
        errors=[]; calls=[]; session=[None]; private_calls=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def mock(route):
            path=urlsplit(route.request.url).path; method=route.request.method
            if path=='/api/auth/me': route.fulfill(json={'user':session[0]})
            elif path=='/api/auth/login':
                body=json.loads(route.request.post_data)
                assert body['password']=='fixture-only-not-a-real-password'
                session[0]=person if body['uid']==person['uid'] else admin
                route.fulfill(json={'user':session[0]})
            elif path=='/api/auth/logout':
                session[0]=None; route.fulfill(json={'ok':True})
            elif path=='/api/users/demo.user/photo':
                assert session[0] is person
                calls.append(method)
                if method=='GET':
                    if 'PUT' in calls: route.fulfill(content_type='image/jpeg',body=jpeg.getvalue())
                    else: route.fulfill(status=204,body='')
                elif method=='PUT':
                    assert route.request.headers.get('content-type')=='image/png'
                    assert route.request.post_data_buffer==png.getvalue()
                    route.fulfill(status=200,json={'ok':True})
                else: raise AssertionError(method)
            elif path in ['/api/status','/api/users','/api/groups']:
                assert session[0] is admin
                private_calls.append(path)
                payload={'status':'online','mode':'mock'} if path=='/api/status' else [] if path=='/api/groups' else [{'uid':'demo.user','cn':'Pessoa de demonstração','dn':'uid=demo.user,dc=example,dc=test','locked':False}]
                route.fulfill(json=payload)
            else: route.fulfill(status=404,json={'message':'Fixture sem conteúdo'})
        page.route('**/api/**',mock)
        def enter(uid):
            expect(page.get_by_role('heading',name='Entrar no ID NTL')).to_be_visible()
            page.locator('#identity-uid').fill(uid)
            page.locator('#identity-password').fill('fixture-only-not-a-real-password')
            page.get_by_role('button',name='Entrar',exact=True).click()
        page.goto(URL)
        expect(page.get_by_role('heading',name='Entrar no ID NTL')).to_be_visible()
        expect(page.get_by_role('searchbox',name='Buscar pessoas')).to_have_count(0)
        for width,height in [(320,600),(390,844),(1093,614),(1920,1080)]:
            page.set_viewport_size({'width':width,'height':height}); overflow(page)
            theme=page.get_by_role('button',name='Tema escuro')
            theme.click(); overflow(page); theme.click()
        enter(person['uid'])
        expect(page.get_by_role('heading',name='Olá, Pessoa de demonstração.')).to_be_visible()
        expect(page.get_by_role('searchbox',name='Buscar pessoas')).to_have_count(0)
        assert not private_calls
        page.set_viewport_size({'width':390,'height':844})
        expect(page.get_by_role('button',name='Escolher foto')).to_be_visible()
        page.locator('input[type=file]').set_input_files({'name':'foto.png','mimeType':'image/png','buffer':png.getvalue()})
        page.get_by_role('button',name='Salvar foto').click()
        expect(page.get_by_text('Foto salva no diretório.')).to_be_visible()
        expect(page.get_by_role('img',name='Foto de perfil')).to_be_visible()
        assert calls==['GET','PUT','GET'],calls
        overflow(page)
        page.reload(); expect(page.get_by_role('heading',name='Olá, Pessoa de demonstração.')).to_be_visible()
        page.get_by_role('button',name='Sair',exact=True).click()
        expect(page.get_by_role('heading',name='Entrar no ID NTL')).to_be_visible()
        enter(admin['uid'])
        search=page.get_by_role('searchbox',name='Buscar pessoas')
        expect(search).to_be_visible(); search.fill('demo.user'); expect(search).to_have_value('demo.user')
        assert sorted(set(private_calls))==['/api/groups','/api/status','/api/users']
        overflow(page)
        assert not errors,errors
        browser.close()
        print('Browser UI fixtures: login/roles/logout/reload, self-photo upload and preview, admin search, four viewport widths and both themes PASS')
if __name__=='__main__':run()
