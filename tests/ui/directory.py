"""Rendered UI regression test. Run against a LOCAL running Nuxt instance only.
Requires Python Playwright + Chromium, e.g. IDNTL_TEST_URL=http://127.0.0.1:3000 python tests/ui/directory.py
All directory/auth requests are intercepted with synthetic responses, never sent upstream.
"""
import json, os, re
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("IDNTL_TEST_URL", "http://127.0.0.1:3000")
assert urlsplit(URL).hostname in ("localhost","127.0.0.1","::1")
sample = dict(uid="qa.iris", cn="Íris de Teste", title="Analista", givenName="Íris", sn="Teste",
              dn="uid=qa.iris,ou=test,dc=example,dc=test", locked=False, mail="qa.iris@example.test",
              brCpf="", ntlMatricula="M-1234")
group = dict(cn="QA", dn="cn=QA,ou=groups,dc=example,dc=test", service="git", memberUid=["qa.iris"], uniqueMember=[])
fixtures = {
    "/api/auth/me": {"user": {"uid":"qa.admin","displayName":"Admin de Teste","isAdmin":True}},
    "/api/status": {"status":"online","mode":"mock"}, "/api/users":[sample], "/api/groups":[group],
}
def mock(route):
    path = urlsplit(route.request.url).path
    if path in fixtures and route.request.method=="GET": route.fulfill(json=fixtures[path])
    else: route.fulfill(status=404, json={"message":"Fixture: sem conteúdo"})
def contrast(fg,bg):
    def lum(v):
        rgb=[int(x)/255 for x in re.findall(r"\d+",v)[:3]]
        lin=[x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in rgb]
        return sum(a*b for a,b in zip(lin,[.2126,.7152,.0722]))
    hi,lo=sorted([lum(fg),lum(bg)],reverse=True)
    return (hi+.05)/(lo+.05)
def no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), page.evaluate('[innerWidth,document.documentElement.scrollWidth]')
def run():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--no-sandbox"])
        page=browser.new_page(viewport={"width":1440,"height":900},color_scheme="dark",reduced_motion="reduce")
        page.route("**/api/**",mock)
        errors=[]
        page.on("pageerror",lambda err: errors.append(str(err)))
        page.goto(URL)
        find=page.get_by_role("searchbox",name="Buscar pessoas")
        toggle=page.get_by_role("button",name="Tema escuro",exact=True)
        expect(toggle).to_have_attribute("aria-pressed","true")
        checks=0
        for theme in ("light","dark"):
            toggle.click()
            expect(toggle).to_have_attribute("aria-pressed",str(theme=="dark").lower())
            for w,h in [(320,640),(390,844),(520,760),(768,900),(899,720),(992,640),
                        (993,640),(1093,614),(1152,712),(1280,720),(1440,900),(1920,1080)]:
                page.set_viewport_size(dict(width=w,height=h))
                page.wait_for_function("([w,h])=>innerWidth===w && innerHeight===h", arg=[w,h])
                page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                expect(toggle).to_be_visible()
                expect(find).to_be_visible()
                find.fill("Iris")
                expect(find).to_be_focused(); expect(find).to_have_value("Iris")
                expect(page.get_by_role("button",name="Abrir perfil de Íris de Teste")).to_be_visible()
                c=find.evaluate("""el=>{const s=getComputedStyle(el), p=getComputedStyle(el,'::placeholder');return [s.color,p.color,s.caretColor,getComputedStyle(el.parentElement).backgroundColor,el.clientWidth]}""")
                assert min(contrast(f,c[3]) for f in c[:3])>=4.5, (w,theme,c)
                assert c[4]>=150, (w,theme,c)
                no_overflow(page)
                find.fill("Zzz sem resultado")
                expect(page.get_by_text("Nenhuma credencial encontrada")).to_be_visible()
                find.press("Escape")
                expect(find).to_have_value("")
                checks+=1
            for w,h in [(390,844),(1093,614),(1440,900)]:
                page.set_viewport_size(dict(width=w,height=h))
                page.wait_for_function("([w,h])=>innerWidth===w && innerHeight===h", arg=[w,h])
                page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                trigger=page.get_by_role("button",name="Abrir perfil de Íris de Teste")
                trigger.focus();trigger.press("Enter")
                page.get_by_role("button",name="Ficha pessoal",exact=True).click()
                value=page.get_by_text("M-1234",exact=True)
                expect(value).to_be_visible()
                fg,bg=value.evaluate('el=>[getComputedStyle(el).color,getComputedStyle(el.closest(".dn-box")).backgroundColor]')
                assert contrast(fg,bg)>=4.5,(fg,bg,w,theme)
                no_overflow(page)
                page.get_by_role("button",name="Fechar detalhes e retornar à lista").click()
                expect(trigger).to_be_focused()
                open_btn=page.get_by_role("button",name="Adicionar pessoa",exact=True)
                open_btn.click()
                modal=page.get_by_role("dialog",name="Nova pessoa")
                expect(modal).to_be_visible()
                fld=modal.get_by_label("Primeiro Nome",exact=False)
                fld.fill("Íris")
                fg,bg=fld.evaluate("el=>[getComputedStyle(el).color,getComputedStyle(el).backgroundColor]")
                assert contrast(fg,bg)>=4.5
                modal.get_by_role("button",name=re.compile("Ficha Pessoal",re.I)).click()
                assert modal.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
                page.keyboard.press("Escape")
                expect(modal).to_have_count(0)
                expect(open_btn).to_be_focused()
                checks+=1
        toggle.click(); page.reload()
        expect(toggle).to_have_attribute("aria-pressed","false")
        no_overflow(page)
        assert not errors,errors
        print(f"{checks} viewport/theme/flow scenarios, theme persistence, viewport fit, search/placeholder/caret, form and inspector contrast passed.")
        browser.close()
if __name__=="__main__": run()
