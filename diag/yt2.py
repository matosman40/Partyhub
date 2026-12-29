from playwright.sync_api import sync_playwright
IDS=['dQw4w9WgXcQ','fJ9rUzIMcZQ','kJQP7kiw5Fk','9bZkp7q19f0','M7lc1UVf-VE']
def yt(v,o):return f'<iframe id=y width=800 height=450 referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media" src="https://www.youtube-nocookie.com/embed/{v}?autoplay=1&mute=1&enablejsapi=1&playsinline=1&origin={o}"></iframe><script>window.M=[];addEventListener("message",e=>{{if(String(e.origin).includes("youtube"))M.push(String(e.data).slice(0,160))}});setInterval(()=>y.contentWindow.postMessage(JSON.stringify({{event:"listening",id:1}}),"*"),500)</script>'
IP='https://192.168.1.156';PU='https://partyhub40.pages.dev'
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required'])
    for v in IDS:
        for nom,haut,dedans in (('IP',IP,None),('PAGES',PU,None),('IP>PAGES',IP,PU)):
            c=b.new_context(viewport=dict(width=900,height=520));g=c.new_page()
            def f(r):
                u=r.request.url
                corps=yt(v,PU if u.startswith(PU) else IP)
                if dedans and u.startswith(haut): corps=f'<iframe width=860 height=480 referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media" src="{dedans}/lecteur"></iframe>'
                r.fulfill(body='<!doctype html>'+corps,content_type='text/html')
            c.route(IP+'/**',f);c.route(PU+'/**',f)
            try:
                g.goto(haut+'/tv');g.wait_for_timeout(9000)
                y=[z for z in g.frames if 'youtube' in z.url]
                t=y[0].evaluate("document.body.innerText.replace(/\\s+/g,' ').slice(0,140)") if y else 'pas de cadre'
                h=[z for z in g.frames if '/lecteur' in z.url or z==g.main_frame][-1 if dedans else 0]
                m=[x for x in h.evaluate('window.M||[]') if 'onError' in x or 'onStateChange' in x or 'errorCode' in x][:3]
                print(v,nom,'|',m,'|',t,flush=True)
            except Exception as e:print(v,nom,'ERR',str(e)[:120],flush=True)
            c.close()
