from playwright.sync_api import sync_playwright
import os, shutil
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('BV_CHROME') or shutil.which('google-chrome') or shutil.which('chromium'),args=['--no-sandbox'])
 for width in [390,1280]:
  page=b.new_page(viewport={'width':width,'height':844});page.set_default_timeout(3500)
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:4189/') else r.abort())
  errors=[];posts=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda e:posts.append(e.url) if e.method=='POST' else None)
  url='http://127.0.0.1:4189/'
  page.goto(url+'guided-exam.html')
  page.click('#demo')
  assert '나안 원거리' in page.inner_text('#stepTitle')
  page.fill('#trialValue','0.5');page.fill('#distanceCm','400');page.select_option('#response','unsure');page.select_option('#decision','confirmed')
  page.click('#record');assert '불확실' in page.inner_text('#stepMsg')
  page.select_option('#decision','continue');page.click('#record')
  assert '불확실 응답' in page.inner_text('#checks')
  page.select_option('#response','observed');page.select_option('#decision','confirmed');page.click('#record')
  page.click('#next');assert '좌안' in page.inner_text('#stepEye')
  page.click('#review');assert '가상 미리보기' in page.inner_text('#reviewMsg')
  assert '검사 과정만 저장' in page.inner_text('#summary')
  assert page.locator('#save').is_hidden()
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  assert not posts,posts
  assert not errors,errors
  page.goto(url+'refraction.html')
  page.click('#example')
  assert '눈꼬리' in page.inner_text('#depthV')
  page.click('#eyewear')
  page.click('#demo')
  assert '150 mm' in page.inner_text('#candidate')
  assert '흘러내림' in page.inner_text('#history')
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  page.click('#centering summary')
  page.fill('#vdR','12');page.fill('#vdL','13');page.fill('#panto','7');page.fill('#wrap','5')
  page.fill('#pdR','32')
  page.click('#review');assert '좌우' in page.inner_text('#message')
  page.fill('#pdL','31');page.click('#review');page.click('#save')
  assert '기존 7일' in page.inner_text('#history') and '흘러내림' not in page.inner_text('#history')
  assert '정점거리 우 / 좌  12 / 13' in page.text_content('#detail')
  page.click('#comparison summary')
  assert page.input_value('#compareBefore')=='71'
  assert page.input_value('#compareAfter')=='101'
  assert page.locator('#compareRows tr').count()==8
  assert '+1.00' in page.locator('#compareRows tr').nth(0).inner_text()
  assert '—' in page.locator('#compareRows tr').nth(4).inner_text()
  page.select_option('#compareAfter','71')
  assert '서로 다른' in page.inner_text('#compareProducts')
  assert page.locator('#compareRows tr').count()==0
  page.select_option('#compareAfter','101')
  assert page.locator('#compareRows tr').count()==8
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  page.select_option('#pair','71');page.click('#newCheck')
  assert page.input_value('#stage')=='30'
  page.select_option('#issue','편함');page.select_option('#action','조정 없음')
  page.click('#review'); page.click('#save')
  assert '30일 확인 · 편함' in page.inner_text('#history')
  page.select_option('#pair','101')
  assert '30일 확인 · 편함' not in page.inner_text('#history')
  page.click('#addExternal')
  page.fill('#obsLabel','기존 검정 뿔테')
  page.fill('#obsVpdR','30');page.fill('#obsVpdL','31')
  page.fill('#obsFA','51');page.fill('#obsFB','40');page.fill('#obsFDBL','18');page.fill('#obsFED','55')
  page.click('#review');assert '외부 안경' in page.inner_text('#summary');page.click('#save')
  assert '기존 검정 뿔테' in page.inner_text('#obsHistoryList')
  assert page.input_value('#compareBefore').startswith('external:')
  assert '+2.00' in page.locator('#compareRows tr').nth(0).inner_text()
  page.click('#addFrame');page.select_option('#obsPair','101')
  for k,v in {'A':'54','B':'41','DBL':'18','ED':'60','frontWidth':'150','faceWidth':'146','hingeGap':'140','templeWidth':'139','templeLength':'150'}.items():
   page.fill('#obsF'+k,v)
  page.click('#review');assert '기하 중심거리 A+DBL: 72 mm' in page.inner_text('#summary');page.click('#save')
  page.locator('#orderAudit summary').click()
  assert '+1.00' in page.locator('#orderAuditRows tr').nth(0).inner_text()
  page.select_option('#compareBefore',label=page.locator('#compareBefore option').last.inner_text())
  assert page.locator('#compareFrameRows tr').count()==7
  assert '+3.00' in page.locator('#compareFrameRows tr').nth(0).inner_text()
  page.click('#addAdjustment');page.select_option('#obsPair','101')
  page.select_option('#obsIssue','흘러내림');page.select_option('#obsAction','코받침 조정');page.select_option('#obsResult','해소')
  page.fill('#obsBvdR','14');page.fill('#obsBvdL','14');page.fill('#obsAvdR','12');page.fill('#obsAvdL','12')
  page.click('#review');assert '차이 -2.00' in page.inner_text('#summary');page.click('#save')
  assert '조정 전' in page.inner_text('#obsHistoryList') and '조정 후' in page.inner_text('#obsHistoryList')
  assert page.locator('#pair option').count()==2
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  assert not posts,posts
  print('two pair demo passed, errors',errors)
  page.goto(url+'workorder.html?customer=1')
  page.wait_for_selector('#wCust option',state='attached')
  print('order direct',page.input_value('#wCust'))
  page.goto(url+'fit.html?customer=1')
  page.wait_for_function("document.getElementById('f_cust')?.value=='1'")
  print('fit direct',page.input_value('#f_cust'),'errors',errors)
  assert not errors
  page.goto(url+'hq.html#wearReport')
  page.wait_for_selector('#wearRows tr')
  assert '가상 예시' in page.inner_text('#wearState')
  assert '90% (9/10)' in page.inner_text('#wearRows')
  page.wait_for_selector('#qualityRows tr')
  assert '가상 예시' in page.inner_text('#qualityState')
  assert '90% (18/20)' in page.inner_text('#qualityRows')
  page.goto(url+'frame-master.html')
  page.wait_for_function("document.querySelector('#state').textContent.includes('데모 모드')")
  assert page.locator('#editor').is_hidden()
  page.goto(url+'master-order.html')
  page.wait_for_function("document.querySelector('#state').textContent.includes('데모 모드')")
  assert page.locator('#workCard').is_hidden()
  page.goto(url+'pos-connector.html')
  page.wait_for_function("document.querySelector('#state').textContent.includes('데모 모드')")
  assert page.locator('#importCard').is_hidden()
  page.goto(url+'customer-access.html')
  assert '나의 안경' in page.inner_text('h1')
  page.goto(url+'development.html')
  assert '파일럿 개발 현황' in page.inner_text('h1')
  assert not errors
  page.close()
 b.close()
