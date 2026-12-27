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
  page.close()
 b.close()
