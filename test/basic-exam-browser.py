# Synthetic browser-only mock for current wizard; never submits to real service.
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
import json, shutil, os
class Static(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory='public',**kw)
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Static)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('BV_CHROME') or shutil.which('chromium') or shutil.which('google-chrome'),args=['--no-sandbox'])
 for width in [390,1280]:
  page=browser.new_page(viewport={'width':width,'height':844});errors=[];posts=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  customer={'id':31,'name':'가상 사용자','store':'성수점'}
  def route(r):
   if not r.request.url.startswith(base):return r.abort()
   path=r.request.url[len(base):]
   if path=='api/me':return r.fulfill(json={'authOn':True,'user':{'store':'성수점'}})
   if path=='api/optical-visits':return r.fulfill(json={'ok':True,'store':'성수점','basicExamFormat':'BV-BASIC-1','customers':[dict(customer,tail='0000')]})
   if path=='api/optical-visits/31':
    if r.request.method=='POST':
     data=r.request.post_data_json;posts.append(data)
     return r.fulfill(status=201,json={'ok':True,'receipt':{'id':19,'exam_id':7}})
    return r.fulfill(json={'ok':True,'customer':customer,'consentId':10,'visits':[]})
   if path.startswith('api/'):return r.fulfill(json={'ok':False},status=404)
   return r.continue_()
  page.route('**/*',route)
  page.goto(base+'exam.html')
  page.get_by_role('button',name='초진 · 단순 근시').click()
  for _ in range(5):page.click('#nextBtn')
  assert '가상 예시입니다' in page.inner_text('#basicReview')
  assert not posts
  page.click('#nextBtn') # reset from result
  page.select_option('#basicCustomer','31');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='손님 확인',exact=True).click()
  page.wait_for_function("document.querySelector('#examBinding').textContent.includes('기록 동의 확인')")
  page.click('#nextBtn')
  for k,v in {'va_R':'.5','va_L':'.4','va_distanceCm':'400'}.items():page.fill('#'+k,v)
  page.click('#nextBtn')
  page.select_option('#objectiveMethod','autoref');page.locator('#examAssist summary').click()
  page.fill('#assistText','EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,-1.00,0,')
  page.get_by_role('button',name='출력값 미리보기').click();page.check('#assistVerify');page.click('#assistApply')
  page.click('#nextBtn')
  for k,v in {'subj_R_S':'-1.25','subj_R_C':'-.5','subj_R_A':'90','subj_L_S':'-1','subj_L_C':'0','corrected_R':'1','corrected_L':'1','corrected_B':'1','corrected_distanceCm':'400'}.items():page.fill('#'+k,v)
  for k in ['sphere','jcc','color']:page.select_option('#check_'+k,'performed' if k=='sphere' else 'not-indicated')
  page.click('#nextBtn');page.select_option('#check_balance','performed')
  page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='이번 검사는 해당 없음 · 다음').click()
  assert '기록 확인 완료 가능' in page.inner_text('#basicReview')
  assert page.locator('#basicSave').is_disabled()
  page.check('#basicFinal');page.check('#basicVerify');page.click('#basicSave')
  page.wait_for_function("document.querySelector('#basicSaveMsg').textContent.includes('저장 완료')")
  assert len(posts)==1 and posts[0]['consentId']==10
  assert posts[0]['record']['basic']['imports'][0]['selected']=={'R':1,'L':2}
  assert posts[0]['record']['final']['R']['A']==90
  assert page.get_by_role('link',name='이 손님의 테 판정·가공으로').get_attribute('href')=='workorder.html?customer=31'
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  assert not errors,errors
  page.close()
 browser.close()
server.shutdown()
print('Basic exam wizard, desktop/mobile, synthetic patient and single-save flow passed.')
