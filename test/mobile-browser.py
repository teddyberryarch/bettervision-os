"""Synthetic UI flow on a loopback-only static host; never calls Railway."""
import http.server
import pathlib
import threading
from functools import partial
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1] / "public"
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(http.server.SimpleHTTPRequestHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}/mobile.html?demo=1&role="
try:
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
            page.get_by_role("button", name="자가측정 기록").click()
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
            page.get_by_role("button", name="매장 방문 예약").first.click()
            page.locator("input[name=phone]").fill("00000000000")
            page.get_by_role("button", name="예약 신청").click()
            page.get_by_text("예약 접수 #", exact=False).wait_for()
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
            for n in range(1,8):
                page.locator(f'button[data-action="advance:{n-1}"]').click()
                if n in [1,3,6,7]:
                    page.locator('input[name=confirmed]').check()
                page.get_by_role('button', name='가상 단계 완료').click()
                page.get_by_text("가상 단계 확인 완료", exact=False).wait_for()
            page.get_by_role("button", name="사후관리", exact=True).click()
            page.get_by_role("button", name="확인 처리").click()
            page.get_by_text("후기를 확인 처리했습니다.").wait_for()
            assert not errors, errors
            page.close()
        page = browser.new_page(viewport={"width":390,"height":844})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base+"customer&lab=1")
        page.get_by_role('button',name='소비자 앱',exact=True).click()
        page.get_by_role('button',name='방문 준비',exact=True).click()
        page.locator('select[name=use]').select_option('vdt')
        page.locator('select[name=glasses]').select_option('yes')
        page.locator('input[value=screen-fatigue]').check()
        page.locator('select[name=riskStatus]').select_option('answered')
        page.get_by_role('button',name='문진 보내기').click()
        page.get_by_text('문진 전송 완료',exact=False).wait_for()
        page.get_by_role('button',name='제품',exact=True).click()
        page.get_by_role('button',name='관심 상품 저장').nth(1).click()
        page.get_by_text('관심 상품을 변경했습니다.').wait_for()
        page.get_by_role('button',name='매장 방문 예약').first.click()
        page.get_by_role('button',name='예약 신청').click()
        page.get_by_text('예약 접수 #',exact=False).wait_for()
        page.get_by_role('button',name='매장 앱 PRO').click()
        page.get_by_role('button',name='예약 확인').click()
        page.get_by_role('button',name='방문 확인').click()
        page.get_by_text('가상 방문 확인 완료').wait_for()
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
        assert not errors, errors
        page.close()
        browser.close()
    print("mobile browser: consumer and store passed at 390 & 1024 px")
finally:
    server.shutdown()
