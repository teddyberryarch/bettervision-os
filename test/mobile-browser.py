"""Synthetic UI flow on a loopback-only static host; never calls Railway."""
import http.server
import json
import pathlib
import threading
import subprocess
import tempfile
from functools import partial
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1] / "public"
class PilotStaticHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.split("?",1)[0] in ("/apps/customer/","/apps/store/","/apps/exam/"):
            path="/mobile.html"
        elif path.split("?",1)[0] in ("/apps/exam/exam.html","/apps/exam/chart.html","/apps/exam/chart-display.html"):
            path=path.split("?",1)[0].removeprefix("/apps/exam")
        elif path.split("?",1)[0] in ("/apps/customer/scan.html","/apps/store/scan.html","/apps/exam/scan.html"):
            path="/scan.html"
        return super().translate_path(path)

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(PilotStaticHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}/mobile.html?demo=1&role="
portable = tempfile.TemporaryDirectory()
try:
    subprocess.run(['node','mobile/scripts/embed-demo.cjs',portable.name],cwd=root.parent,check=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, height in [(390,844),(1024,768)]:
            page = browser.new_page(viewport={"width":width,"height":height})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base+"customer")
            page.get_by_role("button", name="계정", exact=True).click()
            page.get_by_role("button", name="가상 계정으로 시작").click()
            page.get_by_role("heading", name="가상 고객님, 안녕하세요.").wait_for()
            page.get_by_role("button", name="방문 준비", exact=True).click()
            page.locator("select[name=use]").select_option("vdt")
            page.locator("select[name=glasses]").select_option("yes")
            page.locator("input[value=screen-fatigue]").check()
            page.locator("select[name=riskStatus]").select_option("answered")
            page.get_by_role("button", name="문진 보내기").click()
            page.get_by_text("문진 전송 완료", exact=False).wait_for()
            assert page.evaluate("window.BVNativeHome()") is True
            page.get_by_role("heading", name="가상 고객님, 안녕하세요.").wait_for()
            page.get_by_text("최근 작성한 문진을 매장에서 확인할 수 있습니다.").wait_for()
            page.get_by_role("button", name="방문 준비", exact=True).click()
            assert page.locator("select[name=use]").input_value()=="vdt"
            assert page.locator("input[value=screen-fatigue]").is_checked()
            page.get_by_role("button", name="자가측정 기록").click()
            depth = {"format":"BV-FIT-2","samples":12,"gapMM":64,"distanceMM":400,"rangeMM":1,"width8MM":138,"width14MM":142,"relief8MM":12,"relief14MM":10,"landmarks":{"temples":140}}
            page.locator("input[name=depthFile]").set_input_files({"name":"synthetic-depth.json","mimeType":"application/json","buffer":json.dumps(depth).encode("utf-8")})
            page.get_by_role("button", name="원본 확인").click()
            page.get_by_text("최근 확인 결과 · 원본 파일", exact=True).wait_for()
            page.get_by_text("BVDepth 참고 원본 확인 완료", exact=False).wait_for()
            page.get_by_role("button", name="참고 결과 지우기").click()
            assert page.get_by_text("최근 확인 결과 · 원본 파일", exact=True).count()==0
            page.locator("textarea[name=raw]").fill("{bad")
            page.get_by_role("button", name="원본 확인").click()
            page.get_by_text("BVDepth JSON 형식을 확인하세요.", exact=True).wait_for()
            page.locator("textarea[name=raw]").fill(json.dumps(depth))
            page.get_by_role("button", name="원본 확인").click()
            page.get_by_text("최근 확인 결과 · 붙여넣기", exact=True).wait_for()
            page.get_by_role("button", name="참고 결과 지우기").click()
            page.locator("textarea[name=raw]").fill("BV1-640-400-000-62\nBV1-643-396-009-53\nBV1-638-402-007-83")
            page.get_by_role("button", name="원본 확인").click()
            page.get_by_text("동공 간격 참고 중앙값",exact=True).wait_for()
            assert "64.0 mm" in page.locator("#consumerDepthPreview").inner_text()
            page.get_by_text("서버에 전송하지 않았습니다.",exact=False).wait_for()
            page.locator("textarea[name=raw]").fill("BV1-640-400-000-63")
            page.get_by_role("button", name="원본 확인").click()
            page.get_by_text("BV1 코드 3개를 한 번에 입력하세요.",exact=True).wait_for()
            assert page.locator("#consumerDepthPreview").count()==0
            page.locator("select[name=method]").select_option("device")
            page.locator("input[name=pdMm]").fill("64")
            page.get_by_role("button", name="참고 원본 보내기").click()
            page.get_by_text("자가 참고 원본 전송 완료", exact=False).wait_for()
            page.get_by_role("button", name="내 안경", exact=True).click()
            page.locator("select[name=issue]").select_option("코 눌림")
            page.get_by_role("button", name="매장에 착용 상태 보내기").click()
            page.get_by_text("매장에 착용 상태를 보냈습니다.").wait_for()
            page.get_by_role("button", name="제품", exact=True).click()
            page.get_by_role("heading", name="가상 클래식 프레임").wait_for()
            page.get_by_role("button", name="렌즈", exact=True).click()
            page.get_by_role("heading", name="굴절률 비교").wait_for()
            page.get_by_role("button", name="견적 계산기").click()
            page.locator('select[name=frame]').select_option('CL-M')
            page.locator('select[name=lens]').select_option('X1')
            page.get_by_role("button", name="예상 금액 계산").click()
            page.get_by_text("309,000원", exact=True).wait_for()
            page.get_by_role("button", name="이 구성으로 상담 담기").click()
            page.get_by_role("button", name="매장에 상담 요청").click()
            page.get_by_text("매장 상담 접수 #",exact=False).wait_for()
            page.get_by_role("button", name="상담 요청 취소").click()
            page.get_by_text("상담 요청을 취소했습니다.").wait_for()
            page.get_by_role("button", name="제품", exact=True).click()
            page.get_by_role("button", name="매장 방문 예약").first.click()
            page.locator("input[name=phone]").fill("00000000000")
            page.get_by_role("button", name="시간 정원 확인").click()
            page.get_by_text("잔여 정원 2명", exact=False).wait_for()
            page.get_by_role("button", name="예약 신청").click()
            page.get_by_text("예약 접수 #", exact=False).wait_for()
            page.get_by_role("button", name="시간 정원 확인").click()
            page.get_by_text("잔여 정원 1명", exact=False).wait_for()
            assert not errors, errors
            page.close()

            page = browser.new_page(viewport={"width":width,"height":height})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base+"store")
            page.get_by_role("button", name="계정", exact=True).click()
            page.get_by_role("button", name="가상 계정으로 시작").click()
            page.get_by_role("heading", name="오늘의 매장").wait_for()
            page.get_by_role("button", name="고객", exact=True).click()
            page.get_by_role("button", name="가상 고객", exact=False).click()
            page.get_by_role("heading", name="가상 고객님").wait_for()
            page.get_by_text("고객 자기보고·자가측정 참고 기록", exact=False).wait_for()
            page.get_by_role("button",name="TrueDepth 원본 검토",exact=True).click()
            page.get_by_role("heading",name="TrueDepth 원본 검토",exact=True).wait_for()
            depth={"format":"BV-FIT-2","samples":12,"gapMM":64,"distanceMM":400,"rangeMM":1,"width8MM":138,"width14MM":142,"relief8MM":12,"relief14MM":10,"landmarks":{"temples":140}}
            page.locator('textarea[name=raw]').fill(json.dumps(depth));page.get_by_role('button',name='원본 확인',exact=True).click()
            page.get_by_text("최근 확인 결과 · 붙여넣기",exact=True).wait_for()
            page.locator('textarea[name=raw]').fill('{bad');page.get_by_role('button',name='원본 확인',exact=True).click();page.get_by_text('BVDepth JSON 형식을 확인하세요.',exact=True).wait_for()
            assert page.get_by_text("최근 확인 결과 · 붙여넣기",exact=True).count()==0
            page.locator('textarea[name=raw]').fill(json.dumps(depth));page.get_by_role('button',name='원본 확인',exact=True).click();page.get_by_text("최근 확인 결과 · 붙여넣기",exact=True).wait_for()
            page.locator("textarea[name=raw]").fill("BF1-1400-1400-300-300-29")
            page.get_by_role("button",name="원본 확인").click()
            page.get_by_text("8 mm 아래 단면",exact=True).wait_for()
            assert "140.0 mm" in page.locator("#proDepthPreview").inner_text()
            page.get_by_text("서버에 전송하지 않았습니다.",exact=False).wait_for()
            page.get_by_role('button',name='고객 업무로 돌아가기').click()
            page.get_by_role("button",name="TrueDepth 원본 검토",exact=True).click()
            page.get_by_role("heading",name="TrueDepth 원본 검토",exact=True).wait_for()
            assert page.get_by_text("최근 확인 결과 · 붙여넣기",exact=True).count()==0
            page.get_by_role('button',name='고객 업무로 돌아가기').click()
            for n in range(1,8):
                page.locator(f'button[data-action="advance:{n-1}"]').click()
                if n in [1,3,6,7]:
                    page.locator('input[name=confirmed]').check()
                page.get_by_role('button', name='가상 단계 완료').click()
                page.get_by_text("가상 단계 확인 완료", exact=False).wait_for()
                if n==1:
                    assert page.evaluate("window.BVNativeHome()") is True
                    page.get_by_role("heading", name="오늘의 매장").wait_for()
                    page.get_by_role("button", name="고객", exact=True).click()
                    page.get_by_role("button", name="가상 고객", exact=False).click()
                    page.get_by_role("heading", name="가상 고객님").wait_for()
            page.get_by_role("button", name="사후관리", exact=True).click()
            page.get_by_role("button", name="확인 처리").click()
            page.get_by_text("후기를 확인 처리했습니다.").wait_for()
            assert not errors, errors
            page.close()
        page = browser.new_page(viewport={"width":390,"height":844})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((pathlib.Path(portable.name)/'BETTERVISION_Connected_Demo.html').as_uri())
        page.get_by_role('button',name='테스트 방법').click()
        page.get_by_role('heading',name='데모 테스트 방법').wait_for()
        page.get_by_role('button',name='소비자 앱 시작').click()
        page.get_by_role('button',name='방문 준비',exact=True).click()
        page.locator('select[name=use]').select_option('vdt')
        page.locator('select[name=glasses]').select_option('yes')
        page.locator('input[value=screen-fatigue]').check()
        page.locator('select[name=riskStatus]').select_option('answered')
        page.get_by_role('button',name='문진 보내기').click()
        page.get_by_text('문진 전송 완료',exact=False).wait_for()
        assert page.evaluate('window.BVNativeHome()') is True
        page.get_by_text('최근 작성한 문진을 매장에서 확인할 수 있습니다.').wait_for()
        page.get_by_role('button',name='제품',exact=True).click()
        page.get_by_role('button',name='관심 상품 저장').nth(1).click()
        page.get_by_text('관심 상품을 변경했습니다.').wait_for()
        page.get_by_role('button',name='매장 방문 예약').first.click()
        page.locator('form[data-form=booking] input[name=date]').fill('2027-01-04')
        page.get_by_role('button',name='예약 신청').click()
        page.get_by_text('예약 접수 #',exact=False).wait_for()
        page.get_by_role('button',name='매장 앱 PRO').click()
        page.get_by_role('button',name='예약 확인').click()
        page.locator('form[data-form=booking-filter] input[name=date]').fill('2027-01-05')
        page.get_by_role('button',name='선택 날짜 조회').click()
        page.get_by_text('일정 조회 완료 · 2027-01-05',exact=True).wait_for()
        page.get_by_text('예약 기록이 없습니다.',exact=True).wait_for()
        page.locator('form[data-form=booking-filter] input[name=date]').fill('2027-01-04')
        page.get_by_role('button',name='선택 날짜 조회').click()
        page.get_by_text('일정 조회 완료 · 2027-01-04',exact=True).wait_for()
        page.get_by_role('button',name='방문 확인').click()
        page.get_by_text('가상 방문 확인 완료').wait_for()
        page.get_by_role('button',name='방문 일정 완료').click()
        page.get_by_text('방문 일정 완료 기록',exact=True).wait_for()
        assert page.get_by_role('button',name='방문 일정 완료').count()==0
        page.get_by_role('button',name='고객 선택').click()
        page.get_by_role('button',name='가상 고객',exact=False).click()
        page.get_by_text('앱에서 미리 입력한 정보').wait_for()
        for n in range(1,8):
            page.locator(f'button[data-action="advance:{n-1}"]').click()
            if n in [1,3,6,7]:
                page.locator('input[name=confirmed]').check()
            page.get_by_role('button',name='가상 단계 완료').click()
            page.get_by_text('가상 단계 확인 완료',exact=False).wait_for()
        page.get_by_text('7 / 7 완료').wait_for()
        page.get_by_role('button',name='소비자 앱',exact=True).click()
        page.get_by_role('button',name='내 안경',exact=True).click()
        page.get_by_text('인도 완료',exact=True).wait_for()
        page.locator('select[name=issue]').last.select_option('귀 눌림')
        page.get_by_role('button',name='매장에 착용 상태 보내기').last.click()
        page.get_by_text('매장에 착용 상태를 보냈습니다.').wait_for()
        page.get_by_role('button',name='매장 앱 PRO').click()
        page.get_by_role('button',name='사후관리',exact=True).click()
        page.get_by_role('button',name='확인 처리').click()
        page.get_by_text('후기를 확인 처리했습니다.').wait_for()
        page.get_by_role('button',name='매장',exact=True).click()
        page.get_by_role('button',name='운영 관리',exact=False).click()
        page.get_by_role('button',name='재고 관리').click()
        page.get_by_text('가상 주문 #',exact=False).wait_for()
        page.locator('select[name=item]').select_option('DEMO-02|M')
        page.locator('select[name=delta]').select_option('1')
        page.get_by_role('button',name='재고 반영').click()
        page.get_by_text('가상 재고 반영 완료').wait_for()
        page.get_by_role('button',name='운영 관리',exact=True).click()
        page.get_by_role('button',name='CRM 고객 분류와 다음 관리').click()
        page.locator('select[name=next]').select_option('재피팅 안내')
        page.get_by_role('button',name='CRM 저장').click()
        page.get_by_text('가상 CRM 저장 완료').wait_for()
        page.get_by_role('button',name='소비자 앱',exact=True).click()
        page.get_by_role('button',name='A/S 및 상담').click()
        page.locator('select[name=pair]').select_option(index=2)
        page.locator('select[name=reason]').select_option('피팅 조정')
        page.get_by_role('button',name='A/S 접수').click()
        page.get_by_text('가상 A/S 접수 완료',exact=False).wait_for()
        page.get_by_role('button',name='매장 앱 PRO').click()
        page.get_by_role('button',name='사후관리',exact=True).click()
        for label in ['상담 확인','방문 안내','처리 완료']:
            page.get_by_role('button',name=label,exact=True).click()
            page.get_by_text('가상 A/S 단계 변경 완료').wait_for()
        page.get_by_role('button',name='소비자 앱',exact=True).click()
        page.get_by_role('button',name='A/S 및 상담').click()
        page.get_by_text('피팅 조정 · 완료').wait_for()
        page.get_by_role('button',name='계정',exact=True).click()
        page.get_by_role('button',name='알림 설정').click()
        page.locator('input[value=productNews]').check()
        page.get_by_role('button',name='설정 저장').click()
        page.get_by_text('가상 알림 설정 저장 완료').wait_for()
        page.get_by_role('button',name='제품',exact=True).click()
        page.get_by_role('button',name='견적 계산기').click()
        page.locator('select[name=frame]').select_option('CL-M')
        page.locator('select[name=lens]').select_option('X1')
        page.get_by_role('button',name='예상 금액 계산').click()
        page.get_by_role('button',name='이 구성으로 상담 담기').click()
        page.get_by_role('button',name='매장에 상담 요청').click()
        page.get_by_text('매장 상담 접수 #',exact=False).wait_for()
        page.get_by_role('button',name='매장 앱 PRO').click()
        page.locator('[data-action="tab:desk"]').first.click()
        page.get_by_role('heading',name='접객 데스크').wait_for()
        page.get_by_role('button',name='상담 확인',exact=True).click()
        page.get_by_text('상품 상담 확인 처리 완료').wait_for()
        page.get_by_role('button',name='상담 완료',exact=True).click()
        page.get_by_text('상품 상담 완료 처리 완료').wait_for()
        page.get_by_role('button',name='매장',exact=True).click()
        page.locator('[data-action="tab:supply"]').first.click()
        page.get_by_text('안경 클리너 세트 · X11').wait_for()
        page.get_by_role('button',name='매장',exact=True).click()
        page.locator('[data-action="tab:finance"]').first.click()
        page.get_by_role('heading',name='매출 요약').wait_for()
        page.get_by_role('button',name='소비자 앱',exact=True).click()
        page.locator('[data-action="tab:pickup"]').first.click()
        page.get_by_text('상담 완료',exact=False).wait_for()
        assert not errors, errors
        page.close()
        # Showcase is opt-in, automatically enters only the in-memory mock, and shares its completed record between roles.
        page=browser.new_page(viewport={"width":390,"height":844});api_requests=[]
        page.on("request",lambda r: api_requests.append(r.url) if "/api/" in r.url else None)
        page.goto(base+"customer&lab=1&sample=completed")
        page.get_by_role("heading",name="가상 고객님, 안녕하세요.").wait_for()
        page.get_by_text("완료된 고객 여정 · 합성 예시",exact=True).wait_for()
        page.get_by_text("인도 완료",exact=True).first.wait_for()
        page.get_by_role("button",name="내 안경",exact=True).click()
        page.get_by_role("heading",name="가상 클래식 프레임",exact=True).wait_for()
        page.get_by_role("button",name="A/S 및 상담",exact=True).click()
        page.get_by_text("피팅 조정 · 방문 안내",exact=True).wait_for()
        page.get_by_role("button",name="매장 앱 PRO",exact=True).click()
        page.get_by_role("button",name="고객",exact=True).click()
        page.get_by_role("button",name="가상 고객",exact=False).click()
        page.get_by_text("7 / 7 완료",exact=True).wait_for()
        assert not api_requests,api_requests
        page.close()
        # Separate examination entry reuses the actual optician wizard but must not reach API.
        context=browser.new_context(viewport={"width":1280,"height":900}); page=context.new_page(); api_requests=[]
        page.context.on("request",lambda r: api_requests.append(r.url) if "/api/" in r.url else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/apps/exam/?demo=1&lab=1&sample=completed")
        page.get_by_role("heading",name="검안실",exact=True).wait_for()
        assert page.locator("#brand").inner_text()=="BETTERVISION EXAM"
        page.get_by_role("button",name="검사할 고객 선택").click()
        assert page.get_by_role("button",name="고객 CRM",exact=True).count()==0
        page.get_by_role("button",name="가상 고객",exact=False).click()
        page.get_by_role("button",name="검안 화면 열기").wait_for()
        with page.context.expect_page() as opened:
            page.get_by_role("button",name="검안 화면 열기").click()
        exam=opened.value
        exam.wait_for_load_state()
        exam.locator("#examStationHeader").wait_for()
        assert exam.evaluate("window.BV_EXAM_PREVIEW && S.sample")
        assert "/apps/exam/exam.html?" in exam.url and exam.locator("#examStationBack").get_attribute("href").startswith("/apps/exam/")
        assert "lab=1" not in exam.locator("#examStationBack").get_attribute("href")
        assert exam.locator("#examProgressCount").inner_text()=="현재 1 / 6단계"
        assert exam.locator("#examRecordState").inner_text()=="가상 시연 · 저장 없음"
        exam.locator("#i_glass").select_option("yes")
        exam.locator("#nearScope summary").click()
        exam.locator("#i_presby").check()
        assert exam.locator("#examProgressCount").inner_text()=="현재 1 / 8단계"
        assert "근용" in exam.locator("#prog").inner_text()
        exam.locator("#i_glass").select_option("no")
        exam.locator("#i_presby").uncheck()
        assert exam.locator("#examProgressCount").inner_text()=="현재 1 / 6단계"
        exam.locator("#nextBtn").click()
        assert exam.locator("#examProgressCount").inner_text()=="현재 2 / 6단계"
        assert "시력검사" in exam.locator("#prog [aria-current=step]").inner_text()
        exam.locator("#backBtn").click()
        assert exam.locator("#examProgressCount").inner_text()=="현재 1 / 6단계"
        exam.locator("#nextBtn").click()
        exam.locator("#va_R").wait_for()
        assert exam.locator("#va_R").input_value()=="0.3"
        assert exam.locator("#basicSave").count()==0
        # Rehearse all four predefined, synthetic patient flows without saving actual data.
        for kind,total in (("myopia",6),("presby",8),("astig",6),("reorder",8)):
            exam.locator('button[onclick="preset(\''+kind+'\')"]').click()
            assert exam.locator("#examProgressCount").inner_text()==f"현재 1 / {total}단계"
            assert exam.locator("#prog .pb.on strong").evaluate("(e)=>getComputedStyle(e).color")=="rgb(255, 255, 255)"
            for n in range(2,total+1):
                exam.locator("#nextBtn").click()
                assert exam.locator("#examProgressCount").inner_text()==f"현재 {n} / {total}단계"
                assert exam.locator("#navLocation").inner_text().startswith(f"{n} / {total} · ")
                if exam.locator("#stage .stitle").count() and exam.locator("#navLocation").is_visible():
                    assert exam.locator(".navbtns").evaluate("(e)=>getComputedStyle(e).position")=="sticky"
                    assert exam.locator(".navbtns").evaluate("(e)=>e.getBoundingClientRect().bottom<=innerHeight+1")
            assert exam.locator("#basicSave").count()==0
            assert exam.locator("#basicReview").get_by_text("가상 예시입니다. 실제 기록은 저장되지 않습니다.",exact=True).count()==1
        chart=page.context.new_page()
        chart.goto(f"http://127.0.0.1:{server.server_port}/apps/exam/chart.html?station=1&demo=1")
        chart.get_by_role("button",name="검안실 홈",exact=True).wait_for()
        # The standalone demo can rehearse a whole chart without falsely marking the values as measured.
        chart.locator("#demoCalibration").click()
        assert chart.locator("#widthMm").input_value()=="52.9" and chart.locator("#distanceCm").input_value()=="200"
        assert chart.locator("#luminance").input_value()==""
        chart.locator("#demoCalibrationStatus").filter(has_text="실제 사각형 크기·거리·휘도를 측정한 값이 아닙니다.").wait_for()
        chart.locator("#calibrate").click()
        chart.locator("#calInfo").filter(has_text="가상 시연").wait_for()
        chart.locator("#rangeInfo").filter(has_text="현재 화면에서 표시 가능한 명목 logMAR").wait_for()
        chart.locator("#level").select_option("0")
        assert chart.locator("#present").is_disabled()
        chart.locator("#level").select_option("5")
        chart.locator("#present").click()
        chart.locator("#target").wait_for()
        chart.locator("[data-response=unsure]").click()
        chart.locator("#finish").click()
        chart.locator("#finalInfo").filter(has_text="가상 시연 · 1개 응답 · 수집 완료").wait_for()
        chart.locator("#restart").click()
        chart.locator("#demoCalibration").wait_for()
        assert chart.locator("#widthMm").input_value()==""
        # Synthetic measurements must not survive a local resize, monitor switch or popup disconnect.
        fields=[("widthMm","52.9"),("heightMm","52.9"),("distanceCm","400"),("luminance","120")]
        for field,value in fields:
            chart.locator("#"+field).fill(value)
        chart.set_viewport_size({"width":1200,"height":880})
        chart.get_by_text("화면 위치 또는 배율이 바뀌었습니다.",exact=False).wait_for()
        assert all(chart.locator("#"+field).input_value()=="" for field,_ in fields)
        for field,value in fields:
            chart.locator("#"+field).fill(value)
        with page.context.expect_page() as opened:
            chart.locator("#openPatient").click()
        patient=opened.value
        patient.wait_for_load_state()
        assert "/apps/exam/chart-display.html?" in patient.url and "station=1&demo=1" in patient.url
        patient.locator("#displayDemoNotice").wait_for()
        chart.get_by_text("환자 화면 연결됨",exact=False).wait_for()
        assert all(chart.locator("#"+field).input_value()=="" for field,_ in fields)
        for field,value in fields:
            chart.locator("#"+field).fill(value)
        patient.close()
        chart.get_by_text("이 화면에서 보정·제시합니다.",exact=True).wait_for()
        assert all(chart.locator("#"+field).input_value()=="" for field,_ in fields)
        with page.context.expect_page() as opened:
            chart.locator("#openPatient").click()
        patient=opened.value
        patient.wait_for_load_state()
        chart.get_by_text("환자 화면 연결됨",exact=False).wait_for()
        for field,value in fields:
            chart.locator("#"+field).fill(value)
        # Fullscreen mode must be established before calibration and leaving it invalidates the run.
        patient.locator("#displayFullscreen").click()
        if patient.evaluate("document.fullscreenEnabled"):
            patient.wait_for_function("!!document.fullscreenElement")
            chart.get_by_text("전체화면 · 팝업의 사각형",exact=False).wait_for()
            assert all(chart.locator("#"+field).input_value()=="" for field,_ in fields)
            for field,value in fields:
                chart.locator("#"+field).fill(value)
            chart.locator("#calibrate").click()
            chart.wait_for_function("!document.querySelector('#present').disabled")
            chart.get_by_text("키보드: P 제시",exact=False).wait_for()
            # Keyboard input inside select controls must not present a chart.
            chart.locator("#level").focus()
            chart.keyboard.press("p")
            assert patient.locator("#displayTarget").is_hidden()
            chart.locator("#level").evaluate("(el) => el.blur()")
            chart.keyboard.press("p")
            patient.locator("#displayTarget").wait_for()
            chart.wait_for_function("!document.querySelector('[data-response=unsure]').disabled")
            chart.keyboard.press("u")
            chart.locator("#results").get_by_text("불확실 1",exact=False).wait_for()
            chart.keyboard.press("u") # No pending chart: no duplicate response.
            chart.keyboard.press("p")
            patient.locator("#displayTarget").wait_for()
            chart.keyboard.press("x")
            patient.locator("#displayTarget").wait_for(state="hidden")
            chart.keyboard.press("p")
            patient.locator("#displayTarget").wait_for()
            patient.evaluate("document.exitFullscreen()")
            chart.get_by_text("1개 응답 · 화면 변경으로 중단",exact=False).wait_for()
            assert patient.locator("#displayTarget").is_hidden()
            assert chart.locator("#run").is_hidden()
        assert not api_requests,api_requests
        patient.close();chart.close();exam.close();context.close()
        # A fresh numeric-only camera handoff cannot fabricate a temple measurement.
        page=browser.new_page(viewport={"width":390,"height":844})
        page.goto(base+"customer&lab=1&sample=completed")
        page.evaluate("sessionStorage.setItem('bv.mobile.photoCandidate.v1',JSON.stringify({face:142.3,pd:63.4,method:'ruler',at:Date.now()}))")
        page.goto(base+"customer&lab=1&sample=completed&scan=1")
        page.get_by_role("heading",name="전면 크기 참고 후보").wait_for()
        assert page.locator("input[name=quickFace]").input_value()=="142.3"
        page.get_by_text("상세 치수로 비교 (선택)",exact=True).click()
        page.get_by_role("button",name="사진 참고값 가져오기").click()
        assert page.locator("input[name=face]").input_value()=="142.3"
        assert page.locator("input[name=pd]").input_value()=="63.4"
        assert page.locator("input[name=temple]").input_value()==""
        assert page.evaluate("sessionStorage.getItem('bv.mobile.photoCandidate.v1')") is None
        page.close()
        # Scoped photo tool: use a generated blank PNG and synthetic point geometry, never a real face.
        # Block CDN downloads to exercise the existing manual fallback deterministically.
        import struct,zlib
        def png_chunk(kind,data):
            return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
        raw_png=b"\x89PNG\r\n\x1a\n"+png_chunk(b"IHDR",struct.pack(">2I5B",400,400,8,2,0,0,0))+png_chunk(b"IDAT",zlib.compress((b"\0"+bytes([212,212,212])*400)*400))+png_chunk(b"IEND",b"")
        origin=f"http://127.0.0.1:{server.server_port}"
        scan=browser.new_context(viewport={"width":1024,"height":900})
        scan.route("https://cdn.jsdelivr.net/**",lambda r:r.abort())
        scan.route("https://storage.googleapis.com/**",lambda r:r.abort())
        scan_page=scan.new_page();scan_requests=[]
        scan_page.on("request",lambda r:scan_requests.append(r.url) if "/api/" in r.url else None)
        scan_page.goto(origin+"/apps/customer/?demo=1&sample=completed")
        scan_page.get_by_role("heading",name="가상 고객님, 안녕하세요.").wait_for()
        scan_page.locator('button[data-action="face-camera"]').first.click()
        scan_page.locator("#picker").wait_for(state="attached")
        assert "/apps/customer/scan.html?" in scan_page.url
        scan_page.locator("#backToApp").wait_for()
        assert scan_page.locator("#backToApp").get_attribute("href")=="/apps/customer/?demo=1&sample=completed"
        scan_page.locator("#picker").set_input_files({"name":"synthetic-geometry.png","mimeType":"image/png","buffer":raw_png})
        scan_page.locator("#mark").wait_for()
        scan_page.locator("#mark").click()
        photo=scan_page.locator("#photo")
        def tap(x,y):
            b=photo.bounding_box();w=photo.evaluate("(el)=>el.width");h=photo.evaluate("(el)=>el.height")
            k=min(b["width"]/w,b["height"]/h)
            photo.click(position={"x":b["width"]/2+(x-w/2)*k,"y":b["height"]/2+(y-h/2)*k})
        for x in (148,164,234,250):tap(x,180)
        scan_page.locator("#widthMark").click()
        tap(104,180);tap(296,180)
        scan_page.locator("#ruler").click()
        scan_page.locator("#mm").fill("50")
        tap(100,300);tap(168,300)
        scan_page.get_by_role("button",name="이 얼굴 폭으로 테 후보 확인").click()
        scan_page.get_by_role("heading",name="전면 크기 참고 후보").wait_for()
        assert "/apps/customer/" in scan_page.url and "scan.html" not in scan_page.url and "lab=1" not in scan_page.url
        assert abs(float(scan_page.locator("input[name=quickFace]").input_value())-141.2)<2
        scan_page.get_by_text("상세 치수로 비교 (선택)",exact=True).click()
        scan_page.get_by_role("button",name="사진 참고값 가져오기").click()
        assert abs(float(scan_page.locator("input[name=face]").input_value())-141.2)<2
        assert abs(float(scan_page.locator("input[name=pd]").input_value())-63.2)<1.5
        assert scan_page.locator("input[name=temple]").input_value()==""
        assert scan_page.evaluate("sessionStorage.getItem('bv.mobile.photoCandidate.v1')") is None
        assert not scan_requests,scan_requests
        # A candidate from the opposite environment must never appear on a scoped demo.
        scan_page.evaluate("sessionStorage.setItem('bv.mobile.photoCandidate.v1',JSON.stringify({face:142,pd:63,method:'ruler',at:Date.now(),entry:'scoped',mode:'live'}))")
        scan_page.goto(origin+"/apps/customer/?demo=1&sample=completed&scan=1")
        scan_page.get_by_role("heading",name="가상 고객님, 안녕하세요.").wait_for()
        assert scan_page.get_by_role("heading",name="전면 크기 참고 후보").count()==0
        assert scan_page.evaluate("sessionStorage.getItem('bv.mobile.photoCandidate.v1')") is None
        for role,heading,back in (("store","오늘의 매장","매장 앱으로"),("exam","검안실","검안실로")):
            scan_page.goto(origin+"/apps/"+role+"/?demo=1&sample=completed")
            scan_page.get_by_role("heading",name=heading,exact=True).wait_for()
            scan_page.locator('button[data-action="face-camera"]').first.click()
            scan_page.locator("#backToApp").wait_for()
            assert "/apps/"+role+"/scan.html?" in scan_page.url
            assert scan_page.locator("#backToApp").inner_text()==back
            assert scan_page.get_by_role("button",name="이 얼굴 폭으로 테 후보 확인").count()==0
            scan_page.locator("#staffSample").click()
            assert scan_page.locator("#staffWidthValue").inner_text()=="141.2 mm"
            assert scan_page.locator("#staffPD").inner_text()=="미측정"
            assert scan_page.locator("#staffLeft").inner_text()=="미측정"
            assert scan_page.locator("#staffTransfer").is_hidden()
            assert "가상 기하 샘플" in scan_page.locator("#staffBasis").inner_text()
            # Verify the same calibrated width without iris landmarks, using a local synthetic geometry image.
            scan_page.locator("#erase").click()
            scan_page.locator("#picker").set_input_files({"name":"synthetic-staff-geometry.png","mimeType":"image/png","buffer":raw_png})
            scan_page.locator("#staffWidth").click()
            tap(104,180);tap(296,180)
            assert scan_page.locator("#staffWidthValue").inner_text()=="미측정"
            scan_page.locator("#ruler").click()
            scan_page.locator("#mm").fill("50")
            tap(100,300);tap(168,300)
            measured=scan_page.locator("#staffWidthValue").inner_text()
            assert measured.endswith(" mm") and abs(float(measured.split()[0])-141.2)<2, (measured,scan_page.locator("#state").inner_text())
            assert scan_page.locator("#staffPD").inner_text()=="미측정"
            scan_page.once("dialog",lambda dialog: dialog.accept())
            scan_page.locator("#backToApp").click()
            scan_page.get_by_role("heading",name=heading,exact=True).wait_for()
        assert not scan_requests,scan_requests
        scan.close()
        # Camera lifecycle with a synthetic canvas stream, not a physical camera or face.
        # Permission rejection and pending/cancel races are simulated without changing device settings.
        camera_ctx=browser.new_context(viewport={"width":1024,"height":900})
        camera_ctx.route("https://cdn.jsdelivr.net/**",lambda r:r.abort())
        camera_ctx.route("https://storage.googleapis.com/**",lambda r:r.abort())
        camera_ctx.add_init_script("""
        (() => {
          const c = window.__bvCamera = {mode:'ok',tracks:[],requests:[],pending:null};
          function fakeStream(){
            const canvas=document.createElement('canvas');canvas.width=400;canvas.height=400;
            const ctx=canvas.getContext('2d'),paint=()=>{ctx.fillStyle='#bbb';ctx.fillRect(0,0,400,400);ctx.fillStyle='#789';ctx.fillRect(40,40,60,60)};
            paint();
            const s=canvas.captureStream(12),track=s.getVideoTracks()[0];c.tracks.push(track);
            const timer=setInterval(()=>{if(track.readyState==='ended'){clearInterval(timer);return}paint()},80);
            return s;
          }
          Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:constraints=>{
            c.requests.push(constraints);
            if(c.mode==='deny')return Promise.reject(new DOMException('simulated denial','NotAllowedError'));
            if(c.mode==='pending')return new Promise(resolve=>{c.pending=()=>{c.pending=null;resolve(fakeStream())}});
            return Promise.resolve(fakeStream());
          }});
        })();
        """)
        cam=camera_ctx.new_page();camera_api=[];camera_errors=[]
        cam.on("request",lambda r:camera_api.append(r.url) if "/api/" in r.url else None)
        cam.on("pageerror",lambda e:camera_errors.append(str(e)))
        cam.goto(origin+"/apps/customer/scan.html?demo=1")
        cam.locator("#start").wait_for()
        cam.evaluate("window.__bvCamera.mode='deny'")
        cam.locator("#start").click()
        cam.get_by_text("카메라 접근이 차단됐습니다.",exact=False).wait_for()
        assert cam.locator("#gallery").is_visible() and cam.locator("#start").is_visible()
        assert cam.evaluate("window.__bvCamera.tracks.length")==0
        # Cancel while getUserMedia is pending. A late approved stream must still be stopped.
        cam.evaluate("window.__bvCamera.mode='pending'")
        cam.locator("#start").click()
        cam.locator("#cancelCamera").wait_for()
        cam.wait_for_function("typeof window.__bvCamera.pending==='function'")
        cam.locator("#cancelCamera").click()
        cam.get_by_text("카메라 요청을 중단했습니다.",exact=False).wait_for()
        cam.evaluate("window.__bvCamera.pending()")
        cam.wait_for_function("window.__bvCamera.tracks.length===1 && window.__bvCamera.tracks[0].readyState==='ended'")
        assert cam.locator("#start").is_visible() and cam.locator("#video").is_hidden()
        # Opening succeeds; changing the photo angle must stop the old track.
        cam.evaluate("window.__bvCamera.mode='ok'")
        cam.locator("#start").click()
        cam.wait_for_function("document.querySelector('#video').videoWidth>0 && !document.querySelector('#shoot').disabled")
        assert cam.evaluate("window.__bvCamera.tracks.at(-1).readyState")=="live"
        cam.locator("#left").click()
        cam.wait_for_function("window.__bvCamera.tracks.at(-1).readyState==='ended'")
        assert cam.locator("#video").is_hidden()
        # Take a fresh synthetic front photograph. Capture must release the camera.
        cam.locator("#front").click()
        cam.locator("#start").click()
        cam.wait_for_function("document.querySelector('#video').videoWidth>0 && !document.querySelector('#shoot').disabled")
        cam.locator("#shoot").click()
        cam.locator("#photo").wait_for()
        cam.wait_for_function("window.__bvCamera.tracks.at(-1).readyState==='ended'")
        assert cam.evaluate("document.querySelector('#photo').width")>1
        cam.get_by_text("자동 인식을 시작하지 못했습니다.",exact=False).wait_for()
        assert cam.locator("#mark").is_visible() and cam.locator("#pd").inner_text()==""
        # Wear-photo camera also stops when its panel changes; no client photo or result upload.
        cam.locator('button[data-go="1"]').first.click()
        cam.locator("#wearStart").click()
        cam.locator("#wearTake").wait_for()
        assert cam.evaluate("window.__bvCamera.tracks.at(-1).readyState")=="live"
        cam.locator('button[data-go="0"]').first.click()
        cam.wait_for_function("window.__bvCamera.tracks.at(-1).readyState==='ended'")
        assert cam.evaluate("window.__bvCamera.requests.every(r=>r.audio===false)")
        assert cam.evaluate("window.__bvCamera.tracks.every(t=>t.readyState==='ended')")
        assert not camera_api,camera_api
        assert not camera_errors,camera_errors
        print("camera lifecycle: denied / cancelled late grant / angle change / capture / manual fallback / wear stop PASS (synthetic only)")
        # New single-stream three-direction capture: no repeated permission and no invented measurements.
        trip=camera_ctx.new_page();trip_errors=[];trip_api=[]
        trip.on("pageerror",lambda e:trip_errors.append(str(e)))
        trip.on("request",lambda r:trip_api.append(r.url) if "/api/" in r.url else None)
        trip.goto(origin+"/apps/exam/scan.html?demo=1")
        trip.locator("#staffTripStart").click()
        trip.wait_for_function("document.querySelector('#video').videoWidth>0 && !document.querySelector('#shoot').disabled")
        assert trip.evaluate("window.__bvCamera.requests.length")==1
        assert trip.locator("#staffTripProgress").inner_text()=="촬영 0/3"
        for n in (1,2,3):
            trip.locator("#shoot").click()
            assert trip.locator("#staffTripProgress").inner_text()==f"촬영 {n}/3"
            assert trip.evaluate("window.__bvCamera.requests.length")==1
            if n<3:
                assert trip.locator("#video").is_visible()
                assert trip.evaluate("window.__bvCamera.tracks[0].readyState")=="live"
        trip.wait_for_function("window.__bvCamera.tracks[0].readyState==='ended'")
        assert trip.locator("#photo").is_visible() and trip.locator("#video").is_hidden()
        assert trip.locator("#staffWidthValue").inner_text()=="미측정"
        assert trip.locator("#staffPD").inner_text()=="미측정"
        assert trip.locator("#staffLeft").inner_text()=="미측정"
        assert trip.locator("#staffRight").inner_text()=="미측정"
        assert trip.locator("#staffTransfer").is_hidden()
        for i in range(3):assert "촬영됨" in trip.locator(f"#staffAngle{i}").inner_text()
        # Partial capture stops cleanly without dropping earlier photographs.
        trip.once("dialog",lambda d:d.accept())
        trip.locator("#staffTripStart").click()
        trip.wait_for_function("document.querySelector('#video').videoWidth>0 && !document.querySelector('#shoot').disabled")
        trip.locator("#shoot").click()
        trip.locator("#stop").click()
        assert trip.locator("#staffTripProgress").inner_text()=="촬영 1/3"
        assert trip.evaluate("window.__bvCamera.tracks.every(t=>t.readyState==='ended')")
        # Public geometric sample, never a real measurement: all 3 directions and independent side lengths.
        trip.once("dialog",lambda d:d.accept())
        trip.locator("#staffTripSample").click()
        assert trip.locator("#staffTripProgress").inner_text()=="촬영 3/3"
        assert trip.locator("#staffWidthValue").inner_text()=="141.2 mm"
        assert trip.locator("#staffLeft").inner_text()=="82.4 mm"
        assert trip.locator("#staffRight").inner_text()=="88.2 mm"
        assert trip.locator("#staffSideDelta").inner_text()=="5.8 mm"
        assert trip.locator("#staffFrontLeft").inner_text()=="69.1 mm"
        assert trip.locator("#staffFrontRight").inner_text()=="72.1 mm"
        assert trip.locator("#staffNoseWidth").inner_text()=="23.5 mm"
        assert trip.locator("#staffFrameGroup").inner_text()=="F2 · M 참고 후보"
        trip.locator('button[data-go="3"]').first.click()
        assert "코 폭 사진 참고 23.5 mm" in trip.locator("#summaryBody").inner_text()
        assert "가상 기하 샘플" in trip.locator("#summaryBody").inner_text()
        trip.locator('button[data-go="0"]').first.click()
        trip.locator("#staffExtra summary").click()
        trip.locator("#staffClearExtra").click()
        assert trip.locator("#staffNoseWidth").inner_text()=="미측정"
        def tap_trip(x,y):
            photo=trip.locator("#photo");b=photo.bounding_box();w=photo.evaluate("(el)=>el.width");h=photo.evaluate("(el)=>el.height")
            k=min(b["width"]/w,b["height"]/h);photo.click(position={"x":b["width"]/2+(x-w/2)*k,"y":b["height"]/2+(y-h/2)*k})
        trip.locator("#staffCenter").click();tap_trip(198,199)
        center=trip.locator("#staffFrontLeft").inner_text()
        assert center.endswith(" mm") and abs(float(center.split()[0])-69.1)<2,(center,trip.locator("#state").inner_text())
        trip.locator("#staffNose").click();tap_trip(184,214);tap_trip(216,214)
        nose=trip.locator("#staffNoseWidth").inner_text()
        assert nose.endswith(" mm") and abs(float(nose.split()[0])-23.5)<2,(nose,trip.locator("#state").inner_text())

        assert trip.locator("#staffPD").inner_text()=="미측정"
        assert trip.locator("#staffTransfer").is_hidden()
        assert "가상 기하 샘플" in trip.locator("#staffBasis").inner_text()
        trip.locator("#left").click()
        assert "82.4 mm" in trip.locator("#metric").inner_text()
        trip.locator("#right").click()
        assert "88.2 mm" in trip.locator("#metric").inner_text()
        assert not trip_api,trip_api
        assert not trip_errors,trip_errors
        trip.close()
        camera_ctx.close()
        # The downloaded model is replaced only inside this test by deterministic landmark output.
        # Test successful calculation and fail-closed invalid geometry, not real model accuracy.
        auto_ctx=browser.new_context(viewport={"width":1024,"height":900})
        auto_ctx.route("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs",lambda route:route.fulfill(status=200,content_type="application/javascript",headers={"access-control-allow-origin":"*"},body="export const FilesetResolver={forVisionTasks:async()=>({})};export const FaceLandmarker={createFromOptions:async()=>({detect:()=>({faceLandmarks:globalThis.__bvTestFaces})})};"))
        auto_page=auto_ctx.new_page();auto_api=[]
        auto_page.on("request",lambda r:auto_api.append(r.url) if "/api/" in r.url else None)
        auto_page.goto(origin+"/apps/customer/scan.html?demo=1")
        geometry=[[469,148,180],[471,164,180],[474,234,180],[476,250,180],[234,104,180],[454,296,180],[1,200,200],[159,156,174],[145,156,186],[386,242,174],[374,242,186]]
        def landmarks(missing=None):
            points=[None]*478
            for idx,x,y in geometry:
                if idx!=missing:points[idx]={"x":x/400,"y":y/400}
            return [points]
        auto_page.evaluate("faces=>{window.__bvTestFaces=faces}",landmarks())
        auto_page.locator("#picker").set_input_files({"name":"synthetic-auto.png","mimeType":"image/png","buffer":raw_png})
        auto_page.locator("#result").wait_for()
        assert auto_page.locator("#pd").inner_text()=="62.9 mm"
        assert auto_page.locator("#fw").inner_text()=="140 mm"
        assert auto_page.get_by_role("button",name="이 얼굴 폭으로 테 후보 확인").is_visible()
        auto_page.locator("#erase").click()
        auto_page.evaluate("faces=>{window.__bvTestFaces=faces}",landmarks(1))
        auto_page.locator("#picker").set_input_files({"name":"synthetic-incomplete.png","mimeType":"image/png","buffer":raw_png})
        auto_page.get_by_text("얼굴 기준점이 충분하지 않습니다.",exact=False).wait_for()
        assert auto_page.locator("#result").is_hidden() and auto_page.locator("#pd").inner_text()==""
        assert auto_page.locator("#mark").is_visible()
        assert auto_page.get_by_role("button",name="이 얼굴 폭으로 테 후보 확인").count()==0
        assert not auto_api,auto_api
        print("automatic landmark path: valid synthetic geometry accepted and missing nose refused without output PASS (model stub)")
        auto_ctx.close()
        # Three distinct install IDs, icons and entry URLs; only live pages advertise a manifest.
        origin=f"http://127.0.0.1:{server.server_port}"
        context=browser.new_context()
        context.route("**/api/**",lambda route:route.fulfill(status=401,content_type="application/json",body='{"ok":false}'))
        import struct
        ids=set()
        scopes=set()
        names={"customer":"BETTERVISION","store":"BETTERVISION PRO","exam":"BETTERVISION EXAM"}
        for role in ("customer","store","exam"):
            p=context.new_page();p.goto(origin+"/mobile.html?role="+role)
            assert p.locator('link[rel=manifest]').count()==0
            p.get_by_role("button",name="계정",exact=True).click()
            assert p.get_by_role("link",name="설치용 파일럿 화면 열기").get_attribute("href")=="/apps/"+role+"/"
            # Conflicting legacy role query cannot override a role-specific install entry.
            p.goto(origin+"/apps/"+role+"/?role="+("store" if role=="customer" else "customer"))
            assert p.title()==names[role]
            manifest=p.locator('link[rel=manifest]')
            assert manifest.get_attribute("href")=="/apps/"+role+".webmanifest"
            r=context.request.get(origin+manifest.get_attribute("href"));assert r.ok
            data=r.json();assert data["display"]=="standalone" and data["start_url"]=="/apps/"+role+"/"
            assert data["scope"]==data["start_url"] and data["id"]=="/apps/"+role
            scopes.add(data["scope"])
            ids.add(data["id"])
            for icon in data["icons"]:
                raw=context.request.get(origin+icon["src"]).body()
                n=int(icon["sizes"].split("x")[0])
                assert raw[:8]==bytes.fromhex("89504e470d0a1a0a") and struct.unpack(">II",raw[16:24])==(n,n)
            assert p.locator("#roleSwitch").is_hidden()
            p.get_by_role("button",name="계정",exact=True).click()
            p.get_by_role("button",name="이 기기에 앱 설치",exact=True).wait_for()
            preview=p.get_by_role("link",name="로그인 없이 가상 시연",exact=True)
            assert preview.get_attribute("href")=="/apps/"+role+"/?demo=1&sample=completed"
            demo_requests=[]
            p.on("request",lambda r:demo_requests.append(r.url) if "/api/" in r.url else None)
            preview.click()
            p.get_by_role("heading",name={"customer":"가상 고객님, 안녕하세요.","store":"오늘의 매장","exam":"검안실"}[role],exact=True).wait_for()
            assert p.title()==names[role] and p.locator("#roleSwitch").is_hidden()
            assert p.locator('link[rel=manifest]').count()==0
            assert p.locator("#mode").inner_text()=="가상 데이터 · 오프라인 시연"
            assert not demo_requests,demo_requests
            assert p.get_by_role("link",name="실제 파일럿 화면으로 돌아가기").get_attribute("href")=="/apps/"+role+"/"
            p.get_by_role("link",name="실제 파일럿 화면으로 돌아가기").click()
            p.get_by_role("link",name="로그인 없이 가상 시연",exact=True).wait_for()
            assert "?demo=1" not in p.url
            p.close()
        assert len(ids)==3 and len(scopes)==3
        assert all(not a.startswith(b) for a in scopes for b in scopes if a!=b)
        p=context.new_page();p.goto(base+"exam&lab=1&sample=completed");assert p.locator('link[rel=manifest]').count()==0
        context.close()
        browser.close()
    print("mobile browser: consumer and store passed at 390 & 1024 px")
finally:
    server.shutdown()
    portable.cleanup()

