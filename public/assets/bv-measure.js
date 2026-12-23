/* BETTERVISION · 웹 카메라 비교 엔진 v0.4
   홍채 환산값은 항상 임시값. 측정과 전송은 분리하고 촬영 영상은 저장하지 않는다. */
(function () {
  "use strict";

  var MP_VER = "0.10.3";
  var MP_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + MP_VER;
  var MODEL =
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

  var IRIS_MM = 11.7; // 홍채 지름 기준 픽셀→mm 환산(RGB 단독 스케일)

  // ---- QC 게이트 임계 (설계서 §3 단계2) ----
  var QC = {
    yawMax: 5, // deg
    pitchMax: 5, // deg
    minSamples: 12, // 이보다 적으면 신뢰 불가
    irisPxMin: 6, // 홍채가 너무 작으면(멀거나 저해상) 반려
    faceWidthMin: 110, // mm, 상식 범위
    faceWidthMax: 175,
    pdMin: 48, // mm
    pdMax: 80
  };

  // ---- confidence 임계 (설계서 §4 원칙②) ----
  var CONF_PROVISIONAL = 0.7;

  var landmarker = null;
  var initializing=null;
  window.__bvFaceReady = false;

  var FaceLandmarker, FilesetResolver;

  // 모델 지연 로딩 (첫 measure 호출 시 1회)
  function ensureModel() {
    if (landmarker) return Promise.resolve(true);
    if(initializing)return initializing;
    initializing=import(MP_BASE + "/vision_bundle.mjs")
      .then(function (mod) {
        FaceLandmarker = mod.FaceLandmarker;
        FilesetResolver = mod.FilesetResolver;
        return FilesetResolver.forVisionTasks(MP_BASE + "/wasm");
      })
      .then(function (fs) {
        var create = delegate=>FaceLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: MODEL, delegate: delegate },
          runningMode: "VIDEO",
          numFaces: 2
        });
        return create("GPU").catch(()=>create("CPU"));
      })
      .then(function (lm) {
        landmarker = lm;
        window.__bvFaceReady = true;
        return true;
      })
      .catch(function (e) {
        window.__bvFaceReady = false;
        console.warn("[BVMeasure] model init fail", e);
        return false;
      }).finally(()=>{initializing=null;});
    return initializing;
  }


  function D(a, b, W, H) {
    return Math.hypot((a.x - b.x) * W, (a.y - b.y) * H);
  }

  // 랜드마크로 yaw/pitch 근사 (좌우 눈꼬리 & 코끝 기반, 데모 수준 근사치)
  function estimatePose(L, W, H) {
    // 234=좌 관자, 454=우 관자, 1=코끝, 10=이마, 152=턱
    var lx = L[234].x * W,
      rx = L[454].x * W,
      cx = L[1].x * W;
    var half = (rx - lx) / 2;
    var mid = lx + half;
    var yaw = half > 0 ? ((cx - mid) / half) * 45 : 90; // 코가 중앙에서 벗어난 정도
    var ty = L[10].y * H,
      by = L[152].y * H,
      ny = L[1].y * H;
    var vspan = by - ty;
    var pitch = vspan > 0 ? ((ny - (ty + vspan * 0.5)) / vspan) * 40 : 90;
    return { yaw: Math.abs(yaw), pitch: Math.abs(pitch) };
  }

  function med(a) {
    a.sort(function (x, y) {
      return x - y;
    });
    var i = Math.floor(a.length / 2);
    return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
  }
  function stdev(a) {
    var m = a.reduce(function (t,v) { return t + v; }, 0) / a.length;
    if (a.length < 2) return 0;
    var s = a.reduce(function (t, v) {
      return t + (v - m) * (v - m);
    }, 0);
    return Math.sqrt(s / (a.length - 1));
  }

  /* confidence 산출: 표본수·홍채크기·자세·반복편차를 0~1로 종합 */
  function scoreConfidence(ctx) {
    var s = 1.0;
    // 표본수: 12개=0.5, 30+개=1.0
    s *= Math.min(1, Math.max(0.4, ctx.n / 30));
    // 홍채 픽셀(해상도 대리): 6px=하한, 14px+=만점
    s *= Math.min(1, Math.max(0.5, ctx.irisPx / 14));
    // 자세 벌점
    if (ctx.yaw > QC.yawMax) s *= 0.6;
    if (ctx.pitch > QC.pitchMax) s *= 0.6;
    // 반복 편차(PD std): 0.5mm 이하 만점, 2mm 이상 강한 벌점
    var pen = Math.min(1, ctx.pdStd / 2);
    s *= 1 - pen * 0.5;
    // 방식별 상한: RGB 홍채환산은 절대 신뢰 상한을 둠
    if (ctx.method === "iris_scale") s = Math.min(s, 0.85);
    return Math.round(s * 100) / 100;
  }

  /* 결과 스키마 v0.3 — 측정치가 없으면 null(측면 미측정 등) */
  function emptyResult(method, device) {
    return {
      pd: null,
      face_width: null,
      nose_height: null,
      nose_angle: null,
      ear_left: null,
      ear_right: null,
      wrap_angle: null,
      pow: null, // Position of Wear 7요소 (리그/정밀에서만)
      confidence: 0,
      method: method || "iris_scale", // truedepth | iris_scale | rig_stereo
      device: device || "phone", // phone | ipad | rig
      provisional: true,
      qc: { passed: false, reasons: [] }
    };
  }

  // 촬영 조건 선별용 초기값. 절대 거리, 주시 방향, 광학 허용오차가 아니다.
  function inspect(L,W,H) {
    var indices=[1,10,152,234,454,468,469,471,473,474,476,159,145,386,374];
    if(!L || !indices.every(i=>L[i] && Number.isFinite(L[i].x) && Number.isFinite(L[i].y)))
      return {reason:"얼굴과 두 눈이 모두 보이게 해 주세요."};
    var p=estimatePose(L,W,H);
    var dx=(L[473].x-L[468].x)*W, dy=(L[473].y-L[468].y)*H;
    var roll=Math.atan2(Math.abs(dy),Math.abs(dx))*180/Math.PI;
    var fw=D(L[234],L[454],W,H);
    var right=D(L[469],L[471],W,H), left=D(L[474],L[476],W,H);
    var iris=(right+left)/2;
    if (Math.abs((L[468].x+L[473].x)/2-.5)>.16 ||
        Math.abs((L[468].y+L[473].y)/2-.46)>.19)
      return {reason:"두 눈을 화면 중앙에 맞춰 주세요."};
    if (fw/W>.86 || L[234].x<.025 || L[454].x>.975)
      return {reason:"얼굴이 너무 큽니다. 조금 멀리 움직여 주세요."};
    if(fw/W<.32 || Math.min(left,right)<=QC.irisPxMin)
      return {reason:"조금 가까이 오거나 조명을 밝게 해 주세요."};
    if(roll>5) return {reason:"두 눈을 수평으로 맞춰 주세요."};
    if(p.yaw>QC.yawMax || p.pitch>QC.pitchMax)
      return {reason:"카메라를 눈높이에 두고 정면을 봐 주세요."};
    if(Math.min(D(L[159],L[145],W,H),D(L[386],L[374],W,H))<iris*.22)
      return {reason:"두 눈을 자연스럽게 떠 주세요."};
    if(Math.abs(right-left)/iris>.18) return {reason:"양쪽 홍채 인식이 다릅니다. 반사광과 자세를 확인하세요."};
    return {pd:Math.hypot(dx,dy)*IRIS_MM/iris,fw:fw*IRIS_MM/iris,iris,roll,yaw:p.yaw,pitch:p.pitch};
  }
  function summarize(samples,device){
    if(samples.length<QC.minSamples) return {reason:"연속 표본이 부족합니다. 다시 촬영하세요."};
    var pd=samples.map(x=>x.pd), widths=samples.map(x=>x.fw);
    var center=med(pd.slice()), face=med(widths.slice()), std=stdev(pd);
    if(!Number.isFinite(std) || !Number.isFinite(face) || std>1.25 || stdev(widths)>3)
      return {reason:"값이 흔들립니다. 거리와 시선을 고정하고 다시 재세요."};
    if(center<QC.pdMin || center>QC.pdMax || face<QC.faceWidthMin || face>QC.faceWidthMax)
      return {reason:"추정 범위를 벗어났습니다. 직접 측정해 주세요."};
    var out=emptyResult('iris_scale',device);
    out.pd=+center.toFixed(1); out.face_width=+face.toFixed(1); out.pd_std=+std.toFixed(2);
    out.confidence=scoreConfidence({n:samples.length,irisPx:med(samples.map(x=>x.iris)),
      yaw:Math.max(...samples.map(x=>x.yaw)),pitch:Math.max(...samples.map(x=>x.pitch)),pdStd:std,method:'iris_scale'});
    out.qc={passed:true,reasons:[],frames:samples.length,face_std:+stdev(widths).toFixed(2)};
    out.provisional=true;
    return out;
  }
  var active=null;
  function cancel(){if(active) active('촬영을 취소했습니다.');}
  if(window.addEventListener){
    window.addEventListener('pagehide',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  }
  function measureWebcam(opts,onDone,onErr,onStat){
    var vid=document.getElementById('camVid'), stream, timer, frame, ended=false;
    if(active) return onErr && onErr('촬영 중입니다. 완료 후 다시 눌러 주세요.');
    if(!vid || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      return onErr && onErr('카메라와 보안 연결을 확인해 주세요.');
    function stop(s){if(s)s.getTracks().forEach(t=>t.stop());}
    function finish(error,result){
      if(ended)return;
      ended=true; clearTimeout(timer); if(frame) cancelAnimationFrame(frame);
      stop(stream); vid.srcObject=null; vid.style.display='none'; active=null;
      if(error){if(onErr)onErr(error);return;}
      if(onDone)onDone(result);
    }
    active=finish;
    timer=setTimeout(()=>finish('준비 시간이 길어집니다. 연결과 카메라 권한을 확인하세요.'),30000);
    async function start(){
      var ok=await ensureModel();
      if(ended)return;
      if(!ok) return finish('분석 모델을 열 수 없습니다. 인터넷 연결을 확인하거나 직접 입력하세요.');
      var s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false});
      if(ended){stop(s);return;}
      stream=s; vid.srcObject=s; vid.style.display='block';
      await vid.play();
      if(ended)return;
      clearTimeout(timer);
      var samples=[],last=-1,reason='얼굴을 중앙에 맞춰 주세요.', first=0;
      timer=setTimeout(()=>finish('촬영 미완료 · '+reason),10000);
      function loop(){
        if(ended)return;
        try{
          if(vid.readyState>=2 && vid.currentTime!==last && vid.videoWidth && vid.videoHeight){
            last=vid.currentTime;
            var now=performance.now(), r=landmarker.detectForVideo(vid,now), faces=r.faceLandmarks||[];
            var a=faces.length>1?{reason:'한 사람만 화면에 들어오게 해 주세요.'}:inspect(faces[0],vid.videoWidth,vid.videoHeight);
            if(a.reason){
              samples=[];reason=a.reason;
            }else{
              if(!samples.length) first=now;
              samples.push(a);
              if(samples.length>45)samples.shift();
              reason='거리와 시선을 유지하세요. 유효 프레임 '+samples.length+'개';
              if(samples.length>=QC.minSamples && now-first>=1100){
                var out=summarize(samples,(opts&&opts.device)||'phone');
                if(!out.reason)return finish(null,out);
                reason=out.reason;samples=[];
              }
            }
            if(onStat)onStat(reason);
          }
          frame=requestAnimationFrame(loop);
        }catch(e){finish('영상 분석이 중단됐습니다. 다시 촬영하세요.');}
      }
      loop();
    }
    start().catch(e=>finish(e.name==='NotAllowedError'?'브라우저에서 카메라 접근을 허용하세요.':'카메라를 시작할 수 없습니다. 다른 앱의 카메라를 닫고 다시 시도하세요.'));
  }

  /* ---------------- 서버 제출 (설계서 §4 API) ---------------- */
  function submit(customerId, result, meta) {
    meta = meta || {};
    // 영상/프레임은 애초에 result에 없음 — 수치+메타만.
    var body = {
      customer_id: customerId,
      device: result.device,
      method: result.method,
      pd: result.pd,
      face_width: result.face_width,
      nose_height: result.nose_height,
      nose_angle: result.nose_angle,
      ear_left: result.ear_left,
      ear_right: result.ear_right,
      wrap_angle: result.wrap_angle,
      pow: result.pow,
      confidence: result.confidence,
      provisional: result.provisional,
      store: meta.store || null,
      operator: meta.operator || null,
      session_id: meta.session_id || null
    };
    return fetch("/api/measure/sessions/" + (meta.session_id || "adhoc") + "/result", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.ok ? r.json() : Promise.reject(r.status);
    });
  }

  /* ---------------- 정식 인터페이스 ---------------- */
  window.BVMeasure = {
    __ready: function () {
      return !!window.__bvFaceReady;
    },
    cancel: cancel,
    measure: measureWebcam, // (opts, onDone, onErr, onStat)
    submit: submit
  };

  /* ---------------- 하위호환 shim (기존 customer.html) ----------------
     기존 코드는 onDone에 {pd, faceWidth}만 기대. 스키마를 축약해 전달하되
     내부적으로는 v0.3 result를 window.__bvLastResult에 보관. */
  window.bvFaceMeasure = function (onDone, onErr, onStat, opts) {
    measureWebcam(
      opts || {},
      function (res) {
        window.__bvLastResult = res;
        if (res.qc && res.qc.passed === false && res.face_width == null) {
          // QC 실패: measureWebcam이 이미 onErr를 불렀으므로 여기서는 다시 부르지 않는다 (09.24, 안내 두 번 뜨던 문제)
          return;
        }
        onDone &&
          onDone({
            pd: res.pd,
            faceWidth: res.face_width,
            confidence: res.confidence,
            provisional: res.provisional
          });
      },
      onErr,
      onStat
    );
  };
})();
