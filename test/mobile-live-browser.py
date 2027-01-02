"""Real mobile UI + strict pilot OS + disposable PostgreSQL. Synthetic data only."""
import datetime
import hashlib
import urllib.error
import json
import os
import pathlib
import socket
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import uuid
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
db = os.environ.get('BV_MOBILE_TEST_DATABASE', '')
url = urllib.parse.urlparse(db)
assert url.scheme in ('postgres', 'postgresql') and url.hostname in ('localhost', '127.0.0.1') and url.path == '/bv_mobile_pilot', 'Refusing non-disposable mobile test database'
assert not url.query and not url.fragment
def uid(): return str(uuid.uuid4())
password = 'synthetic-mobile-' + uid()
env = {**os.environ, 'DATABASE_URL':db, 'PILOT_MODE':'true','AUTH_ON':'true','DEMO_SEED':'off','PGSSL':'off','PILOT_INSTANCE_ID':uid(),'PILOT_ADMIN_USER':'mobile-pilot-admin','PILOT_ADMIN_PASS':password}
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
base=f'http://127.0.0.1:{port}'
env['PORT']=str(port)
# Deployment preparation must not enroll an unintended DB, even after first-time confirmation.
def prepare(extra=None, expected='verified_marker'):
    e={**env, 'PILOT_ENROLL_CONFIRM':'', **(extra or {})}
    r=subprocess.run(['node','scripts/pilot-db.js','prepare'],cwd=ROOT,env=e,capture_output=True)
    if expected is None:
        assert r.returncode!=0, 'Unexpectedly accepted database'
    else:
        assert r.returncode==0, r.stderr.decode('utf-8','replace')
        assert json.loads(r.stdout)=={'ok':True,'action':expected,**({'message':'Empty database marked; start the pilot server separately.'} if expected=='initialized' else {})}
def sql(query):
    return subprocess.run(['psql',db,'-v','ON_ERROR_STOP=1','-Atc',query],check=True,capture_output=True).stdout.decode().strip()
