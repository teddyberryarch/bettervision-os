from playwright.sync_api import sync_playwright
import os,shutil
root='http://127.0.0.1:4190/showcase/'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('BV_CHROME') or shutil.which('google-chrome') or shutil.which('chromium'),args=['--no-sandbox'])
 for width in [390,1280]:
  page=b.new_page(viewport={'width':width,'height':844});page.set_default_timeout(5000)
  errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:requests.append((r.method,r.url)))
  page.goto(root)
  assert '검안·제품·피팅' in page.inner_text('h1')
  page.get_by_role('link',name='검안 화면 열기').click()
  assert '시연 환경' in page.inner_text('#state')
  assert page.locator('#modeSimple').get_attribute('aria-pressed')=='true'
  page.click('#demo');page.click('#easyConfirm');assert '미입력' in page.inner_text('#stepMsg')
  page.fill('#trialValue','0.5');page.fill('#distanceCm','400');page.click('#easyConfirm');assert '좌안' in page.inner_text('#stepEye')
  page.goto(root+'guided-exam.html?demo=1')
  page.select_option('#demoPreset','conflict');page.click('#loadPreset')
  assert '가상 사례' in page.inner_text('#state')
  assert '구면도수' in page.inner_text('#stepTitle')
  assert '응답' in page.inner_text('#evidence')
  page.goto(root+'guided-exam.html?demo=1')
  page.select_option('#demoPreset','near');page.click('#loadPreset')
  assert '근용 검사 추가' in page.inner_text('#routePlan')
  page.once('dialog',lambda d:d.accept());page.click('#addNear')
  assert '근용 검사 3개' in page.inner_text('#routeMsg')
  page.goto(root+'guided-exam.html?demo=1')
  page.select_option('#demoPreset','basic');page.click('#loadPreset')
  assert '가상 사례' in page.inner_text('#state')
  page.goto(root+'exam-lab.html');assert '16/16' in page.inner_text('#labSummary')
  page.goto(root+'refraction-simulation.html');assert '10/10' in page.inner_text('#simScore')
  page.goto(root+'frame-master.html');assert '가상 프런트 M / 템플 L' in page.inner_text('#combinations')
  assert page.locator('#editor').is_hidden()
  page.goto(root+'refraction.html');page.click('#example');assert '눈꼬리' in page.inner_text('#depthV')
  page.goto(root+'eyewear.html');page.click('#demo');assert '150 mm' in page.inner_text('#candidate')
  assert page.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
  assert not errors,errors
  assert all(m=='GET' and u.startswith(root) for m,u in requests),requests
  page.close()
  print('Isolated showcase browser OK:',width)
 b.close()
