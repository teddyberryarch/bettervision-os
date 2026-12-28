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
  page=browser.new_page(viewport={'width':width,'height':844});errors=[];posts=[];intakes=[];evidence=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  customer={'id':31,'name':'가상 사용자','store':'성수점'}
  def self_records():return [{'id':50+i,'evidence':x['evidence'],'created_at':'2026-12-29T00:00:00Z'} for i,x in enumerate(evidence)]
  def route(r):
   if not r.request.url.startswith(base):return r.abort()
   path=r.request.url[len(base):]
   if path=='api/me':return r.fulfill(json={'authOn':True,'user':{'store':'성수점'}})
   if path=='api/optical-visits':return r.fulfill(json={'ok':True,'store':'성수점','basicExamFormat':'BV-BASIC-5','customers':[dict(customer,tail='0000')]})
   if path=='api/identity/customer/me':return r.fulfill(json={'ok':True,'customer':customer,'pairs':[],'feedback':[],'selfEvidence':self_records(),'previsit':{'id':22,'form':intakes[0]['form'],'created_at':'2026-12-29T00:00:00Z','fresh':True,'consumed':False} if intakes else None})
   if path=='api/identity/customer/self-evidence':
    evidence.append(r.request.post_data_json);return r.fulfill(status=201,json={'ok':True,'id':50+len(evidence)-1})
   if path=='api/identity/customer/previsit':
    intakes.append(r.request.post_data_json);return r.fulfill(status=201,json={'ok':True,'id':22})
   if path=='api/optical-visits/31':
    if r.request.method=='POST':
     data=r.request.post_data_json;posts.append(data)
     return r.fulfill(status=201,json={'ok':True,'receipt':{'id':19,'exam_id':7}})
    return r.fulfill(json={'ok':True,'customer':customer,'consentId':10,'visits':[],'selfEvidence':self_records(),'previsit':{'id':22,'form':intakes[0]['form'],'created_at':'2026-12-29T00:00:00Z','fresh':True,'consumed':False} if intakes else None})
   if path=='api/customers':return r.fulfill(json={'customers':[customer]})
   if path=='api/customer/timeline?id=31':return r.fulfill(json={'ok':True,'customer':customer,'consent':{'required':True},'events':[],'vision':[]})
   if path=='api/consent?customer_id=31':return r.fulfill(json={'ok':True,'consent':{'required':True}})
   if path=='api/customers/31/measurements':return r.fulfill(json={'items':[]})
   if path=='api/optical-visits/31/eyewear':
    v={'id':19,'created_at':'2026-12-29T00:00:00Z','exam_id':7,'record':posts[0]['record']}
    return r.fulfill(json={'ok':True,'customer':customer,'consentId':10,'visits':[v],'orders':[{'id':41,'frame':'가상 테','lens':'단초점','calc':{'master':{'visit':19}}},{'id':40,'frame':'기존 테'}],'sizes':[],'fittings':[],'pairs':[],'pos':[],'cares':[]})
   if path.startswith('api/'):return r.fulfill(json={'ok':False},status=404)
   return r.continue_()
  page.route('**/*',route)
  page.goto(base+'customer-access.html')
  page.wait_for_selector('#selfCard',state='visible')
  page.fill('#previsitAge','33');page.select_option('#previsitUse','far');page.select_option('#previsitGlasses','no')
  page.check('#previsitSymptoms input[value="none"]');page.select_option('#previsitRiskStatus','answered')
  page.get_by_role('button',name='문진을 매장에 보내기').click()
  page.wait_for_function("document.querySelector('#previsitStatus').textContent.includes('문진 전송 완료')")
  assert len(intakes)==1
  page.locator('#selfEvidenceDetails summary').click()
  page.select_option('#selfMethod','known');page.fill('#selfPD','63.5')
  page.get_by_role('button',name='참고 측정값 보내기').click()
  page.wait_for_function("document.querySelector('#selfEvidenceHistory').textContent.includes('63.5')")
  page.click('#selfChartOpen')
  cf=page.frame_locator('#selfChartFrame')
  for k,v in {'widthMm':'52','heightMm':'52','distanceCm':'400'}.items():cf.locator('#'+k).fill(v)
  cf.locator('#calibrate').click();cf.locator('#present').click();cf.locator('[data-response=unsure]').click()
  cf.locator('#stop').click();cf.locator('#returnRun').click()
  page.wait_for_selector('#selfChartSend',state='visible');page.click('#selfChartSend')
  page.wait_for_function("document.querySelector('#selfEvidenceHistory').textContent.includes('나안 우안')")
  assert len(evidence)==2
  page.goto(base+'exam.html')
  page.get_by_role('button',name='초진 · 단순 근시').click()
  for _ in range(5):page.click('#nextBtn')
  assert '가상 예시입니다' in page.inner_text('#basicReview')
  assert not posts
  page.click('#nextBtn') # reset from result
  page.select_option('#basicCustomer','31');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='손님 확인',exact=True).click()
  page.wait_for_function("document.querySelector('#examBinding').textContent.includes('기록 동의 확인')")
  assert '손님 앱에서 입력한 문진' in page.inner_text('#stage')
  assert 'PD 63.5 mm' in page.inner_text('#basicSelfEvidence')
  assert '불확실 1' in page.inner_text('#basicSelfEvidence')
  assert page.locator('#i_age').input_value()=='33'
  assert not page.locator('#i_age').is_visible()
  assert not page.locator('#i_presby').is_visible()
  page.click('#nextBtn')
  assert page.locator('#va_R').input_value()==''
  for k,v in {'va_R':'.5','va_L':'.4','va_distanceCm':'400'}.items():page.fill('#'+k,v)
  page.select_option('#basicChartStep','unaided-R')
  page.click('#basicChartOpen')
  assert page.locator('#basicChartDialog').is_visible()
  frame=page.frame_locator('#basicChartFrame')
  assert frame.locator('#step').input_value()=='unaided-R'
  # A message with the correct token but wrong source cannot mutate the visit.
  page.evaluate("window.postMessage({type:'BV_CHART_RUN',token:new URL(document.querySelector('#basicChartFrame').src).searchParams.get('token'),run:{}},location.origin)")
  assert page.locator('#basicChartDialog').is_visible()
  for k,v in {'widthMm':'52','heightMm':'52','distanceCm':'400'}.items():frame.locator('#'+k).fill(v)
  frame.locator('#calibrate').click()
  frame.locator('#present').click()
  frame.locator('[data-response=unsure]').click()
  frame.locator('#stop').click()
  frame.locator('#returnRun').click()
  page.wait_for_function("!document.querySelector('#basicChartDialog').open")
  assert '응답 원본을 추가' in page.inner_text('#basicChartMsg')
  assert page.locator('#va_R').input_value()=='.5'
  assert page.locator('#va_distanceCm').input_value()=='400'
  page.click('#basicChartOpen')
  page.click('#basicChartClose')
  assert not page.locator('#basicChartDialog').is_visible()
  page.click('#nextBtn')
  page.select_option('#objectiveMethod','autoref');page.locator('#examAssist summary').click()
  page.fill('#assistText','EYE,SPH,CYL,AXIS\nOD,-1.25,-0.50,90\nOS,-1.00,0,')
  page.get_by_role('button',name='출력값 미리보기').click();page.check('#assistVerify');page.click('#assistApply')
  page.click('#nextBtn')
  for k,v in {'subj_R_S':'-1.25','subj_R_C':'-.5','subj_R_A':'90','subj_L_S':'-1','subj_L_C':'0','corrected_R':'1','corrected_L':'1','corrected_B':'1','corrected_distanceCm':'400'}.items():page.fill('#'+k,v)
  page.locator('#basicComparison summary').click()
  page.click('#cmpUseRx')
  assert page.locator('#cmpAS').input_value()=='-1.25'
  page.fill('#cmpBS','-1.5');page.fill('#cmpBC','-.5');page.fill('#cmpBA','90')
  page.select_option('#cmpMethod','mpmva');page.select_option('#cmpInstrument','phoropter');page.select_option('#cmpTarget','line');page.fill('#cmpDistance','400')
  page.locator('#basicComparison [data-compare-response="first"]').click()
  assert '실제 응답' in page.inner_text('#cmpMsg')
  page.click('#cmpReverse')
  page.locator('#basicComparison [data-compare-response="second"]').click()
  assert '2회' in page.inner_text('#cmpHistory')
  assert page.locator('#subj_R_S').input_value()=='-1.25'
  page.locator('#basicComparison [data-compare-response="unsure"]').click()
  assert '불확실 또는 상충 응답' in page.inner_text('#cmpHistory')
  page.locator('#cmpHistory select').select_option('repeat-reviewed')
  page.get_by_role('button',name='근거 확인 완료').click()
  assert '검사자 근거 검토 기록됨' in page.inner_text('#cmpHistory')
  assert page.locator('#check_sphere').input_value()=='performed'
  for k in ['jcc','color']:page.select_option('#check_'+k,'not-indicated')
  page.click('#nextBtn');page.select_option('#check_balance','performed')
  page.locator('#basicFunctional summary').click()
  page.select_option('#basicFunctionMethod','target');page.select_option('#basicFunctionCorrection','trial');page.fill('#basicFunctionDistance','40')
  page.fill('#basicFunction_breakCm','12');page.fill('#basicFunction_recoveryCm','14');page.click('#basicFunctionAdd')
  assert '폭주근점' in page.inner_text('#basicFunctionHistory')
  page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='이번 검사는 해당 없음 · 다음').click()
  assert '기록 확인 완료 가능' in page.inner_text('#basicReview')
  assert page.locator('#basicSave').is_disabled()
  page.check('#basicFinal');page.check('#basicVerify');page.click('#basicSave')
  page.wait_for_function("document.querySelector('#basicSaveMsg').textContent.includes('저장 완료')")
  assert len(posts)==1 and posts[0]['consentId']==10 and posts[0]['record']['basic']['intakeRef']==22
  assert posts[0]['record']['basic']['selfRefs']==[50,51]
  assert posts[0]['record']['basic']['imports'][0]['selected']=={'R':1,'L':2}
  run=posts[0]['record']['basic']['chartRuns']
  assert len(run)==1 and run[0]['step']=='unaided-R' and run[0]['trials'][0]['response']=='unsure'
  assert posts[0]['record']['basic']['unaided']['R']==.5
  assert posts[0]['record']['final']['R']['A']==90
  detail=posts[0]['record']['basic']['detail']
  assert len(detail['trials'])==3 and detail['trials'][-1]['response']=='unsure' and detail['review'][0]['reason']=='repeat-reviewed'
  assert len(detail['functional'])==1 and detail['functional'][0]['values']['breakCm']==12
  assert page.get_by_role('link',name='이 손님의 테 판정·가공으로').get_attribute('href')=='master-order.html?customer=31&visit=19'
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  page.goto(base+'profile.html?id=31')
  page.wait_for_selector('#visitCount',state='visible')
  journey=page.locator('#visitCount')
  assert '확정 기록 #19' in journey.inner_text()
  assert journey.locator('a[href="fit.html?customer=31&order=41"]').count()==1
  journey.locator('select').select_option('40')
  assert '지시서에 확정 검안 연결 없음' in journey.inner_text()
  journey.locator('select').select_option('new')
  assert '확정 기록 #19' in journey.inner_text()
  journey.locator('summary').click()
  assert '시표 원본 1회' in journey.inner_text()
  assert '상세 비교 3회 · 기능검사 1회' in journey.inner_text()
  assert '손님 앱 참고 원본 #50, #51' in journey.inner_text()
  assert journey.locator('a[href="master-order.html?customer=31&visit=19"]').count()==1
  page.goto(base+'measure.html?customer=31')
  page.wait_for_function("document.querySelector('#cust').value==='31'")
  page.wait_for_function("document.querySelector('#selfMeasureInfo').textContent.includes('PD 63.5 mm')")
  assert page.locator('#toExam').get_attribute('href')=='exam.html?customer=31'
  page.get_by_role('button',name='예시 값 넣기').click()
  page.check('#actualReviewed');page.click('#saveMeasure')
  assert '예시 모드에서는' in page.inner_text('#savemsg')
  assert len(posts)==1
  assert not errors,errors
  page.close()
 browser.close()
server.shutdown()
print('Basic exam wizard, desktop/mobile, synthetic patient and single-save flow passed.')
