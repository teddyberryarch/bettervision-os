"""Real mobile UI + strict pilot OS + disposable PostgreSQL. Synthetic data only."""
import datetime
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
subprocess.run(['node','scripts/pilot-db.js','init'],cwd=ROOT,env=env,check=True,capture_output=True)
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
            staff=browser.new_context(viewport={'width':1024,'height':768});other=browser.new_context();consumer=browser.new_context(viewport={'width':390,'height':844});other_customer=browser.new_context();ops=browser.new_context(viewport={'width':390,'height':844})
            for ctx,name,store,perm in [(staff,'mobile-optical','성수점','optical'),(other,'mobile-other','홍대점','optical'),(ops,'mobile-ops','성수점','operations')]:
                inv=post(admin,'/api/identity/staff/invite',{'username':name,'role':'store','permission':perm,'store':store},201);activate(ctx,inv)
            errors=[]
            pro=staff.new_page();pro.on('pageerror',lambda e: errors.append(str(e)));account_login(pro,'store','mobile-optical');pro.get_by_role('heading',name='오늘의 매장').wait_for()
            login_staff(other,'mobile-other');login_staff(ops,'mobile-ops')
            name='Synthetic Mobile Customer'
            cid=post(staff,'/api/customers',{'name':name,'phone':'00000000000'},201)['id']
            consent=post(staff,'/api/consent',{'customer_id':cid,'required':True,'marketing':False},201)['consent']['id']
            cid2=post(other,'/api/customers',{'name':'Other Synthetic Mobile Customer','phone':'00000000000'},201)['id']
            post(other,'/api/consent',{'customer_id':cid2,'required':True,'marketing':False},201)
            inv=post(staff,'/api/identity/invite-customer',{'customerId':cid},201);inv2=post(other,'/api/identity/invite-customer',{'customerId':cid2},201)
            activate(other_customer,inv2);post(other_customer,'/api/identity/customer/login',{'username':inv2['username'],'password':password})
            c=consumer.new_page();c.on('pageerror',lambda e:errors.append(str(e)));r=c.goto(base+'/mobile.html?role=customer');assert r.status==200
            c.get_by_role('button',name='계정',exact=True).click();f=c.locator('form[data-form=activate]');f.locator('input[name=username]').fill(inv['username']);f.locator('input[name=code]').fill(inv['code']);f.locator('input[name=password]').fill(password);f.get_by_role('button',name='계정 활성화').click();c.get_by_text('활성화 완료 · 로그인하세요.').wait_for()
            account_login(c,'customer',inv['username']);c.get_by_role('heading',name=name+'님, 안녕하세요.').wait_for()
            call(consumer,'/api/customers',expected=401);call(other,'/api/optical-visits/'+str(cid),expected=403)
            c.get_by_role('button',name='방문 준비',exact=True).click();c.locator('input[name=age]').fill('28');c.locator('select[name=use]').select_option('far');c.locator('select[name=glasses]').select_option('no');c.locator('input[value=none]').check();c.locator('select[name=riskStatus]').select_option('answered');c.get_by_role('button',name='문진 보내기').click();c.get_by_text('문진 전송 완료',exact=False).wait_for()
            c.get_by_role('button',name='자가측정 기록').click();c.locator('select[name=method]').select_option('device');c.locator('input[name=pdMm]').fill('63.5');c.locator('input[name=faceWidthMm]').fill('140');c.get_by_role('button',name='참고 원본 보내기').click();c.get_by_text('자가 참고 원본 전송 완료',exact=False).wait_for()
            me=call(consumer,'/api/identity/customer/me');pre=me['previsit']['id'];evidence=me['selfEvidence'][0]['id'];assert me['selfEvidence'][0]['evidence']['pdMm']==63.5
            date=(datetime.date.today()+datetime.timedelta(days=2)).isoformat()
            c.get_by_role('button',name='홈',exact=True).click();c.get_by_role('button',name='예약하기').click();c.get_by_text('연결된 고객 계정의 이름과 연락처를 재사용합니다.').wait_for();assert c.locator('input[name=phone]').count()==0
            c.locator('input[name=date]').fill(date);c.locator('input[name=time]').fill('14:00');c.get_by_role('button',name='예약 신청').click();c.get_by_text('예약 접수 #',exact=False).wait_for()
            b=call(consumer,'/api/identity/customer/me')['bookings'][0];assert b['status']=='예약 접수' and b['store']=='성수점' and b['date']==date and b['time']=='14:00',b
            assert any(x['id']==b['id'] and x['customer_id']==cid and x['date']==date and x['name']==name for x in call(staff,'/api/identity/reservations')['bookings'])
            call(consumer,'/api/identity/reservations',expected=401);assert not call(other,'/api/identity/reservations')['bookings'];assert not call(other_customer,'/api/identity/customer/me')['bookings'];post(other_customer,'/api/identity/customer/reservations/cancel',{'id':b['id']},403);post(other,'/api/identity/reservations/check-in',{'id':b['id']},403)
            pro.reload();pro.get_by_role('button',name='예약 확인').click();pro.get_by_text('예약 #'+str(b['id'])+' · 신규 안경',exact=True).wait_for(timeout=15000);pro.get_by_text(name+' · '+date,exact=False).wait_for(timeout=15000);pro.get_by_role('button',name='방문 확인').click();pro.get_by_text('방문 확인 완료').wait_for();assert call(consumer,'/api/identity/customer/me')['bookings'][0]['status']=='매장 방문'
            # Capacity and replay: mobile and existing public route share the same reservation table/lock.
            data={'requestId':uid(),'date':date,'time':'15:00','purpose':'픽업'}
            b2=post(consumer,'/api/identity/customer/reservations',data,201)['booking'];assert post(consumer,'/api/identity/customer/reservations',data,201)['booking']['id']==b2['id']
            post(consumer,'/api/identity/customer/reservations',{**data,'purpose':'검안 상담'},409)
            post(consumer,'/api/bookings',{'store':'성수점','date':date,'time':'15:00','name':'Synthetic legacy appointment','phone':'00000000000'},201)
            post(consumer,'/api/identity/customer/reservations',{**data,'requestId':uid()},409)
            post(consumer,'/api/identity/customer/reservations/cancel',{'id':b2['id']});post(consumer,'/api/identity/customer/reservations/cancel',{'id':b['id']},409)
            assert call(consumer,'/api/bookings?store='+urllib.parse.quote('성수점')+'&date='+date)['slots'][date+' 15:00']==1
            pro.get_by_role('button',name='고객 선택',exact=True).click();pro.get_by_role('button',name=name,exact=False).click();pro.get_by_text('고객 자기보고·자가측정 참고 기록',exact=False).wait_for();pro.get_by_text('PD 63.5 mm',exact=False).wait_for()
            visit='/api/optical-visits/'+str(cid);current=call(staff,visit);assert current['previsit']['id']==pre and current['selfEvidence'][0]['id']==evidence and current['visits']==[]
            pro.locator('button[data-action^="open:/exam.html?customer="]').click();pro.locator('#basicCustomer').wait_for();assert pro.locator('#basicCustomer').input_value()==str(cid);pro.once('dialog',lambda d:d.accept());pro.get_by_role('button',name='손님 확인',exact=True).click();pro.get_by_text('손님 앱에서 입력한 문진 · 다시 질문하지 않음').wait_for();assert pro.locator('#i_age').input_value()=='28';assert pro.locator('#i_use').input_value()=='far'
            # Use the OS's existing synthetic professional fixture, not a fabricated clinical algorithm.
            sess=post(staff,'/api/measure/sessions',{'customer_id':cid,'device':'ipad'},201)['session']['id']
            post(staff,'/api/measure/sessions/'+str(sess)+'/result',{'pd':64,'face_width':140,'ear_depth':110,'method':'manual','confidence':1},201)
            raw=subprocess.check_output(['node','-e',"const B=require('./public/assets/basic-exam-core'),F=require('./test/fixtures/basic-exam'); const b=B.normalize({...F.fixture(),intakeRef:Number(process.argv[1]),selfRefs:[Number(process.argv[2])]});process.stdout.write(JSON.stringify(F.record(b)))",str(pre),str(evidence)],cwd=ROOT,text=True)
            rx=post(staff,visit,{'requestId':uid(),'consentId':consent,'reviewed':True,'record':json.loads(raw)},201);assert rx['previsit']['consumed'] and rx['visits'][0]['record']['basic']['selfRefs']==[evidence]
            assert call(consumer,'/api/identity/customer/me')['selfEvidence'][0]['evidence']['pdMm']==63.5
            order=post(staff,'/api/workorders',{'customer_id':cid,'sku':'CL-M','lens':'단초점'},201)['workorder']
            c.reload();c.get_by_text('가공 지시서 발행',exact=False).wait_for();assert 'rx' not in call(consumer,'/api/identity/customer/me')['orders'][0]
            fitting=post(staff,'/api/fit/result',{'customer_id':cid,'workorder_id':order['id'],'frame':order['frame'],'actual':{'gap':140,'vd':12},'target':{'gap':140,'vd':12}},201)['id']
            assert call(consumer,'/api/identity/customer/me')['orders'][0]['status']=='피팅 기록'
            pair=post(staff,visit+'/eyewear',{'requestId':uid(),'consentId':consent,'reviewed':True,'record':{'kind':'pair','visit':rx['receipt']['id'],'order':order['id'],'fitting':fitting,'sale':None,'care':None,'front':'M','temple':'M','pdR':32,'pdL':32,'hR':20,'hL':20}},201)['saved']
            assert call(consumer,'/api/identity/customer/me')['orders'][0]['status']=='인도 완료';assert call(other_customer,'/api/identity/customer/me')['pairs']==[]
            c.reload();c.get_by_role('button',name='내 안경',exact=True).click();c.get_by_text('인도 완료',exact=False).wait_for();c.locator('select[name=issue]').select_option('코 눌림');c.get_by_role('button',name='매장에 착용 상태 보내기').click();c.get_by_text('매장에 착용 상태를 보냈습니다.').wait_for()
            pro.goto(base+'/mobile.html?role=store');pro.get_by_role('button',name='사후관리',exact=True).click();pro.get_by_role('button',name='확인 처리').click();pro.get_by_text('후기를 확인 처리했습니다.').wait_for();assert call(consumer,'/api/identity/customer/me')['feedback'][0]['seen_at'];assert call(other,'/api/identity/feedback')['items']==[]
            pro.get_by_role('button',name='매장',exact=True).click();pro.get_by_role('button',name='가공 주문',exact=False).click();pro.get_by_text(order['frame']+' · '+name,exact=False).wait_for()
            # Operations-only role can read inventory, but not customer/clinical data.
            op=ops.new_page();op.goto(base+'/mobile.html?role=store');op.get_by_role('button',name='등록 상품·재고').click();op.get_by_text('재고 0개',exact=False).first.wait_for();call(ops,'/api/optical-visits',expected=403)
            post(staff,'/api/consent',{'customer_id':cid,'required':False,'marketing':False},201);call(consumer,'/api/identity/customer/me',expected=409);call(staff,visit,expected=409)
            assert not errors, errors
            browser.close()
        print('mobile LIVE: real independent browser sessions, strict isolated PostgreSQL, account reservations, OS intake/self evidence, exam link, workorder/fitting/delivery/feedback, scoped staff views passed')
    except Exception:
        logs.seek(0); print(logs.read().decode('utf-8','replace')[-2500:]); raise
    finally:
        server.terminate()
        try: server.wait(timeout=10)
        except subprocess.TimeoutExpired: server.kill();server.wait()