assert sql("SELECT to_regclass('bv_pilot_environment') IS NULL")=='t'
prepare(expected=None)
sql('CREATE TABLE synthetic_existing_data(id integer)')
sql('INSERT INTO synthetic_existing_data VALUES (17)')
prepare({'PILOT_ENROLL_CONFIRM':env['PILOT_INSTANCE_ID']},expected=None)
assert sql('SELECT id FROM synthetic_existing_data')=='17'
assert sql("SELECT to_regclass('bv_pilot_environment') IS NULL")=='t'
sql('DROP TABLE synthetic_existing_data')
prepare({'PILOT_ENROLL_CONFIRM':env['PILOT_INSTANCE_ID']},expected='initialized')
prepare()
wrong_id=uid()
prepare({'PILOT_INSTANCE_ID':wrong_id,'PILOT_ENROLL_CONFIRM':wrong_id},expected=None)
assert sql('SELECT instance_id FROM bv_pilot_environment')==env['PILOT_INSTANCE_ID']
with tempfile.TemporaryFile(mode='w+b') as logs:
    server=subprocess.Popen(['node','server.js'],cwd=ROOT,env=env,stdout=logs,stderr=logs)
    try:
        for _ in range(100):
            try:
                with urllib.request.urlopen(base+'/api/me',timeout=1) as r:
                    if r.status==200: break
            except OSError: time.sleep(.2)
            if server.poll() is not None: raise RuntimeError('pilot server exited during startup')
        else: raise RuntimeError('pilot server did not start')
        def proof():
            with urllib.request.urlopen(base+'/api/mobile/pilot-status',timeout=10) as r:
                assert r.status==200 and 'no-store' in r.headers['Cache-Control']
                return json.load(r)
        expected_proof={'ok':True,'contract':'BV-MOBILE-PILOT-1','instanceFingerprint':hashlib.sha256(env['PILOT_INSTANCE_ID'].encode()).hexdigest()}
        assert proof()==expected_proof
        with sync_playwright() as pw:
            browser=pw.chromium.launch()
            headers={'Content-Type':'application/json','X-BV-Identity':'1','X-BV-Visit':'1','X-BV-Master':'1','X-BV-Pos':'1'}
            def call(ctx,path,method='GET',body=None,expected=200):
                r=ctx.request.fetch(base+path,method=method,headers=headers,**({'data':body} if body is not None else {}))
                assert r.status==expected, f'{method} {path}: expected {expected}, got {r.status}: {r.text()[:500]}'
                return r.json()
            def post(ctx,path,data,expected=200): return call(ctx,path,'POST',data,expected)
            def login_staff(ctx,name): post(ctx,'/api/login',{'username':name,'pass':password})
            def activate(ctx,invite): post(ctx,'/api/identity/activate',{'username':invite['username'],'code':invite['code'],'password':password})
            def account_login(page,role,name):
                r=page.goto(base+'/mobile.html?role='+role); assert r.status==200 and '/mobile.html?' in page.url
                page.get_by_role('button',name='계정',exact=True).click()
                f=page.locator('form[data-form=login]');f.locator('input[name=username]').fill(name);f.locator('input[name=password]').fill(password);f.get_by_role('button',name='로그인',exact=True).click()
            admin=browser.new_context();login_staff(admin,env['PILOT_ADMIN_USER'])
            staff=browser.new_context(viewport={'width':1024,'height':768});other=browser.new_context();consumer=browser.new_context(viewport={'width':390,'height':844});other_customer=browser.new_context();ops=browser.new_context(viewport={'width':390,'height':844});exam_staff=browser.new_context(viewport={'width':1280,'height':900})
            for ctx,name,store,perm in [(staff,'mobile-optical','성수점','optical'),(exam_staff,'mobile-exam','성수점','optical'),(other,'mobile-other','홍대점','optical'),(ops,'mobile-ops','성수점','operations')]:
                inv=post(admin,'/api/identity/staff/invite',{'username':name,'role':'store','permission':perm,'store':store},201);activate(ctx,inv)
            errors=[]
            # Guest journey: no account, no server-side personal record writes.
            guest=browser.new_context(viewport={'width':390,'height':844})
            g=guest.new_page();g.on('pageerror',lambda e:errors.append(str(e)))
            g.goto(base+'/apps/customer/')
            g.get_by_role('button',name='측정값으로 테 후보 찾기').click()
            f=g.locator('form[data-form=shop-quick-match]');f.locator('input[name=quickFace]').fill('142')
            f.get_by_role('button',name='테 후보 확인').click()
            g.get_by_role('heading',name='전면 크기 참고 후보').wait_for();g.get_by_text('F2 · M',exact=True).wait_for()
            assert g.locator('input[name=pd],input[name=temple]').count()==0
            assert g.get_by_text('로마 클래식 M',exact=True).count()==1
            g.get_by_role('button',name='상담 담기').first.click()
            g.get_by_role('button',name='담은 상품 (1)').click()
            g.get_by_role('heading',name='매장에 보여줄 상품').wait_for()
            assert g.locator('form[data-form=shop-pickup]').count()==0
            g.get_by_role('button',name='홈',exact=True).click();g.get_by_role('button',name='견적 계산기').click()
            qf=g.locator('form[data-form=shop-quote]');qf.locator('select[name=frame]').select_option('CL-M');qf.locator('select[name=lens]').select_option('L1');qf.get_by_role('button',name='예상 금액 계산').click()
            g.get_by_role('heading',name='예상 금액').wait_for()
            g.get_by_role('button',name='홈',exact=True).click();g.get_by_role('button',name='얼굴 촬영·측정').click()
            g.wait_for_url('**/apps/customer/scan.html?*')
            g.evaluate("sessionStorage.setItem('bv.mobile.photoCandidate.v1',JSON.stringify({entry:'scoped',mode:'live',face:142,pd:63,method:'ruler',at:Date.now()}))")
            g.goto(base+'/apps/customer/?scan=1')
            g.get_by_role('heading',name='전면 크기 참고 후보').wait_for();g.get_by_text('F2 · M',exact=True).wait_for()
            assert g.locator('input[name=pd],input[name=temple]').count()==0
            g.get_by_role('button',name='내 안경',exact=True).click()
            g.locator('button[data-action="tab:account"]').first.wait_for()
            call(guest,'/api/identity/customer/me',expected=401)
            guest.close()
            pro=staff.new_page();pro.on('pageerror',lambda e: errors.append(str(e)));account_login(pro,'store','mobile-optical');pro.get_by_role('heading',name='오늘의 매장').wait_for()
            login_staff(other,'mobile-other');login_staff(ops,'mobile-ops');login_staff(exam_staff,'mobile-exam')
            # Each store and each browser station owns its own physical calibration profiles.
            profile_path='/api/identity/pro/chart-profiles'
            chart=exam_staff.new_page();chart.on('pageerror',lambda e:errors.append(str(e)));chart.goto(base+'/apps/exam/chart.html?station=1')
            chart.locator('#profileContext').filter(has_text='성수점').wait_for();device=chart.evaluate("localStorage.getItem('bv-chart-device-v1')")
            get_profiles=lambda ctx,d=device:call(ctx,profile_path+'?deviceId='+d)
            assert get_profiles(exam_staff)['profiles']==[]
            for k,v in [('widthMm','52.9'),('heightMm','53.1'),('distanceCm','400'),('luminance','120')]:chart.locator('#'+k).fill(v)
            chart.locator('#profileName').fill('Synthetic room far');chart.locator('#profileConfirm').check();chart.locator('#profileSave').click()
            chart.locator('#profileStatus').filter(has_text='설정을 이 매장·검안 PC에 저장했습니다.').wait_for()
            far=get_profiles(exam_staff)['profiles'][0];assert far['calibration']['distanceCm']==400 and far['calibration']['luminance']==120
            chart.locator('#distanceCm').fill('40');chart.locator('#luminance').fill('');chart.locator('#profileName').fill('Synthetic room near');chart.locator('#profileConfirm').check();chart.locator('#profileSave').click()
            chart.locator('#profileStatus').filter(has_text='Synthetic room near').wait_for()
            assert len(get_profiles(exam_staff)['profiles'])==2;assert {p['calibration']['distanceCm'] for p in get_profiles(exam_staff)['profiles']}=={400,40}
            chart.reload();chart.locator('#profileContext').filter(has_text='성수점').wait_for()
            assert chart.locator('#widthMm').input_value()=='';chart.locator('#profileSelect').select_option('Synthetic room far');chart.locator('#profileLoad').click()
            chart.locator('#profileStatus').filter(has_text='불러오기 완료').wait_for();assert chart.locator('#distanceCm').input_value()=='400' and not chart.locator('#profileConfirm').is_checked()
            chart.locator('#calibrate').click();chart.locator('#msg').filter(has_text='다시 확인한 뒤 시작하세요.').wait_for();assert chart.locator('#run').is_hidden()
            chart.set_viewport_size({'width':1180,'height':900});chart.wait_for_function("document.getElementById('widthMm').value===''")
            chart.locator('#profileLoad').click();chart.locator('#profileStatus').filter(has_text='화면 또는 배율이 다릅니다.').wait_for();assert not chart.locator('#profileConfirm').is_checked()
            # Separate-window configuration is a different named setup, never reused on the operator screen.
            with chart.expect_popup() as display_popup:chart.locator('#openPatient').click()
            patient=display_popup.value;chart.locator('#patientStatus').filter(has_text='환자 화면 연결됨').wait_for()
            for k,v in [('widthMm','53'),('heightMm','53'),('distanceCm','500'),('luminance','110')]:chart.locator('#'+k).fill(v)
            chart.locator('#profileName').fill('Synthetic patient screen');chart.locator('#profileConfirm').check();chart.locator('#profileSave').click()
            chart.locator('#profileStatus').filter(has_text='Synthetic patient screen').wait_for()
            remote_profile=next(p for p in get_profiles(exam_staff)['profiles'] if p['name']=='Synthetic patient screen');assert remote_profile['display']['mode']=='separate-window'
            chart.locator('#localDisplay').click();chart.locator('#profileSelect').select_option('Synthetic patient screen');chart.locator('#profileLoad').click();chart.locator('#profileStatus').filter(has_text='화면 또는 배율이 다릅니다.').wait_for()
            assert chart.locator('#widthMm').input_value()==''
            chart.close()
            assert get_profiles(staff,uid())['profiles']==[] and get_profiles(other)['profiles']==[]
            body={'deviceId':device,'expectedStore':'홍대점','expectedAccount':'mobile-other','name':far['name'],'display':far['display'],'calibration':{**far['calibration'],'distanceCm':600}}
            post(staff,profile_path,body,409);post(other,profile_path,body);assert get_profiles(other)['profiles'][0]['calibration']['distanceCm']==600
            assert next(x for x in get_profiles(exam_staff)['profiles'] if x['name']==far['name'])['calibration']['distanceCm']==400
            post(other,profile_path,{**body,'calibration':{**body['calibration'],'widthMm':0}},400)
            for ctx,code in [(ops,403),(admin,403),(consumer,401)]:
                call(ctx,profile_path+'?deviceId='+device,expected=code);post(ctx,profile_path,body,code)
            # Public demo must not touch or reveal the real store profiles despite active staff cookies.
            chart_demo=staff.new_page();calls=[];chart_demo.on('request',lambda r:calls.append(r.url) if profile_path in r.url else None)
            chart_demo.goto(base+'/apps/exam/chart.html?station=1&demo=1');chart_demo.locator('#profileContext').filter(has_text='가상 시연').wait_for()
            assert chart_demo.locator('#profileSelect option').count()==1 and not calls
            chart_demo.close()
            name='Synthetic Mobile Customer'
            cid=post(staff,'/api/customers',{'name':name,'phone':'00000000000'},201)['id']
            consent=post(staff,'/api/consent',{'customer_id':cid,'required':True,'marketing':False},201)['consent']['id']
            cid2=post(other,'/api/customers',{'name':'Other Synthetic Mobile Customer','phone':'00000000000'},201)['id']
            post(other,'/api/consent',{'customer_id':cid2,'required':True,'marketing':False},201)
            no_consent=post(staff,'/api/customers',{'name':'No Required Consent Synthetic','phone':'00000000000'},201)['id']
            pro_list='/api/identity/pro/customers'
            own_list=call(staff,pro_list)['customers'];assert any(set(x)=={'id','name','tail','created_at'} and x['id']==cid and x['name']==name and x['tail']=='0000' and datetime.datetime.fromisoformat(x['created_at'].replace('Z','+00:00')).tzinfo is not None for x in own_list);assert not any(x['id'] in (cid2,no_consent) for x in own_list)
            assert any(x['id']==cid2 for x in call(other,pro_list)['customers']);assert not any(x['id']==cid for x in call(other,pro_list)['customers'])
            call(ops,pro_list,expected=403);call(admin,pro_list,expected=403);call(consumer,pro_list,expected=401)
            # A canonical synthetic demo never uses live cookies/API, even in a signed-in staff context.
            demo_page=staff.new_page();demo_api=[]
            demo_page.on('request',lambda r:demo_api.append(r.url) if '/api/' in r.url else None)
            demo_page.goto(base+'/apps/exam/?demo=1&sample=completed')
            demo_page.get_by_role('heading',name='검안실',exact=True).wait_for()
            assert demo_page.locator('#roleSwitch').is_hidden() and demo_page.locator('link[rel=manifest]').count()==0
            demo_page.get_by_role('button',name='검사할 고객 선택',exact=True).click()
            demo_page.get_by_role('button',name='가상 고객',exact=False).wait_for()
            assert demo_page.get_by_text(name,exact=False).count()==0 and not demo_api,demo_api
            demo_page.get_by_role('link',name='실제 파일럿 화면으로 돌아가기').click()
            demo_page.get_by_role('heading',name='검안실',exact=True).wait_for()
            demo_page.get_by_role('button',name='검사할 고객 선택',exact=True).click()
            demo_page.get_by_role('button',name=name,exact=False).wait_for()
            demo_page.close()
            # Independent examination workstation uses the same authenticated customer record.
            station=staff.new_page();r=station.goto(base+'/mobile.html?role=exam&customer='+str(cid));assert r.status==200
            station.get_by_role('heading',name=name+'님',exact=True).wait_for()
            assert station.locator('link[rel=manifest]').count()==0
            # The disjoint install route must preserve auth and customer context.
            r=station.goto(base+'/apps/exam/?customer='+str(cid)+'&role=customer');assert r.status==200
            assert 'Content-Security-Policy'.lower() in r.headers and 'no-store' in r.headers['cache-control']
            assert station.locator('link[rel=manifest]').get_attribute('href')=='/apps/exam.webmanifest'
            r=staff.request.get(base+'/apps/exam.webmanifest');assert r.ok and 'application/manifest+json' in r.headers['content-type']
            assert r.json()['start_url']=='/apps/exam/' and r.json()['scope']=='/apps/exam/'
            assert station.locator('#roleSwitch').is_hidden()
            assert station.locator('button[data-action="return-pro"]').count()==0
            station.locator('button[data-action="face-camera"]').click()
            station.locator('#backToApp').wait_for()
            assert '/apps/exam/scan.html?' in station.url
            assert station.locator('#backToApp').get_attribute('href')=='/apps/exam/?resume=1',station.locator('#backToApp').get_attribute('href')
            station.locator('#backToApp').click()
            station.get_by_role('heading',name=name+'님',exact=True).wait_for()
            station.get_by_role('button',name='검안 화면 열기',exact=True).click()
            station.locator('#basicCustomer').wait_for()
            assert '/apps/exam/exam.html?station=1' in station.url and station.locator('#basicCustomer').input_value()==str(cid)
            station.locator('#examStationBack').click()
            station.get_by_role('heading',name=name+'님',exact=True).wait_for()
            assert '/apps/exam/' in station.url
            station.get_by_role('button',name='디지털 시표 · 환자 화면',exact=True).click()
            station.locator('#openPatient').wait_for();assert '/apps/exam/chart.html?station=1' in station.url
            assert station.locator('#demoCalibration').is_hidden() and station.locator('#chartDemoNotice').is_hidden()
            assert station.locator('#widthMm').input_value()==''
            with station.expect_popup() as opened: station.locator('#openPatient').click()
            patient=opened.value;patient.wait_for_load_state();assert '/apps/exam/chart-display.html?' in patient.url and 'station=1' in patient.url
            assert patient.locator('#displayDemoNotice').is_hidden()
            station.get_by_text('환자 화면 연결됨',exact=False).wait_for()
            station.get_by_role('button',name='검안실 홈',exact=True).click();station.get_by_role('heading',name=name+'님',exact=True).wait_for()
            station.close()
            restricted=ops.new_page();restricted.goto(base+'/mobile.html?role=exam')
            restricted.get_by_role('heading',name='검안실 접근 제한',exact=True).wait_for()
            assert restricted.get_by_role('button',name='검안 화면 열기',exact=True).count()==0
            restricted.close()
            # Preview access is intentionally read-only; regular unauthenticated exam stays gated.
            isolated=browser.new_context()
            for path in ('/exam.html','/chart.html','/chart-display.html'):
                r=isolated.request.get(base+path+'?station=1',max_redirects=0);assert r.status==302
                r=isolated.request.get(base+path+'?station=1&demo=1');assert r.status==200
                assert "connect-src 'none'" in r.headers['content-security-policy'] and 'no-store' in r.headers['cache-control']
            for path in ('exam.html','chart.html','chart-display.html'):
                url=base+'/apps/exam/'+path
                r=isolated.request.get(url+'?station=1',max_redirects=0);assert r.status==302 and r.headers['location']=='/apps/exam/'
                r=ops.request.get(url+'?station=1',max_redirects=0);assert r.status==403
                r=staff.request.get(url,max_redirects=0);assert r.status==403
                r=isolated.request.get(url+'?station=1&demo=1');assert r.status==200 and "connect-src 'none'" in r.headers['content-security-policy']
            for role in ('customer','store','exam'):
                path=base+'/apps/'+role+'/scan.html'
                r=isolated.request.get(path+'?demo=1');assert r.ok and 'no-store' in r.headers['cache-control']
                assert "connect-src https://cdn.jsdelivr.net https://storage.googleapis.com" in r.headers['content-security-policy']
                assert "form-action 'none'" in r.headers['content-security-policy'] and r.headers['permissions-policy']=='camera=(self), microphone=()'
                if role!='customer':
                    r=isolated.request.get(path,max_redirects=0);assert r.status==302 and r.headers['location']=='/apps/'+role+'/'
                    r=ops.request.get(path,max_redirects=0);assert r.status==403
                    assert staff.request.get(path).ok
            isolated.close()
            inv=post(staff,'/api/identity/invite-customer',{'customerId':cid},201);inv2=post(other,'/api/identity/invite-customer',{'customerId':cid2},201)
            activate(other_customer,inv2);post(other_customer,'/api/identity/customer/login',{'username':inv2['username'],'password':password})
            c=consumer.new_page();c.on('pageerror',lambda e:errors.append(str(e)));r=c.goto(base+'/mobile.html?role=customer');assert r.status==200
            c.get_by_role('button',name='계정',exact=True).click();f=c.locator('form[data-form=activate]');f.locator('input[name=username]').fill(inv['username']);f.locator('input[name=code]').fill(inv['code']);f.locator('input[name=password]').fill(password);f.get_by_role('button',name='계정 활성화').click();c.get_by_text('활성화 완료 · 로그인하세요.').wait_for()
            account_login(c,'customer',inv['username']);c.get_by_role('heading',name=name+'님, 안녕하세요.').wait_for();my_scope=call(consumer,'/api/identity/customer/me')['accountScope'];assert len(my_scope)==64 and my_scope!=call(other_customer,'/api/identity/customer/me')['accountScope']
            # A transient connection failure is not an authentication failure. Keep the in-session view marked stale.
            c.get_by_role('button',name='계정',exact=True).click()
            c.route('**/api/identity/customer/me',lambda route:route.abort())
            c.get_by_role('button',name='새로고침',exact=True).click()
            c.get_by_text('서버 연결이 끊겼습니다. 최근 확인한 기록만 표시하며',exact=False).wait_for()
            c.get_by_role('heading',name='내 계정').wait_for()
            c.unroute('**/api/identity/customer/me')
            c.get_by_role('button',name='새로고침',exact=True).click()
            c.get_by_text('서버 연결이 끊겼습니다. 최근 확인한 기록만 표시하며',exact=False).wait_for(state='hidden')
            c.get_by_role('button',name='홈',exact=True).click()
            c.get_by_role('heading',name=name+'님, 안녕하세요.').wait_for()
            call(consumer,'/api/customers',expected=401);call(other,'/api/optical-visits/'+str(cid),expected=403)
            c.get_by_role('button',name='방문 준비',exact=True).click();c.locator('input[name=age]').fill('28');c.locator('select[name=use]').select_option('far');c.locator('select[name=glasses]').select_option('no');c.locator('input[value=none]').check();c.locator('select[name=riskStatus]').select_option('answered');c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='방문 준비',exact=True).click();assert c.locator('input[name=age]').input_value()=='28' and c.locator('input[value=none]').is_checked();assert c.locator('select[name=use]').input_value()=='far';assert c.locator('select[name=riskStatus]').input_value()=='answered'
            # Server accepts the intake but the response is lost. The screen must retain the exact draft and retry the same ID.
            accepted=[]
            def lost_intake(route):
                res=route.fetch();assert res.ok;accepted.append(res.json()['id']);route.abort()
            c.route('**/api/identity/customer/previsit',lost_intake);c.get_by_role('button',name='문진 보내기').click();c.get_by_role('button',name='미확인 요청의 입력 복원').wait_for();c.unroute('**/api/identity/customer/previsit');assert len(accepted)==1
            c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='방문 준비',exact=True).click();assert c.locator('input[name=age]').input_value()=='28';c.get_by_role('button',name='문진 보내기').click();c.get_by_text('문진 전송 완료',exact=False).wait_for();assert call(consumer,'/api/identity/customer/me')['previsit']['id']==accepted[0];assert c.get_by_role('button',name='임시 입력 지우기').count()==0
            c.get_by_role('button',name='자가측정 기록').click();c.locator('select[name=method]').select_option('device');c.locator('input[name=pdMm]').fill('63.5');c.locator('input[name=faceWidthMm]').fill('140');c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='방문 준비',exact=True).click();c.get_by_role('button',name='자가측정 기록').click();assert c.locator('input[name=pdMm]').input_value()=='63.5';c.get_by_role('button',name='참고 원본 보내기').click();c.get_by_text('자가 참고 원본 전송 완료',exact=False).wait_for()
            me=call(consumer,'/api/identity/customer/me');pre=me['previsit']['id'];evidence=me['selfEvidence'][0]['id'];assert me['selfEvidence'][0]['evidence']['pdMm']==63.5
            date=(datetime.date.today()+datetime.timedelta(days=2)).isoformat()
            c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='예약하기').click();c.get_by_text('연결된 고객 계정의 이름과 연락처를 재사용합니다.').wait_for();assert c.locator('input[name=phone]').count()==0
            c.locator('input[name=date]').fill(date);c.locator('input[name=time]').fill('14:00');c.get_by_role('button',name='시간 정원 확인').click();c.get_by_text('잔여 정원 2명',exact=False).wait_for()
            availability='/api/identity/customer/reservations/availability?date='+date+'&time=14:00'
            assert call(consumer,availability)=={'ok':True,'date':date,'time':'14:00','cap':2,'remaining':2}
            call(consumer,availability+'&store=홍대점',expected=400);call(staff,availability,expected=401);call(consumer,availability.replace('14:00','14:15'),expected=400)
            c.get_by_role('button',name='예약 신청').click();c.get_by_text('예약 접수 #',exact=False).wait_for()
            b=call(consumer,'/api/identity/customer/me')['bookings'][0];assert b['status']=='예약 접수' and b['store']=='성수점' and b['date']==date and b['time']=='14:00',b
            assert call(consumer,availability)['remaining']==1 and call(other_customer,availability)['remaining']==2
            assert any(x['id']==b['id'] and x['customer_id']==cid and x['date']==date and x['name']==name for x in call(staff,'/api/identity/reservations')['bookings'])
            call(consumer,'/api/identity/reservations',expected=401);assert not call(other,'/api/identity/reservations')['bookings'];assert not call(other_customer,'/api/identity/customer/me')['bookings'];post(other_customer,'/api/identity/customer/reservations/cancel',{'id':b['id']},403);post(other,'/api/identity/reservations/check-in',{'id':b['id']},403)
            pro.reload();pro.get_by_role('button',name='예약 확인').click();pro.get_by_text('예약 #'+str(b['id'])+' · 신규 안경',exact=True).wait_for(timeout=15000);pro.get_by_text(name+' · '+date,exact=False).wait_for(timeout=15000)
            empty_date=(datetime.date.today()+datetime.timedelta(days=3)).isoformat()
            assert not call(staff,'/api/identity/reservations?date='+empty_date)['bookings']
            assert any(x['id']==b['id'] for x in call(staff,'/api/identity/reservations?date='+date)['bookings'])
            pro.locator('form[data-form=booking-filter] input[name=date]').wait_for()
            pro.locator('form[data-form=booking-filter] input[name=date]').fill(empty_date);pro.get_by_role('button',name='선택 날짜 조회').click();pro.get_by_text('일정 조회 완료 · '+empty_date,exact=True).wait_for();pro.get_by_text('예약 기록이 없습니다.',exact=True).wait_for()
            pro.locator('form[data-form=booking-filter] input[name=date]').fill(date);pro.get_by_role('button',name='선택 날짜 조회').click();pro.get_by_text('일정 조회 완료 · '+date,exact=True).wait_for();pro.get_by_text('예약 #'+str(b['id'])+' · 신규 안경',exact=True).wait_for()
            pro.get_by_role('button',name='방문 확인').click();pro.get_by_text('방문 확인 완료').wait_for();assert call(consumer,'/api/identity/customer/me')['bookings'][0]['status']=='매장 방문'
            # Capacity and replay: mobile and existing public route share the same reservation table/lock.
            data={'requestId':uid(),'date':date,'time':'15:00','purpose':'픽업'}
            b2=post(consumer,'/api/identity/customer/reservations',data,201)['booking'];assert post(consumer,'/api/identity/customer/reservations',data,201)['booking']['id']==b2['id']
            post(consumer,'/api/identity/customer/reservations',{**data,'purpose':'검안 상담'},409)
            post(consumer,'/api/bookings',{'store':'성수점','date':date,'time':'15:00','name':'Synthetic legacy appointment','phone':'00000000000'},201)
            post(consumer,'/api/identity/customer/reservations',{**data,'requestId':uid()},409)
            assert call(consumer,availability.replace('14:00','15:00'))['remaining']==0
            post(consumer,'/api/identity/customer/reservations/cancel',{'id':b2['id']});post(consumer,'/api/identity/customer/reservations/cancel',{'id':b['id']},409)
            assert call(consumer,availability.replace('14:00','15:00'))['remaining']==1
            assert call(consumer,'/api/bookings?store='+urllib.parse.quote('성수점')+'&date='+date)['slots'][date+' 15:00']==1
            pro.get_by_role('button',name='예약 고객 업무',exact=True).click();pro.get_by_text('고객 자기보고·자가측정 참고 기록',exact=False).wait_for();pro.get_by_text('기기 추정값 · PD 63.5 mm · 얼굴 폭 140 mm',exact=True).wait_for()
            pro.get_by_text('방문 예약 #'+str(b['id']),exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()=='new'
            entry='/api/identity/pro/entry?kind=booking&id='+str(b['id'])+'&customerId='+str(cid);assert call(staff,entry)['record']['id']==b['id'];call(other,entry,expected=403);call(ops,entry,expected=403);call(consumer,entry,expected=401);call(other,entry.replace('customerId='+str(cid),'customerId='+str(cid2)),expected=403)
            pro.get_by_role('button',name='업무 정보 새로고침',exact=True).click();pro.get_by_text('기기 추정값 · PD 63.5 mm · 얼굴 폭 140 mm',exact=True).wait_for()
            visit='/api/optical-visits/'+str(cid);current=call(staff,visit);assert current['previsit']['id']==pre and current['selfEvidence'][0]['id']==evidence and current['visits']==[]
            # Existing BVDepth raw result is a local optical reference. No clinical record or auto-conversion.
            depth={"format":"BV-FIT-2","samples":12,"gapMM":64,"distanceMM":400,"rangeMM":1,"width8MM":138,"width14MM":142,"relief8MM":12,"relief14MM":10,"landmarks":{"temples":140}}
            before_sizes=call(staff,visit+'/eyewear')['sizes'];pro.get_by_role('button',name='TrueDepth 원본 검토',exact=True).click()
            pro.get_by_role('heading',name='TrueDepth 원본 검토',exact=True).wait_for();pro.locator('textarea[name=raw]').fill(json.dumps(depth));pro.get_by_role('button',name='원본 확인',exact=True).click()
            pro.get_by_text('최근 확인 결과 · 붙여넣기',exact=True).wait_for();assert call(staff,visit+'/eyewear')['sizes']==before_sizes
            assert call(staff,visit)['selfEvidence']==current['selfEvidence']
            pro.get_by_role('button',name='기존 안면 측정 열기',exact=True).click();pro.locator('#cust').wait_for();pro.wait_for_function("id=>document.querySelector('#cust')?.value===id",arg=str(cid))
            pro.goto(base+'/mobile.html?role=store&resume=1');pro.get_by_role('heading',name=name+'님').wait_for();pro.get_by_text('방문 예약 #'+str(b['id']),exact=True).wait_for()
            assert pro.get_by_text('최근 확인 결과 · 붙여넣기',exact=True).count()==0
            pro.locator('button[data-action^="open:/exam.html?customer="]').click();pro.locator('#basicCustomer').wait_for();assert pro.locator('#basicCustomer').input_value()==str(cid);pro.once('dialog',lambda d:d.accept());pro.get_by_role('button',name='손님 확인',exact=True).click();pro.get_by_text('손님 앱에서 입력한 문진 · 다시 질문하지 않음').wait_for();assert pro.locator('#i_age').input_value()=='28';assert pro.locator('#i_use').input_value()=='far'
            # Scoped PRO retains its source/customer even when EXAM loads, then opens its own scan.
            pro.goto(base+'/apps/store/?resume=1');pro.get_by_role('heading',name=name+'님').wait_for();pro.get_by_text('방문 예약 #'+str(b['id']),exact=True).wait_for()
            assert pro.evaluate("sessionStorage.getItem('bv-mobile-return-v1')") is None and 'resume=' not in pro.url
            assert pro.locator('#journeyOrder').input_value()=='new'
            pro.get_by_role('button',name='검안실 EXAM 열기',exact=True).click()
            pro.get_by_role('heading',name=name+'님',exact=True).wait_for();assert '/apps/exam/' in pro.url
            pro.get_by_text('기기 추정값 · PD 63.5 mm · 얼굴 폭 140 mm',exact=True).wait_for()
            assert pro.get_by_role('button',name='매장 업무로 돌아가기',exact=True).is_visible()
            preserved=pro.evaluate("sessionStorage.getItem('bv-mobile-return-v1')");assert preserved
            pro.get_by_role('button',name='얼굴 촬영·측정',exact=True).click();pro.locator('#backToApp').wait_for()
            assert '/apps/exam/scan.html?' in pro.url
            pro.locator('#backToApp').click();pro.get_by_role('heading',name=name+'님',exact=True).wait_for()
            assert pro.evaluate("sessionStorage.getItem('bv-mobile-return-v1')")==preserved
            assert pro.evaluate("sessionStorage.getItem('bv-mobile-return-exam-v1')") is None
            pro.get_by_role('button',name='매장 업무로 돌아가기',exact=True).click();pro.get_by_role('heading',name=name+'님',exact=True).wait_for()
            assert '/apps/store/' in pro.url and 'resume=' not in pro.url
            pro.get_by_text('방문 예약 #'+str(b['id']),exact=True).wait_for()
            assert pro.evaluate("sessionStorage.getItem('bv-mobile-return-v1')") is None
            assert pro.locator('#journeyOrder').input_value()=='new'
            # Two independent authenticated PCs: PRO checks in a new same-day synthetic appointment,
            # EXAM only reads the current arrived reservation and opens its exact consented customer.
            today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()
            today_booking=post(consumer,'/api/identity/customer/reservations',{'requestId':uid(),'date':today,'time':'10:00','purpose':'검안 상담'},201)['booking']
            arrival=exam_staff.new_page();arrival.on('pageerror',lambda e:errors.append(str(e)));arrival.goto(base+'/apps/exam/')
            arrival.get_by_text('오늘 방문 확인 고객 · '+today,exact=True).wait_for()
            assert arrival.locator('#stationArrivalStatus').inner_text()=='오늘 방문 확인된 연결 고객이 없습니다.',arrival.locator('body').inner_text()
            arrival_sel='button[data-action="station-arrival:'+str(today_booking['id'])+':'+str(cid)+'"]'
            assert arrival.locator(arrival_sel).count()==0
            desk=staff.new_page();desk.goto(base+'/apps/store/');desk.get_by_role('button',name='예약 확인',exact=True).click()
            desk.locator('form[data-form=booking-filter] input[name=date]').fill(today);desk.get_by_role('button',name='선택 날짜 조회',exact=True).click()
            desk.get_by_text('예약 #'+str(today_booking['id'])+' · 검안 상담',exact=True).wait_for()
            desk.locator('button[data-action="checkin:'+str(today_booking['id'])+'"]').click()
            desk.get_by_text('방문 확인 완료',exact=True).wait_for()
            arrival.get_by_role('button',name='방문 고객 새로고침',exact=True).click()
            arrival.locator(arrival_sel).wait_for()
            assert arrival.locator(arrival_sel).get_by_text(name,exact=True).count()==1
            foreign=other.new_page();foreign.goto(base+'/apps/exam/');foreign.get_by_text('오늘 방문 확인 고객 · '+today,exact=True).wait_for()
            assert foreign.locator('#stationArrivalStatus').inner_text()=='오늘 방문 확인된 연결 고객이 없습니다.',foreign.locator('body').inner_text();assert foreign.locator(arrival_sel).count()==0;foreign.close()
            arrival.locator(arrival_sel).click();arrival.get_by_role('heading',name=name+'님',exact=True).wait_for()
            arrival.get_by_text('방문 예약 #'+str(today_booking['id']),exact=True).wait_for()
            arrival.get_by_text('PD 63.5 mm',exact=False).wait_for()
            arrival.locator('#tabs button[data-action="tab:home"]').click()
            arrival.get_by_role('button',name='방문 고객 새로고침',exact=True).click()
            arrival.get_by_text('오늘 방문 고객 조회를 완료했습니다.',exact=True).wait_for();arrival.locator(arrival_sel).wait_for()
            # An already-rendered row must be rechecked before opening. Closing a visit is not an exam.
            # Today's explicitly checked-in reservation can be bound to the separate handoff request.
            hp='/api/identity/pro/exam-handoffs'
            hr=post(staff,hp,{'action':'send','customerId':cid,'bookingId':today_booking['id']})
            assert hr['bookingId']==today_booking['id']
            assert any(x['id']==hr['requestId'] and x['bookingId']==today_booking['id'] for x in call(exam_staff,hp)['items'])
            post(staff,hp,{'action':'cancel','customerId':cid,'requestId':hr['requestId']})
            assert not any(x['id']==hr['requestId'] for x in call(exam_staff,hp)['items'])
            post(staff,'/api/identity/reservations/complete',{'id':today_booking['id']})
            arrival.locator(arrival_sel).click();arrival.get_by_text('방문 상태 또는 기록 동의가 변경됐습니다.',exact=False).wait_for()
            assert arrival.locator(arrival_sel).count()==0 and arrival.get_by_role('heading',name='검안실',exact=True).is_visible()
            assert call(staff,visit)['visits']==[]
            arrival.close();desk.close()
            # Separate EXAM user/browser: fill the actual wizard using the existing synthetic fixture.
            # No clinical patient data, no real measurement or prescription calculation.
            sess=post(staff,'/api/measure/sessions',{'customer_id':cid,'device':'ipad'},201)['session']['id']
            post(staff,'/api/measure/sessions/'+str(sess)+'/result',{'pd':64,'face_width':140,'ear_depth':110,'method':'manual','confidence':1},201)
            raw=subprocess.check_output(['node','-e',"const F=require('./test/fixtures/basic-exam'); process.stdout.write(JSON.stringify(F.fixture()))"],cwd=ROOT,text=True)
            fixture=json.loads(raw)
            fixture["unaided"]["distanceCm"]=200;fixture["corrected"]["distanceCm"]=200
            exam_ui=exam_staff.new_page();exam_ui.on('pageerror',lambda e:errors.append(str(e)))
            exam_ui.goto(base+'/apps/exam/?role=exam&customer='+str(cid));exam_ui.get_by_role('heading',name=name+'님',exact=True).wait_for()
            def enter_exam(fresh):
                exam_ui.get_by_role('button',name='검안 화면 열기',exact=True).click()
                exam_ui.locator('#basicCustomer').wait_for();assert exam_ui.locator('#basicCustomer').input_value()==str(cid)
                exam_ui.once('dialog',lambda d:d.accept());exam_ui.get_by_role('button',name='손님 확인',exact=True).click()
                exam_ui.locator('#examBinding').get_by_text(name,exact=False).wait_for()
                if fresh:
                    exam_ui.get_by_text('손님 앱에서 입력한 문진 · 다시 질문하지 않음').wait_for()
                    assert exam_ui.locator('#i_age').input_value()=='28' and exam_ui.locator('#i_use').input_value()=='far'
                else:
                    assert exam_ui.locator('#i_mode').input_value()=='re'
                    exam_ui.locator('#i_age').fill(str(fixture['intake']['age']))
                exam_ui.locator('#nextBtn').click()
                for k,v in fixture['unaided'].items():exam_ui.locator('#va_'+k).fill(str(v))
                exam_ui.locator('#nextBtn').click();exam_ui.locator('#objectiveMethod').select_option(fixture['objective']['method'])
                for prefix,group in [('obj','objective'),('subj','subjective')]:
                    for eye,values in fixture[group]['pair'].items():
                        for field,value in values.items():
                            exam_ui.locator('#'+prefix+'_'+eye+'_'+field).fill('' if value is None else str(value))
                    if prefix=='obj':
                        exam_ui.locator('#nextBtn').click()
                    else:
                        for field in ('sphere','jcc','color'):exam_ui.locator('#check_'+field).select_option(fixture['checks'][field])
                        for k,v in fixture['corrected'].items():
                            if k!='distanceCm':exam_ui.locator('#corrected_'+k).fill(str(v))
                        exam_ui.locator('#copyCorrectedDistance').click()
                        assert exam_ui.locator('#corrected_distanceCm').input_value()=='200'
                        if not fresh:exam_ui.locator('#binoScope').select_option('not-indicated')
                exam_ui.locator('#nextBtn').click()
                if fresh:
                    exam_ui.locator('#check_balance').select_option(fixture['checks']['balance'])
                    exam_ui.locator('#b_status').select_option(fixture['binocular']['status'])
                    exam_ui.locator('#nextBtn').click()
                assert exam_ui.locator('#examProgressCount').inner_text()==('현재 6 / 6단계' if fresh else '현재 5 / 5단계')
                assert exam_ui.locator('#examRecordState').inner_text()=='미저장'
                exam_ui.locator('#basicVerify').check()
                assert exam_ui.locator('#basicFinal').is_enabled()
            enter_exam(True)
            # Server accepts the real wizard save but its response is lost. Replay must keep the same ID and record.
            exam_ui.locator('#basicFinal').check()
            accepted_exam=[]
            def lost_exam(route):
                assert route.request.method=='POST'
                payload=route.request.post_data_json
                res=route.fetch();assert res.status==201
                accepted_exam.append((payload,res.json()))
                route.abort()
            exam_ui.route('**'+visit,lost_exam)
            exam_ui.get_by_role('button',name='검안 기록 저장',exact=True).click()
            exam_ui.get_by_text('동일 요청으로만 다시 시도하거나 고객 이력을 확인하세요.',exact=False).wait_for()
            exam_ui.locator('#examRecordState').filter(has_text='저장 결과 재확인 필요').wait_for()
            exam_ui.unroute('**'+visit);assert len(accepted_exam)==1
            with exam_ui.expect_response(lambda r:r.url.endswith(visit) and r.request.method=='POST') as retried:
                exam_ui.get_by_role('button',name='검안 기록 저장',exact=True).click()
            assert retried.value.ok and retried.value.request.post_data_json==accepted_exam[0][0]
            rx=retried.value.json()
            assert rx['receipt']['id']==accepted_exam[0][1]['receipt']['id']
            assert rx['receipt']['exam_id'] and rx['previsit']['consumed'] and rx['visits'][0]['record']['basic']['selfRefs']==[evidence]
            assert len(call(staff,visit)['visits'])==1 and call(consumer,'/api/identity/customer/me')['selfEvidence'][0]['evidence']['pdMm']==63.5
            exam_ui.locator('#examRecordState').filter(has_text='저장 완료 · 최종 도수 반영').wait_for()
            exam_ui.get_by_role('link',name='저장한 고객 검안 기록 확인').click()
            exam_ui.get_by_text('확정 기록 #'+str(rx['receipt']['id']),exact=True).wait_for()
            exact=exam_ui.locator('details[data-exam-visit="'+str(rx['receipt']['id'])+'"]');exact.locator('summary').click()
            exact.get_by_text('SPH -1 D · CYL -0.5 D · AX 90°',exact=True).wait_for()
            # PRO was left on the same customer on a different device/account. Read the saved record, no re-entry.
            pro.get_by_role('button',name='업무 정보 새로고침',exact=True).click()
            pro.locator('section.card').filter(has=pro.get_by_role('heading',name='실제 매장 검안',exact=True)).get_by_text('확정 기록 #'+str(rx['receipt']['id']),exact=True).wait_for()
            exact=pro.locator('details[data-exam-visit="'+str(rx['receipt']['id'])+'"]');exact.locator('summary').click()
            exact.get_by_text('SPH -2 D · CYL 0 D · AX —',exact=True).wait_for()
            assert pro.locator('#journeyOrder').input_value()=='new'
            # A later review-only visit must not promote a new prescription or hide the established final.
            enter_exam(False)
            with exam_ui.expect_response(lambda r:r.url.endswith(visit) and r.request.method=='POST') as review_response:
                exam_ui.get_by_role('button',name='검안 기록 저장',exact=True).click()
            assert review_response.value.status==201
            review_basic=review_response.value.json()['visits'][0]['record']['basic']
            assert review_basic['checks']['balance']=='not-indicated' and review_basic['binocular']['status']=='not-indicated'
            review=review_response.value.json()['receipt'];assert not review['exam_id'] and review['id']!=rx['receipt']['id']
            exam_ui.locator('#examRecordState').filter(has_text='검사 기록 저장 · 기존 도수 유지').wait_for()
            exam_ui.get_by_role('link',name='다음 검사 고객 선택').click()
            exam_ui.get_by_role('heading',name='고객 선택',exact=True).wait_for()
            assert exam_ui.get_by_text('확정 기록 #'+str(rx['receipt']['id']),exact=True).count()==0
            pro.get_by_role('button',name='업무 정보 새로고침',exact=True).click()
            pro.get_by_text('검사 기록 #'+str(review['id'])+' · 미확정',exact=True).wait_for()
            pro.locator('section.card').filter(has=pro.get_by_role('heading',name='실제 매장 검안',exact=True)).get_by_text('확정 기록 #'+str(rx['receipt']['id']),exact=True).wait_for()
            assert pro.locator('details[data-exam-visit="'+str(review['id'])+'"]').count()==0
            assert len(call(staff,visit)['visits'])==2
            assert call(staff,visit)['previousFinal']['pair']==fixture['subjective']['pair']
            call(other,visit,expected=403);call(ops,visit,expected=403);call(consumer,visit,expected=401)
            # Independent PRO desk receives the two EXAM records without an extra search.
            today_exam='/api/identity/pro/exam-today'
            listed=call(staff,today_exam);assert listed['store']=='성수점' and listed['date']==today and not listed['truncated']
            assert [(x['id'],x['exam_id']) for x in listed['items']]==[(review['id'],None),(rx['receipt']['id'],rx['receipt']['exam_id'])],listed
            assert all(set(x)=={'id','customer_id','name','created_at','exam_id'} and x['customer_id']==cid for x in listed['items'])
            assert call(other,today_exam)['items']==[];call(ops,today_exam,expected=403);call(admin,today_exam,expected=403);call(consumer,today_exam,expected=401)
            exam_entry='/api/identity/pro/entry?kind=exam&id='+str(rx['receipt']['id'])+'&customerId='+str(cid)
            assert call(staff,exam_entry)['record']['id']==rx['receipt']['id'];call(other,exam_entry,expected=403)
            call(staff,exam_entry.replace('customerId='+str(cid),'customerId='+str(cid2)),expected=403)
            return_desk=staff.new_page();return_desk.on('pageerror',lambda e:errors.append(str(e)));return_desk.goto(base+'/apps/store/')
            review_sel='button[data-action="pro-exam:'+str(review['id'])+':'+str(cid)+'"]'
            final_sel='button[data-action="pro-exam:'+str(rx['receipt']['id'])+':'+str(cid)+'"]'
            return_desk.locator(review_sel).wait_for();assert '미확정' in return_desk.locator(review_sel).inner_text() and '확정' in return_desk.locator(final_sel).inner_text()
            return_desk.locator(review_sel).click();return_desk.get_by_text('검안 원본 #'+str(review['id']),exact=True).wait_for()
            assert return_desk.locator('#journeyOrder').input_value()=='new' and return_desk.locator('details[data-exam-visit="'+str(review['id'])+'"]').count()==0
            assert return_desk.get_by_text('선택한 검안이 미확정이거나 원본 없음 · 확정 후 가공',exact=False).is_visible()
            assert return_desk.locator('button[data-action^="open:/master-order.html"]').count()==0
            assert return_desk.locator('section.card').filter(has=return_desk.get_by_role('heading',name='실제 매장 검안',exact=True)).get_by_text('검사 기록 #'+str(review['id'])+' · 미확정',exact=True).is_visible()
            return_desk.goto(base+'/apps/store/');return_desk.locator(final_sel).wait_for();return_desk.locator(final_sel).click()
            return_desk.get_by_text('검안 원본 #'+str(rx['receipt']['id']),exact=True).wait_for()
            original=return_desk.locator('details[data-exam-visit="'+str(rx['receipt']['id'])+'"]')
            original.locator('summary').click();original.get_by_text('SPH -2 D · CYL 0 D · AX —',exact=True).wait_for()
            assert return_desk.locator('#journeyOrder').input_value()=='new'
            assert return_desk.locator('button[data-action="open:/master-order.html?customer='+str(cid)+'&visit='+str(rx['receipt']['id'])+'"]').is_visible()
            return_desk.close();exam_ui.close();exam_staff.close()
            order=post(staff,'/api/workorders',{'customer_id':cid,'sku':'CL-M','lens':'단초점'},201)['workorder']
            def assert_progress(status):
                cust=next(x for x in call(consumer,'/api/identity/customer/me')['orders'] if x['id']==order['id'])
                pro_row=next(x for x in call(staff,'/api/identity/pro/workorders')['items'] if x['id']==order['id'])
                assert cust['status']==pro_row['progress']==status and 'rx' not in cust
            # Same authenticated consumer browser, no reload: mobile queries latest shared records when entering a tab.
            c.get_by_role('button',name='홈',exact=True).click();c.get_by_text('가공 지시서 발행',exact=False).wait_for();assert 'rx' not in call(consumer,'/api/identity/customer/me')['orders'][0]
            assert_progress('가공 지시서 발행')
            work_progress='/api/identity/pro/workorder-progress'; movement={'customerId':cid,'orderId':order['id'],'from':'발행','to':'가공 중','confirmed':True}
            post(other,work_progress,movement,403);post(ops,work_progress,movement,403);post(staff,work_progress,{**movement,'confirmed':False},400);post(staff,work_progress,{**movement,'to':'가공 완료'},400)
            assert post(staff,work_progress,movement)['changed'] is True;assert post(staff,work_progress,movement)['changed'] is False
            assert_progress('가공 지시서 발행')
            pro.goto(base+'/apps/store/');pro.get_by_role('button',name='가공 주문',exact=False).click()
            row=pro.locator('[data-order-row="'+str(order['id'])+'"]');row.get_by_text('가공 중',exact=True).first.wait_for()
            pro.locator('#orderQueueFilter').select_option('making');row.locator('input[name=confirmed]').check();row.get_by_role('button',name='가공 완료 기록',exact=True).click()
            pro.locator('#orderQueueFilter').select_option('made');row.get_by_text('가공 완료 · 피팅 확인',exact=True).wait_for();assert_progress('가공 지시서 발행')
            assert next(x for x in call(staff,'/api/identity/pro/workorders')['items'] if x['id']==order['id'])['status']=='가공 완료'

            fitting=post(staff,'/api/fit/result',{'customer_id':cid,'workorder_id':order['id'],'frame':order['frame'],'actual':{'gap':140,'vd':12},'target':{'gap':140,'vd':12}},201)['id']
            assert call(consumer,'/api/identity/customer/me')['orders'][0]['status']=='피팅 기록'
            assert_progress('피팅 기록')
            c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_text('피팅 기록',exact=False).wait_for()
            pair=post(staff,visit+'/eyewear',{'requestId':uid(),'consentId':consent,'reviewed':True,'record':{'kind':'pair','visit':rx['receipt']['id'],'order':order['id'],'fitting':fitting,'sale':None,'care':None,'front':'M','temple':'M','pdR':32,'pdL':32,'hR':20,'hL':20}},201)['saved']
            assert call(consumer,'/api/identity/customer/me')['orders'][0]['status']=='인도 완료';assert call(other_customer,'/api/identity/customer/me')['pairs']==[]
            assert_progress('인도 완료')
            post(staff,work_progress,{**movement,'from':'가공 중','to':'가공 완료'},409)

            c.get_by_role('button',name='기록 새로고침',exact=True).click();c.get_by_text('인도 완료',exact=False).wait_for();c.locator('select[name=issue]').select_option('코 눌림');c.get_by_role('button',name='매장에 착용 상태 보내기').click();c.get_by_text('매장에 착용 상태를 보냈습니다.').wait_for()
            pro.goto(base+'/mobile.html?role=store');pro.get_by_role('button',name='사후관리',exact=True).click();pro.get_by_role('button',name='확인 처리').click();pro.get_by_text('후기를 확인 처리했습니다.').wait_for();assert call(consumer,'/api/identity/customer/me')['feedback'][0]['seen_at'];assert call(other,'/api/identity/feedback')['items']==[]
            pro.get_by_role('button',name='매장',exact=True).click();pro.get_by_role('button',name='가공 주문',exact=False).click();pro.get_by_text(order['frame']+' · '+name,exact=False).wait_for();assert any(x['id']==order['id'] and x['customer_id']==cid for x in call(staff,'/api/identity/pro/workorders')['items']);assert not any(x['id']==order['id'] for x in call(other,'/api/identity/pro/workorders')['items']);pro.locator('button[data-action="choose-order:'+str(cid)+':'+str(order['id'])+'"]').click();pro.get_by_role('heading',name=name+'님').wait_for();assert pro.locator('#journeyOrder').input_value()==str(order['id'])
            # Reopening an existing reservation after delivery must not silently select that old order.
            pro.get_by_role('button',name='매장',exact=True).click();pro.get_by_role('button',name='예약 확인').click();pro.get_by_role('button',name='예약 고객 업무').click();pro.get_by_text('방문 예약 #'+str(b['id']),exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()=='new'
            quote=post(staff,'/api/quotes',{'customer_id':cid,'items':[{'sku':'CL-M','qty':1,'disc':0}]},201)['quote']
            qentry='/api/identity/pro/entry?kind=quote&id='+str(quote['id'])+'&customerId='+str(cid);assert call(staff,qentry)['record']['no']==quote['no'];call(other,qentry,expected=403)
            pro.get_by_role('button',name='매장',exact=True).click();pro.locator('[data-action="tab:desk"]').first.click();pro.locator('[data-action="followup:'+str(cid)+':quote:'+str(quote['id'])+'"]').click();pro.get_by_text('저장된 견적 #'+str(quote['id']),exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()=='new'
            assert pro.locator('button[data-action="open:/master-order.html?customer='+str(cid)+'&quote='+str(quote['id'])+'"]').is_visible()
            # Operations-only role can read inventory, but not customer/clinical data.
            op=ops.new_page();op.goto(base+'/mobile.html?role=store');op.get_by_role('button',name='등록 상품·재고').click();op.get_by_text('재고 0개',exact=False).first.wait_for();call(ops,'/api/optical-visits',expected=403);call(ops,'/api/identity/pro/workorders',expected=403)
            # Customer bookmarks and A/S are real records, not demo state.
            c.get_by_role('button',name='제품',exact=True).click()
            products=call(consumer,'/api/catalog')['catalog'];product=products[0] if isinstance(products,list) else next(iter(products.values()))
            product_card=c.locator('section.card').filter(has=c.get_by_role('heading',name=product['name'],exact=True)).first
            product_card.get_by_role('button',name='관심 상품 저장').click();product_card.get_by_role('button',name='관심 상품 해제').wait_for()
            sku=product['sku'];assert sku in call(consumer,'/api/identity/customer/me')['favorites'];assert call(other_customer,'/api/identity/customer/me')['favorites']==[]
            post(consumer,'/api/identity/customer/favorite',{'sku':sku,'saved':True});assert call(consumer,'/api/identity/customer/me')['favorites'].count(sku)==1
            post(consumer,'/api/identity/customer/favorite',{'sku':'NON-EXISTENT-SKU','saved':True},400)
            c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_role('button',name='A/S 및 상담').click()
            pairid=call(consumer,'/api/identity/customer/me')['pairs'][0]['id']
            c.locator('select[name=pair]').select_option(str(pairid));c.locator('select[name=reason]').select_option('피팅 조정');c.get_by_role('button',name='A/S 접수',exact=True).click();c.get_by_text('A/S 접수 완료 #',exact=False).wait_for()
            cs=call(consumer,'/api/identity/customer/me')['cases'][0];assert cs['status']=='접수' and cs['pair_id']==pairid
            assert any(x['id']==cs['id'] and x['status']=='열림' for x in call(staff,'/api/as')['items'])
            assert call(other_customer,'/api/identity/customer/me')['cases']==[];assert call(other,'/api/identity/care')['cases']==[]
            post(other_customer,'/api/identity/customer/as',{'requestId':uid(),'pair':pairid,'reason':'피팅 조정'},403)
            edit={'id':cs['id'],'stage':'확인','cause':'','action':''}
            post(other,'/api/identity/care/as/progress',edit,403);call(ops,'/api/identity/care',expected=403)
            post(staff,'/api/identity/care/as/progress',{**edit,'stage':'완료','cause':'피팅','action':'조정'},409)
            pro.get_by_role('button',name='사후관리',exact=True).click();pro.get_by_role('button',name='A/S 고객 이력').click();pro.get_by_text('연결된 안경 #'+str(pairid)+' · 주문 #'+str(order['id']),exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()==str(order['id']);pro.get_by_role('button',name='사후관리로 돌아가기').click();pro.get_by_role('button',name='상담 확인').click();pro.get_by_role('button',name='방문 안내').click()
            c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_role('button',name='A/S 및 상담').click();c.get_by_text('피팅 조정 · 방문 안내',exact=True).wait_for()
            close=pro.locator('form[data-form=case-close]');close.locator('select[name=cause]').select_option('피팅');close.locator('input[name=action]').fill('Synthetic adjustment');close.get_by_role('button',name='처리 완료').click();pro.get_by_text('A/S 종결 완료').wait_for()
            finalcase=call(consumer,'/api/identity/customer/me')['cases'][0];assert finalcase['status']=='완료' and 'cause' not in finalcase and 'action' not in finalcase
            assert any(x['id']==cs['id'] and x['status']=='종결' and x['action']=='Synthetic adjustment' for x in call(staff,'/api/as')['items'])
            # An existing OS sale creates seven-day care; mobile response uses that same row.
            sale_date=(datetime.date.today()-datetime.timedelta(days=7)).isoformat()
            post(staff,'/api/sales',{'store':'성수점','date':sale_date,'method':'기타','customerId':cid,'lines':[{'sku':'CL-M','name':'Synthetic frame','cat':'테','qty':1,'amount':1000,'medical':False}]},201)
            careid=call(consumer,'/api/identity/customer/me')['aftercare'][0]['id']
            post(other_customer,'/api/identity/customer/aftercare/respond',{'id':careid,'comfort':'불편','issues':['흘러내림']},403)
            c.reload();c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_role('button',name='A/S 및 상담').click();resp=c.locator('form[data-form=care-response]');resp.locator('select[name=comfort]').select_option('불편');resp.locator('input[value=흘러내림]').check();resp.get_by_role('button',name='착용 확인 보내기').click();c.get_by_text('착용 확인을 매장에 보냈습니다.').wait_for()
            assert any(x['id']==careid and x['source']=='손님 앱' and x['comfort']=='불편' for x in call(staff,'/api/aftercare')['items'])
            pro.reload();pro.get_by_role('button',name='사후관리',exact=True).click();pro.get_by_role('button',name='착용 확인 고객 이력').click();pro.get_by_text('연결된 주문 원본 없음 · 다른 주문을 자동 선택하지 않습니다.',exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()=='new';pro.get_by_role('button',name='사후관리로 돌아가기').click();judge=pro.locator('form[data-form=care-judge]');judge.locator('select[name=judge]').select_option('다시 맞춤');judge.get_by_role('button',name='판별 저장').click();pro.get_by_text('착용 확인 판별 저장 완료').wait_for()
            assert any(x.get('aftercare_id')==careid for x in call(staff,'/api/as')['items'])
            assert any(x['reason']=='매장 A/S 상담' for x in call(consumer,'/api/identity/customer/me')['cases'])
            # Existing customer segmentation and recall log shared with the web OS.
            pro.get_by_role('button',name='매장',exact=True).click();pro.get_by_role('button',name='고객 CRM',exact=False).click()
            crm=pro.locator('section.card').filter(has=pro.get_by_role('heading',name=name,exact=True));crm.get_by_text(sku,exact=False).wait_for()
            crm.locator('select[name=segment]').select_option('재방문');crm.get_by_role('button',name='분류 저장').click();pro.get_by_text('고객 분류 저장 완료').wait_for()
            assert call(staff,'/api/customer?id='+str(cid))['customer']['seg']=='재방문'
            contact=crm.locator('form[data-form=crm-contact]');contact.locator('select[name=reason]').select_option('착용 상태 확인');contact.locator('select[name=how]').select_option('통화');contact.locator('input[name=result]').fill('Synthetic call completed');contact.get_by_role('button',name='연락 기록 저장').click();pro.get_by_text('실제 연락 기록 저장 완료').wait_for()
            assert any(x['id']==cid and x['last_contact'] for x in call(staff,'/api/identity/crm')['customers'])
            assert not any(x['id']==cid for x in call(other,'/api/identity/crm')['customers']);call(ops,'/api/identity/crm',expected=403)
            post(other,'/api/identity/crm/segment',{'customerId':cid,'segment':'단골'},403)
            me=call(consumer,'/api/identity/customer/me');assert me['membership']['points']>=0 and any(x['sku']=='CL-M' for x in me['purchases'])
            assert me['pairs'][0]['sku']=='CL-M' and me['pairs'][0]['front']=='M'
            c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='내 사이즈 추천',exact=False).click();c.get_by_text('상세 치수로 비교 (선택)',exact=True).click();c.locator('form[data-form=shop-match]').wait_for();assert c.locator('input[name=face]').input_value()=='' and c.locator('input[name=temple]').input_value()=='' and c.locator('input[name=pd]').input_value()=='';c.get_by_role('button',name='최근 자가측정값 가져오기').click();assert c.locator('input[name=pd]').input_value()=='63.5' and c.locator('input[name=face]').input_value()=='140';assert c.locator('input[name=temple]').input_value()=='';c.get_by_role('button',name='매장 실측값 가져오기').click();assert c.locator('input[name=pd]').input_value()=='64';assert c.locator('input[name=temple]').input_value()=='';c.locator('input[name=temple]').fill('143');c.get_by_role('button',name='참고 후보 확인').click();c.get_by_text('얼굴 폭 140 mm (매장 실측) · 다리 143 mm · PD 64 mm (매장 실측)',exact=True).wait_for()
            match=post(consumer,'/api/identity/customer/frame-match',{'face':142,'temple':143,'pd':63.5});assert match['reference'] and match['store']=='성수점'
            post(consumer,'/api/identity/customer/frame-match',{'face':142,'temple':143,'pd':63.5,'store':'other'},400)
            pickup_path='/api/identity/customer/pickups'
            req={'requestId':uid(),'date':(datetime.date.today()+datetime.timedelta(days=3)).isoformat(),'items':[{'sku':'CL-M','qty':1}],'pair':pairid}
            pickup=post(consumer,pickup_path,req,201)['pickup'];assert post(consumer,pickup_path,req,201)['pickup']['id']==pickup['id']
            assert pickup['status']=='상담 접수'
            assert any(x['id']==pickup['id'] for x in call(consumer,'/api/identity/customer/me')['pickups'])
            assert any(x['id']==pickup['id'] for x in call(staff,'/api/identity/pickups')['pickups'])
            assert call(other,'/api/identity/pickups')['pickups']==[] and call(other_customer,'/api/identity/customer/me')['pickups']==[]
            post(other_customer,pickup_path,{**req,'requestId':uid()},403)
            post(other_customer,pickup_path+'/cancel',{'id':pickup['id']},403);call(ops,'/api/identity/pickups',expected=403)
            progress='/api/identity/pickups/progress'
            post(staff,'/api/pickups/status',{'id':pickup['id'],'status':'가공 중'},403)
            post(other,progress,{'id':pickup['id'],'status':'상담 확인'},403)
            post(staff,progress,{'id':pickup['id'],'status':'상담 완료'},409)
            ov=call(staff,'/api/identity/pro/overview?date='+sale_date);assert ov['store']=='성수점' and ov['sales']['total']>=1000
            assert any(x['id']==pickup['id'] for x in ov['pickups'])
            assert not any(x['id']==pickup['id'] for x in call(other,'/api/identity/pro/overview?date='+sale_date)['pickups'])
            call(ops,'/api/identity/pro/overview',expected=403);call(staff,'/api/identity/pro/overview?date=2027-02-30',expected=400)
            pro.get_by_role('button',name='매장',exact=True).click()
            pro.locator('[data-action="tab:desk"]').first.click()
            pro.get_by_role('heading',name='접객 데스크').wait_for()
            pro.get_by_role('button',name='상담 확인',exact=True).wait_for()
            pro.locator('form[data-form=pro-date] input[name=date]').fill(date);pro.locator('form[data-form=pro-date] button[type=submit]').click()
            pro.get_by_text('예약 #'+str(b['id'])+' · 신규 안경',exact=True).wait_for()
            pentry='/api/identity/pro/entry?kind=pickup&id='+str(pickup['id'])+'&customerId='+str(cid);assert call(staff,pentry)['record']['mobile_pair_id']==pairid;call(other,pentry,expected=403)
            pro.locator('[data-action="followup:'+str(cid)+':pickup:'+str(pickup['id'])+'"]').click();pro.get_by_text('상품 상담 #'+str(pickup['id']),exact=True).wait_for();assert pro.locator('#journeyOrder').input_value()==str(order['id']);pro.get_by_text('원본 안경 #'+str(pairid)+' · 주문 #'+str(order['id'])+'만 연결했습니다.',exact=True).wait_for();pro.get_by_role('button',name='접객 목록으로 돌아가기').click()
            pro.get_by_role('button',name='상담 확인',exact=True).click();pro.get_by_text('상품 상담 확인 처리 완료').wait_for()
            assert call(consumer,'/api/identity/customer/me')['pickups'][0]['status']=='상담 확인'
            pro.get_by_role('button',name='상담 완료',exact=True).click();pro.get_by_text('상품 상담 완료 처리 완료').wait_for()
            assert call(consumer,'/api/identity/customer/me')['pickups'][0]['status']=='상담 완료'
            post(consumer,pickup_path+'/cancel',{'id':pickup['id']},409)
            assert len(call(consumer,'/api/identity/customer/me')['orders'])==1
            complete_visit='/api/identity/reservations/complete'
            post(other,complete_visit,{'id':b['id']},403);post(ops,complete_visit,{'id':b['id']},403);post(consumer,complete_visit,{'id':b['id']},401)
            post(staff,complete_visit,{'id':b2['id']},409)
            pro.once('dialog',lambda d:d.accept());pro.locator('[data-action="complete-booking:'+str(b['id'])+'"]').click();pro.get_by_text('방문 일정 완료 기록',exact=True).wait_for()
            assert post(staff,complete_visit,{'id':b['id']})['booking']['status']=='방문 완료'
            complete_profile=call(consumer,'/api/identity/customer/me');assert any(x['id']==b['id'] and x['status']=='방문 완료' for x in complete_profile['bookings']);assert len(complete_profile['orders'])==1
            # Quote source, real registered combination, confirmed visit and consent stay linked.
            master='/api/frame-master'
            reg={'expected':0,'enabled':True,'family':'SYN-QUOTE','size':'M','source':'manual','reference':'Synthetic CI fixture','material':'아세테이트'}
            post(admin,master+'/front',{**reg,'code':'SYN-Q-F','label':'Synthetic front','A':48,'B':40,'DBL':20,'ED':52,'frontWidth':140,'hingeGap':134,'faceForm':0,'pad':'고정형'},201)
            post(admin,master+'/temple',{**reg,'code':'SYN-Q-T','label':'Synthetic temple','length':140,'shape':'곧음'},201)
            post(admin,master+'/combination',{'code':'BV-SYN-Q','expected':0,'enabled':True,'label':'Synthetic combination','brand':'Synthetic','model':'Q','line':'대중','front':{'code':'SYN-Q-F','rev':1},'temple':{'code':'SYN-Q-T','rev':1}},201)
            master_customer=master+'/customer/'+str(cid)
            assert any(q['id']==quote['id'] and q['frames'][0]['sku']=='CL-M' for q in call(staff,master_customer)['quotes'])
            call(other,master_customer,expected=403);call(ops,master_customer,expected=403)
            quote_page=staff.new_page();quote_page.on('pageerror',lambda e:errors.append(str(e)))
            quote_page.goto(base+'/master-order.html?customer='+str(cid)+'&quote='+str(quote['id']))
            quote_page.locator('#sourceQuote').wait_for();assert quote_page.locator('#sourceQuote').input_value()==str(quote['id'])+':0'
            quote_page.locator('#product').select_option('BV-SYN-Q@1');quote_page.locator('#quoteDetail').filter(has_text='코드 상이').wait_for()
            body={'consentId':consent,'visit':rx['receipt']['id'],'product':{'code':'BV-SYN-Q','rev':1},'lens':'Synthetic lens','pdR':32,'pdL':32,'hR':20,'hL':20,'reviewed':True,'sourceQuote':{'id':quote['id'],'line':0,'reviewed':True}}
            post(staff,master_customer+'/workorder',{**body,'requestId':uid(),'sourceQuote':{**body['sourceQuote'],'reviewed':False}},400)
            post(staff,master_customer+'/workorder',{**body,'requestId':uid(),'sourceQuote':{**body['sourceQuote'],'id':2147483647}},409)
            for key,val in [('lens','Synthetic lens'),('pdR','32'),('pdL','32'),('hR','20'),('hL','20')]:quote_page.locator('#'+key).fill(val)
            quote_page.locator('#reviewed').check();quote_page.locator('#quoteReviewed').check()
            quote_page.locator('#make').click();quote_page.locator('#workStatus').filter(has_text='저장 완료').wait_for()
            quote_page.locator('#previewSpec').filter(has_text=quote['no']).wait_for()
            linked=next(o for o in call(staff,master_customer)['orders'] if o['calc'].get('master',{}).get('sourceQuote',{}).get('id')==quote['id'])
            assert linked['calc']['master']['visit']==rx['receipt']['id'] and linked['calc']['master']['sourceQuote']['sku']=='CL-M' and linked['calc']['master']['sourceQuote']['matchedByCode'] is False
            assert call(staff,'/api/quotes/'+str(quote['id']))['quote']['status']==quote['status']
            post(staff,master_customer+'/workorder',{**body,'requestId':uid()},409)
            # The reverse path is explicit: return from the saved quote to only its connected order, then refresh.
            member=call(consumer,'/api/identity/customer/me');linked_order=next(o for o in member['orders'] if o['id']==linked['id']);assert linked_order['quoteRef']=={'id':quote['id'],'no':quote['no']} and linked_order['displayStatus']=='상품·가공 검토 중' and linked_order['status']=='가공 지시서 발행'
            assert not any(k in linked_order for k in ['rx','calc','work_status','visit','request','customer_id']);assert next(o for o in member['orders'] if o['id']==order['id'])['quoteRef'] is None
            pro_link=next(o for o in call(staff,'/api/identity/pro/workorders')['items'] if o['id']==linked['id']);assert pro_link['quoteRef']==linked_order['quoteRef'] and pro_link['displayStatus']==linked_order['displayStatus'];assert not any(o.get('quoteRef')==linked_order['quoteRef'] for o in call(other,'/api/identity/pro/workorders')['items'])
            quote_desk=staff.new_page();quote_desk.on('pageerror',lambda e:errors.append(str(e)));quote_desk.goto(base+'/apps/store/');quote_desk.locator('button.tile[data-action="tab:desk"]').click();quote_desk.locator('[data-action="followup:'+str(cid)+':quote:'+str(quote['id'])+'"]').click()
            quote_desk.get_by_text('해당 견적에 실제 연결된 가공 기록 1건입니다.',exact=False).wait_for();assert quote_desk.locator('#journeyOrder').input_value()=='new';quote_desk.locator('[data-action="quote-order:'+str(linked['id'])+'"]').click();quote_desk.wait_for_function('(id)=>document.querySelector("#journeyOrder")?.value===id',arg=str(linked['id']))
            quote_desk.get_by_role('button',name='업무 정보 새로고침',exact=True).click();quote_desk.wait_for_function('(id)=>document.querySelector("#journeyOrder")?.value===id',arg=str(linked['id']));quote_desk.close()
            for before,after,shown in [('검토용','가공 중','가공 중'),('가공 중','가공 완료','가공 완료 · 피팅 대기')]:
                post(staff,work_progress,{'customerId':cid,'orderId':linked['id'],'from':before,'to':after,'confirmed':True});current=next(o for o in call(consumer,'/api/identity/customer/me')['orders'] if o['id']==linked['id']);assert current['displayStatus']==shown and current['status']=='가공 지시서 발행'
            quote_consumer=consumer.new_page();quote_consumer.on('pageerror',lambda e:errors.append(str(e)));quote_consumer.goto(base+'/apps/customer/');quote_consumer.get_by_role('button',name='견적 계산기',exact=False).click();shown=quote_consumer.locator('section.card').filter(has=quote_consumer.get_by_role('heading',name='매장에서 받은 견적',exact=True));shown.get_by_text('연결 안경 #'+str(linked['id']),exact=True).wait_for();shown.get_by_text('가공 완료 · 피팅 대기',exact=False).wait_for();quote_consumer.close()
            quote_page.close()
            pro.get_by_role('button',name='고객',exact=True).click();pro.get_by_role('button',name=name,exact=False).click();pro.get_by_role('heading',name=name+'님').wait_for()
            stale_desk=staff.new_page();stale_desk.goto(base+'/apps/store/');stale_desk.locator(final_sel).wait_for()
            post(staff,'/api/consent',{'customer_id':cid,'required':False,'marketing':False},201);call(consumer,'/api/identity/customer/me',expected=409);call(consumer,availability,expected=409);call(staff,visit,expected=409);call(staff,entry,expected=409);call(staff,qentry,expected=409);call(staff,pentry,expected=409);post(staff,complete_visit,{'id':b['id']},409);assert not any(x['customer_id']==cid for x in call(staff,'/api/identity/reservations')['bookings'])
            pro.get_by_role('button',name='업무 정보 새로고침',exact=True).click();pro.get_by_role('heading',name='고객 업무',exact=True).wait_for();assert pro.get_by_role('heading',name=name+'님').count()==0;assert pro.get_by_text('PD 63.5 mm',exact=False).count()==0;pro.get_by_role('button',name='고객 선택',exact=True).wait_for()
            pro.route('**/api/me',lambda route:route.abort());pro.get_by_role('button',name='계정',exact=True).click();pro.get_by_role('button',name='새로고침',exact=True).click();pro.get_by_text('매장 권한 확인에 실패했습니다.',exact=False).wait_for();pro.get_by_role('heading',name='로그인',exact=True,level=1).wait_for();pro.unroute('**/api/me')
            c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_text('매장에서 발급한 계정으로 로그인하세요.',exact=True).wait_for();assert c.get_by_text('인도 완료',exact=False).count()==0
            assert not any(x['customer_id']==cid for x in call(staff,today_exam)['items']);call(staff,exam_entry,expected=409)
            stale_desk.locator(final_sel).click();stale_desk.get_by_text('검안 원본 또는 동의가 변경됐습니다.',exact=False).wait_for();assert stale_desk.locator(final_sel).count()==0;stale_desk.close()
            assert not any(x['id']==cid for x in call(staff,pro_list)['customers']);assert any(x['id']==cid for x in call(staff,'/api/optical-visits')['customers'])
            assert not any(x['customer_id']==cid for x in call(staff,'/api/identity/pro/workorders')['items']);assert not any(x['customer_id']==cid for x in call(staff,'/api/identity/care')['cases']);assert not any(x['id']==cid for x in call(staff,'/api/identity/crm')['customers'])
            # Consent must be revalidated even while a local reference screen is open.
            pro2=other.new_page();pro2.goto(base+'/mobile.html?role=store');pro2.get_by_role('heading',name='오늘의 매장').wait_for();pro2.get_by_role('button',name='고객',exact=True).click()
            pro2.get_by_role('button',name='Other Synthetic Mobile Customer',exact=False).click();pro2.get_by_role('button',name='TrueDepth 원본 검토',exact=True).click()
            pro2.locator('textarea[name=raw]').fill(json.dumps(depth));pro2.get_by_role('button',name='원본 확인',exact=True).click();pro2.get_by_text('최근 확인 결과 · 붙여넣기',exact=True).wait_for()
            post(other,'/api/consent',{'customer_id':cid2,'required':False,'marketing':False},201)
            pro2.locator('textarea[name=raw]').fill(json.dumps(depth));pro2.get_by_role('button',name='원본 확인',exact=True).click();pro2.get_by_text('고객과 기록 동의를 다시 확인하세요.',exact=True).wait_for()
            assert pro2.get_by_text('최근 확인 결과 · 붙여넣기',exact=True).count()==0
            # New walk-in on PRO, with atomic explicit consent, and immediate selection.
            register='/api/identity/pro/register'
            policy=call(staff,register);assert policy['store']=='성수점'
            call(ops,register,expected=403);call(consumer,register,expected=401)
            fresh={'name':'Synthetic Walk-In Customer','phone':'010-0000-9712','required':True,'marketing':False,'version':policy['version']}
            post(staff,register,{**fresh,'required':False},400);post(staff,register,{**fresh,'version':'stale'},409)
            assert sql("SELECT count(*) FROM customers WHERE name='Synthetic Walk-In Customer'")=='0'
            new_pro=staff.new_page();new_pro.on('pageerror',lambda e:errors.append(str(e)));new_pro.goto(base+'/apps/store/')
            new_pro.get_by_role('button',name='신규 고객 등록',exact=True).click()
            rf=new_pro.locator('form[data-form=pro-register]');rf.locator('input[name=name]').fill(fresh['name']);rf.locator('input[name=phone]').fill(fresh['phone']);rf.locator('input[name=required]').check()
            rf.get_by_role('button',name='등록하고 고객 업무 시작',exact=True).click()
            new_pro.get_by_role('heading',name=fresh['name']+'님',exact=True).wait_for()
            new_cid=next(x['id'] for x in call(staff,pro_list)['customers'] if x['name']==fresh['name'])
            assert sql('SELECT required::text||\':\'||marketing::text FROM consents WHERE customer_id='+str(new_cid))=='true:false'
            assert call(staff,'/api/optical-visits/'+str(new_cid))['customer']['id']==new_cid
            post(staff,register,fresh,409);assert sql("SELECT count(*) FROM customers WHERE name='Synthetic Walk-In Customer'")=='1'
            assert not any(x['id']==new_cid for x in call(other,pro_list)['customers'])
            frame_path='/api/identity/pro/frame-match'; frame={'customerId':new_cid,'face':142,'temple':143,'pd':63.5}
            matched=post(staff,frame_path,frame);assert matched['reference'] and matched['customerId']==new_cid and matched['store']=='성수점'
            post(other,frame_path,frame,403);post(ops,frame_path,frame,403);post(staff,frame_path,{**frame,'store':'other'},400)
            new_pro.locator('form[data-form="pro-frame-match"] input[name="face"]').fill('142');new_pro.locator('form[data-form="pro-frame-match"] input[name="temple"]').fill('143');new_pro.locator('form[data-form="pro-frame-match"] input[name="pd"]').fill('63.5')
            new_pro.locator('form[data-form="pro-frame-match"] button[type=submit]').click();new_pro.locator('#proMatchResult').get_by_text('F2 × T2',exact=False).wait_for()
            # Search at the front desk, then explicit one-click handoff (not a clinical visit).
            new_pro.get_by_role('button',name='매장',exact=True).click()
            new_pro.locator('#customerSearch').fill('9712')
            new_pro.locator('#customerList button[data-action="choose:'+str(new_cid)+'"]').click()
            new_pro.get_by_role('heading',name=fresh['name']+'님',exact=True).wait_for()
            handoff='/api/identity/pro/exam-handoffs'
            assert not call(staff,handoff)['items']
            call(consumer,handoff,expected=401);call(ops,handoff,expected=403)
            handoff_exam=browser.new_context(viewport={'width':1280,'height':900});login_staff(handoff_exam,'mobile-exam')
            new_exam=handoff_exam.new_page();new_exam.on('pageerror',lambda e:errors.append(str(e)));new_exam.goto(base+'/apps/exam/')
            new_exam.locator('#handoffQueue').get_by_text('검안 대기 요청이 없습니다.',exact=True).wait_for()
            new_pro.get_by_role('button',name='검안실로 전달',exact=True).click()
            new_pro.get_by_text('검안실에 전달했습니다.',exact=True).wait_for()
            h=next(x for x in call(handoff_exam,handoff)['items'] if x['customerId']==new_cid)
            assert h['status']=='waiting' and h['bookingId'] is None
            # Duplicate requests do not create extra queue items; other stores cannot access.
            dup=post(staff,handoff,{'action':'send','customerId':new_cid,'bookingId':None})
            assert dup['requestId']==h['id'] and dup['changed'] is False
            assert not call(other,handoff)['items']
            post(other,handoff,{'action':'receive','customerId':new_cid,'requestId':h['id']},403)
            post(ops,handoff,{'action':'receive','customerId':new_cid,'requestId':h['id']},403)
            new_exam.get_by_role('button',name='검안 전달 목록 새로고침',exact=True).click()
            new_exam.locator('button[data-action="handoff-receive:'+str(h['id'])+':'+str(new_cid)+'"]').click()
            new_exam.get_by_role('heading',name=fresh['name']+'님',exact=True).wait_for()
            assert call(staff,'/api/optical-visits/'+str(new_cid))['visits']==[]
            assert next(x for x in call(staff,handoff)['items'] if x['id']==h['id'])['status']=='received'
            post(staff,handoff,{'action':'receive','customerId':new_cid,'requestId':h['id']},409)
            # Revoked customers cannot enter the queue. A cancelled request is tested with a fresh second customer.
            post(staff,handoff,{'action':'send','customerId':cid,'bookingId':None},409)
            cancel_cid=post(staff,register,{**fresh,'name':'Synthetic Cancel Handoff','phone':'010-0000-9713'},201)['customerId']
            h2=post(staff,handoff,{'action':'send','customerId':cancel_cid,'bookingId':None})
            post(staff,handoff,{'action':'cancel','customerId':cancel_cid,'requestId':h2['requestId']})
            assert not any(x['id']==h2['requestId'] for x in call(staff,handoff)['items'])
            post(handoff_exam,handoff,{'action':'receive','customerId':cancel_cid,'requestId':h2['requestId']},409)
            # Independent EXAM may still discover a newly registered customer outside the request queue.
            new_exam.goto(base+'/apps/exam/')
            new_exam.get_by_role('heading',name='오늘 신규 등록 고객',exact=True).wait_for()
            new_exam.locator('button[data-action="choose:'+str(new_cid)+'"]').click()
            new_exam.get_by_role('heading',name=fresh['name']+'님',exact=True).wait_for()
            # Photo reference is a numeric-only, customer/consent-scoped record shared by two staff sessions.
            face_path='/api/identity/pro/face-reference'
            face_rec={'format':'BV-FACE-REF-1','widthMm':141.2,'method':'ruler','basis':'marked','pdMm':None,'leftMm':None,'rightMm':None}
            face_payload={'customerId':new_cid,'requestId':uid(),'record':face_rec}
            assert call(staff,face_path+'?customerId='+str(new_cid))['reference'] is None
            face_saved=post(staff,face_path,face_payload)
            assert face_saved['reference']['record']==face_rec
            assert post(staff,face_path,face_payload)['replay'] is True
            assert call(handoff_exam,face_path+'?customerId='+str(new_cid))['reference']['record']==face_rec
            post(other,face_path,face_payload,403)
            post(ops,face_path,face_payload,403)
            post(staff,face_path,{**face_payload,'record':{**face_rec,'widthMm':142}},409)
            post(staff,face_path,{**face_payload,'requestId':uid(),'record':{**face_rec,'photo':'invalid'}},400)
            assert call(staff,'/api/optical-visits/'+str(new_cid))['visits']==[]
            new_exam.get_by_role('button',name='검안 기록 새로고침',exact=True).click()
            new_exam.get_by_text('141.2 mm',exact=True).wait_for()
            # Optional ruler-only front details are separate from optical records, and shared with PRO.
            face_v2={**face_rec,'format':'BV-FACE-REF-2','leftMm':82.4,'rightMm':88.2,'imageLeftMm':69.1,'imageRightMm':72.1,'noseWidthMm':23.5}
            v2_payload={'customerId':new_cid,'requestId':uid(),'record':face_v2}
            post(staff,face_path,{**v2_payload,'record':{**face_v2,'method':'iris'}},400)
            post(staff,face_path,{**v2_payload,'record':{**face_v2,'imageRightMm':None}},400)
            assert post(staff,face_path,v2_payload)['reference']['record']==face_v2
            assert call(handoff_exam,face_path+'?customerId='+str(new_cid))['reference']['record']==face_v2
            assert post(staff,face_path,v2_payload)['replay'] is True
            post(other,face_path,v2_payload,403)
            assert call(staff,'/api/optical-visits/'+str(new_cid))['visits']==[]
            new_exam.get_by_role('button',name='검안 기록 새로고침',exact=True).click()
            new_exam.get_by_text('23.5 mm',exact=True).wait_for()
            new_pro.get_by_role('button',name='업무 정보 새로고침',exact=True).click()
            new_pro.get_by_text('23.5 mm',exact=True).wait_for()
            new_pro.get_by_role('button',name='공통 사진 참고값으로 후보 준비',exact=True).click()
            pform=new_pro.locator('form[data-form="pro-frame-match"]')
            assert pform.locator('input[name="face"]').input_value()=='141.2'
            assert pform.locator('input[name="temple"]').input_value()==''
            assert pform.locator('input[name="pd"]').input_value()==''
            pform.locator('input[name="temple"]').fill('143');pform.locator('input[name="pd"]').fill('63.5')
            pform.locator('button[type=submit]').click();new_pro.locator('#proMatchResult').get_by_text('F2 × T2',exact=False).wait_for()
            new_exam.close();handoff_exam.close();new_pro.close()
            assert not errors, errors
            browser.close()
        # In a disposable database only: an incorrect marker must invalidate the proof even after startup.
        def set_marker(value):
            subprocess.run(['psql', db, '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE bv_pilot_environment SET instance_id='"+value+"' WHERE singleton=true"],check=True,capture_output=True)
        set_marker(uid())
        try:
            try:
                proof()
                raise AssertionError('Proof accepted a mismatched database marker')
            except urllib.error.HTTPError as e:
                assert e.code==503 and json.load(e)=={'ok':False}
        finally:
            set_marker(env['PILOT_INSTANCE_ID'])
        assert proof()==expected_proof
        # Re-deploy after existing customer records: verification only; no initialization or overwrite.
        prepare()
        print('mobile LIVE: strict isolated PostgreSQL: reservations, intake/self evidence, exam, production, fitting/delivery/feedback, favorites, OS A/S and aftercare, CRM and consent-scoped browser journeys passed')
    except Exception:
        logs.seek(0); print(logs.read().decode('utf-8','replace')[-2500:]); raise
    finally:
        server.terminate()
        try: server.wait(timeout=10)
        except subprocess.TimeoutExpired: server.kill();server.wait()

