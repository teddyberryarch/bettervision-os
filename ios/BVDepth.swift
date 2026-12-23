import SwiftUI
import ARKit
import AVFoundation
import Vision
import ImageIO
import UIKit

import WebKit

// Offline reuse of the OS screens. No HTTP, customer identity or shared cookies.
struct LocalResult: Identifiable {
    let id = UUID()
    let packet: DepthPacket
}

struct LocalOS: UIViewRepresentable {
    let packet: DepthPacket
    final class Gate: NSObject, WKNavigationDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.request.url?.isFileURL == true && action.navigationType == .other ? .allow : .cancel)
        }
    }
    func makeCoordinator() -> Gate { Gate() }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let page = packet.kind == "shape" ? "try-on" : "td-lab"
        let json = String(data:(try? JSONEncoder().encode(packet)) ?? Data(),encoding:.utf8) ?? "null"
        config.userContentController.addUserScript(WKUserScript(source:"window.BVNativeResult = \(json);",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        if let scriptURL = Bundle.main.url(forResource:"depth-link",withExtension:"js"),
           let source = try? String(contentsOf:scriptURL,encoding:.utf8) {
            config.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        let web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = context.coordinator
        if let file = Bundle.main.url(forResource:page,withExtension:"html") {
            web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
        } else {
            web.loadHTMLString("<p>OS 화면을 찾을 수 없습니다. 앱을 다시 빌드하세요.</p>",baseURL:nil)
        }
        return web
    }
    func updateUIView(_ webView: WKWebView,context:Context) {}
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor final class Transfer: ObservableObject {
    @Published var match = ""
    @Published var status = ""
    @Published var busy = false
    private var ticket = ""
    private var kind = ""
    private var task: Task<Void,Never>?
    private var generation = UUID()
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 10
        return URLSession(configuration:config,delegate:NoRedirect(),delegateQueue:nil)
    }()
    var paired: Bool { !ticket.isEmpty }
    func clear() {
        generation = UUID()
        task?.cancel()
        task = nil
        match = ""
        kind = ""
        ticket = ""
        busy = false
        status = ""
    }
    private func post(_ path:String, body:[String:Any]) async throws -> [String:Any] {
        let host = "https://bettervision-os-production.up.railway.app"
        guard let url = URL(string:host+"/api/depth/"+path) else { throw URLError(.badURL) }
        var req = URLRequest(url:url)
        req.httpMethod = "POST"
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject:body)
        let (data,response) = try await session.data(for:req)
        let code = (response as? HTTPURLResponse)?.statusCode
        if code == 409 { throw URLError(.userAuthenticationRequired) }
        if code == 410 { throw URLError(.resourceUnavailable) }
        guard code == 200, let result = try JSONSerialization.jsonObject(with:data) as? [String:Any],
              result["ok"] as? Bool == true else { throw URLError(.badServerResponse) }
        return result
    }
    func pair(pin:String,shape:Bool) {
        clear()
        let id = generation
        kind = shape ? "shape" : "pd"
        busy = true
        status = "매장 연결 중"
        task = Task {
            defer { if generation==id { busy=false } }
            do {
                let r = try await post("pair",body:["pin":pin,"kind":kind])
                guard generation==id else { return }
                guard let key=r["ticket"] as? String,key.count==43,let value=r["match"] as? String,value.count==4 else { throw URLError(.badServerResponse) }
                ticket=key
                match=value
                status="PC에서 같은 번호를 승인한 뒤 측정하세요."
            } catch {
                if generation==id {status="매장 연결 실패 · 번호, 모드, 서버 배포 상태를 확인하세요."}
            }
        }
    }
    func send(_ packet:DepthPacket) {
        guard paired, kind==packet.kind, !busy else { return }
        let id = generation
        busy=true
        status="측정 코드 전송 중"
        task = Task {
            defer { if generation==id { busy=false } }
            do {
                _ = try await post("push",body:["ticket":ticket,"codes":packet.codes])
                guard generation==id else { return }
                ticket=""
                match=""
                status="서버 접수 완료 · PC 수신을 확인하세요."
            } catch {
                guard generation==id else { return }
                if (error as? URLError)?.code == .userAuthenticationRequired {
                    status="PC에서 번호를 승인하고 다시 전송하세요."
                } else {
                    status="수신 여부를 PC에서 확인하세요. 만료 시 다시 연결하세요."
                }
            }
        }
    }
}

final class Reader: NSObject, ObservableObject, ARSessionDelegate {
    @Published var message = "안경을 벗고 세로로 들어 주세요."
    @Published var active = false
    @Published var shapeMode = true
    @Published var shapeCode = ""
    private var shapes: [FaceProfile] = []
    private var faceID: UUID?
    var required: Int { shapeMode ? 5 : Burst.required }
    func reset() {
        codes.removeAll()
        shapeCode = ""
        depthFrames = 0
        peak = 0
        message = "안경을 벗고 세로로 들어 주세요."
    }
    @Published var codes: [String] = []
    @Published var count = 0
    @Published var depthFrames = 0
    @Published var peak = 0
    private let session = ARSession()
    private var runID = UUID()
    private var last = -Double.infinity
    private var burst = Burst()
    private var reason = "얼굴을 화면 중앙에 맞춰 주세요."

    func start() {
        guard !active, (shapeMode ? shapeCode.isEmpty : codes.count < 3) else { return }
        guard ARFaceTrackingConfiguration.isSupported,
              AVCaptureDevice.default(.builtInTrueDepthCamera, for: .video, position: .front) != nil else {
            message = "전면 TrueDepth 카메라가 필요합니다."; return
        }
        switch AVCaptureDevice.authorizationStatus(for:.video) {
        case .authorized: break
        case .notDetermined:
            AVCaptureDevice.requestAccess(for:.video) { ok in
                DispatchQueue.main.async { self.message = ok ? "준비됐습니다. 측정을 눌러 주세요." : "설정에서 카메라 접근을 허용해 주세요." }
            }
            return
        default: message = "설정에서 카메라 접근을 허용해 주세요."; return
        }
        let id = UUID()
        runID = id
        shapes.removeAll()
        faceID = nil
        depthFrames = 0
        peak = 0
        count = 0
        last = -Double.infinity
        burst = Burst()
        reason = "눈높이에 맞춰 주세요."
        message = reason
        active = true
        session.delegateQueue = DispatchQueue.main
        session.delegate = self
        let config = ARFaceTrackingConfiguration()
        config.maximumNumberOfTrackedFaces = min(2, ARFaceTrackingConfiguration.supportedNumberOfTrackedFaces)
        session.run(config, options: [.resetTracking, .removeExistingAnchors])
        DispatchQueue.main.asyncAfter(deadline:.now()+15) { [weak self] in
            guard let self = self, self.active, self.runID == id else { return }
            self.stop(self.depthFrames == 0 ? "깊이 프레임이 없습니다. 전면 센서를 확인하세요." : "시간 초과 · " + self.reason)
        }
    }
    func stop(_ text: String) {
        active = false
        shapes.removeAll()
        faceID = nil
        session.pause()
        session.delegate = nil
        message = text
        count = 0
        burst = Burst()
    }
    func sessionWasInterrupted(_ session: ARSession) { stop("중단됐습니다. 다시 시작해 주세요.") }
    func session(_ session: ARSession, didFailWithError error: Error) { stop(error.localizedDescription) }

    private func depth(_ p: Point, _ map: CVPixelBuffer) -> Double? {
        let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map)
        guard (0.03...0.97).contains(p.x), (0.03...0.97).contains(p.y) else { return nil }
        let x = Int(p.x * Double(w)), y = Int(p.y * Double(h))
        guard x >= 2, x+2 < w, y >= 2, y+2 < h,
              let base = CVPixelBufferGetBaseAddress(map) else { return nil }
        var values = [Double]()
        for row in (y-2)...(y+2) {
            let pixels = base.advanced(by:row * CVPixelBufferGetBytesPerRow(map)).assumingMemoryBound(to: Float32.self)
            for i in (x-2)...(x+2) { values.append(Double(pixels[i]) * 1000) }
        }
        return Reading.surface(values)
    }

    private func sample(_ frame: ARFrame, _ data: AVDepthData) -> Reading? {
        reason = "화면에 한 명만 나오게 해 주세요."
        let faces = frame.anchors.compactMap { $0 as? ARFaceAnchor }
        guard faces.count == 1, let face = faces.first, face.isTracked else { return nil }
        reason = "눈을 편하게 뜨고 점을 봐 주세요."
        guard (face.blendShapes[.eyeBlinkLeft]?.doubleValue ?? 1) < 0.35,
              (face.blendShapes[.eyeBlinkRight]?.doubleValue ?? 1) < 0.35 else { return nil }
        let transform = frame.displayTransform(for:.portrait,viewportSize:CGSize(width:360,height:640))
        guard abs(transform.b) > abs(transform.a) else { reason = "세로 방향을 확인해 주세요."; return nil }
        let cw = transform.b > 0
        let image = frame.capturedImage
        let request = VNDetectFaceLandmarksRequest()
        let handler = VNImageRequestHandler(cvPixelBuffer:image, orientation:cw ? .right : .left, options:[:])
        reason = "눈 주변 조명과 얼굴 위치를 확인해 주세요."
        do { try handler.perform([request]) } catch { return nil }
        guard let observations = request.results, observations.count == 1, let f = observations.first,
              let l = f.landmarks?.leftPupil?.normalizedPoints.first,
              let r = f.landmarks?.rightPupil?.normalizedPoints.first else { return nil }
        reason = "고개를 정면으로 바로 세워 주세요."
        guard let yaw = f.yaw, let roll = f.roll,
              abs(yaw.doubleValue) < 0.14, abs(roll.doubleValue) < 0.14,
              abs(f.pitch?.doubleValue ?? 0) < 0.17 else { return nil }
        func raw(_ p: CGPoint) -> Point {
            let box = f.boundingBox
            return Point(x:Double(box.minX+p.x*box.width),y:Double(box.minY+p.y*box.height)).raw(clockwise:cw)
        }
        let a = raw(l), b = raw(r)
        reason = "깊이 신호를 확인 중입니다."
        guard data.depthDataAccuracy == .absolute else { reason = "절대 거리 데이터가 없습니다."; return nil }
        let map = data.converting(toDepthDataType:kCVPixelFormatType_DepthFloat32).depthDataMap
        let w = Double(CVPixelBufferGetWidth(image)), h = Double(CVPixelBufferGetHeight(image))
        let dw = Double(CVPixelBufferGetWidth(map)), dh = Double(CVPixelBufferGetHeight(map))
        guard abs(dw*h/(dh*w)-1) < 0.02, CVPixelBufferLockBaseAddress(map,.readOnly) == kCVReturnSuccess else { return nil }
        defer { CVPixelBufferUnlockBaseAddress(map,.readOnly) }
        guard let z1 = depth(a,map), let z2 = depth(b,map) else { return nil }
        reason = "정면에서 약 40 cm를 유지해 주세요."
        let k = frame.camera.intrinsics
        return Reading.estimate(a,b,z1:z1,z2:z2,width:w,height:h,fx:Double(k.columns.0.x),fy:Double(k.columns.1.y))
    }
    private func readProfile(_ frame: ARFrame, _ data: AVDepthData) {
        let faces = frame.anchors.compactMap { $0 as? ARFaceAnchor }
        guard faces.count == 1, let face = faces.first, face.isTracked, data.depthDataAccuracy == .absolute else {
            shapes.removeAll()
            faceID = nil
            count = 0
            reason = "한 명만 정면을 향해 주세요."
            message = reason
            return
        }
        if face.identifier != faceID { shapes.removeAll(); faceID = face.identifier }
        let left = face.leftEyeTransform.columns.3, right = face.rightEyeTransform.columns.3
        let x = Double(left.x + right.x)/2, y = Double(left.y + right.y)/2
        let mesh = face.geometry
        guard let profile = FaceProfile.sample(mesh.vertices,mesh.triangleIndices,x:x,y:y) else {
            shapes.removeAll()
            count = 0
            reason = "눈과 코 주변을 가리지 말고 정면을 봐 주세요."
            message = reason
            return
        }
        shapes.append(profile)
        count = shapes.count
        peak = max(peak,count)
        reason = "정면을 유지해 주세요."
        message = reason
        if let code = FaceProfile.pack(shapes) {
            shapeCode = code
            stop("얼굴 단면을 읽었습니다.")
        }
    }
    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        let timestamp = frame.capturedDepthDataTimestamp
        guard active, timestamp.isFinite, timestamp > 0, timestamp-last >= 0.085,
              abs(frame.timestamp-timestamp) <= 0.035, let data = frame.capturedDepthData else { return }
        if timestamp-last > 0.45 { shapes.removeAll() }
        last = timestamp
        depthFrames += 1
        if shapeMode {
            readProfile(frame,data)
            return
        }
        guard let reading = autoreleasepool(invoking: { self.sample(frame,data) }) else {
            message = reason
            burst = Burst()
            count = 0
            return
        }
        let code = burst.append(reading,at:last)
        count = burst.readings.count
        peak = max(peak,count)
        reason = "휴대폰을 가만히 유지해 주세요."
        message = reason
        if let code = code {
            codes.append(code)
            stop(codes.count == 3 ? "동공 간격 세 번을 측정했습니다." : "폰을 내렸다가 같은 위치에서 다시 측정하세요.")
        }
    }
}

@main struct BVDepthApp: App {
    @StateObject private var reader = Reader()
    @Environment(\.scenePhase) private var phase
    @StateObject private var transfer = Transfer()
    @State private var pin = ""
    @State private var local: LocalResult?
    @State private var pairing = false
    private var packet: DepthPacket? {
        DepthPacket(shape:reader.shapeMode,profile:reader.shapeCode,readings:reader.codes)
    }
    private func resetVisit() {
        transfer.clear()
        reader.reset()
        pin = ""
        pairing = false
        local = nil
    }
    @ViewBuilder private var connection: some View {
        if !reader.active {
            if transfer.paired {
                Text("확인번호 " + transfer.match).font(.headline)
                if let result=packet, !transfer.busy {
                    Button("다시 전송") { transfer.send(result) }
                }
                Button("연결 해제") { transfer.clear() }
            } else if !transfer.busy && packet==nil && reader.codes.isEmpty {
                Button("매장 PC 연결 (선택)") { pin=""; pairing=true }
            }
            if !transfer.status.isEmpty { Text(transfer.status).font(.footnote) }
            if let result=packet {
                Button("이 기기에서 OS 결과 보기") { local=LocalResult(packet:result) }
            }
        }
    }
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(red:0.98, green:0.97, blue:0.95).ignoresSafeArea()
                ScrollView {
                VStack(spacing:8) {
                    Text("BETTERVISION   /   DEPTH  03").font(.caption).tracking(2)
                    Picker("측정",selection:$reader.shapeMode) {
                        Text("3D 얼굴 단면").tag(true)
                        Text("동공 간격").tag(false)
                    }.pickerStyle(.segmented).disabled(reader.active || transfer.busy)
                    .onChange(of:reader.shapeMode) { _ in resetVisit() }
                    Text("실험 전용 · 원거리 PD 및 주문용 사용 금지").font(.footnote)
                    Text("폰을 눈높이 약 40 cm에 두고 중앙 점을 봐 주세요.").font(.footnote)
                    Text(reader.message).multilineTextAlignment(.center).font(.callout)
                    ProgressView(value:Double(reader.count),total:Double(reader.required))
                    Text("깊이 표본 \(reader.depthFrames)   ·   최대 연속 유효 \(reader.peak) / \(reader.required)").font(.caption)
                    connection
                    if reader.active { Color.clear.frame(height:150) }
                    if !reader.active {
                        if !reader.shapeCode.isEmpty {
                            Text(reader.shapeCode).font(.system(.callout,design:.monospaced)).minimumScaleFactor(0.7).lineLimit(1)
                            Text("얼굴 모델의 단면이며 실측 치수와 다를 수 있습니다.").font(.caption)
                        }
                        ForEach(reader.codes.indices, id:\.self) { i in
                            VStack(spacing:1) {
                                Text("\(i+1)회   " + Burst.display(reader.codes[i])).font(.footnote)
                                Text(reader.codes[i]).font(.system(.callout,design:.monospaced))
                            }
                        }
                    }
                    if reader.active {
                        Button("중단") { reader.stop("측정을 중단했습니다.") }.buttonStyle(.bordered)
                    } else {
                        if reader.shapeMode {
                            if reader.shapeCode.isEmpty {
                                Button("3D 단면 한 번에 읽기") { reader.start() }.buttonStyle(.borderedProminent).disabled(transfer.busy)
                            } else {
                                HStack(spacing:20) {
                                    ShareLink(item:reader.shapeCode) { Text("단면 코드 공유") }
                                    Button("지우기") { resetVisit() }
                                }
                            }
                        } else if reader.codes.count < 3 {
                            Button("\(reader.codes.count+1)회차 측정") { reader.start() }.buttonStyle(.borderedProminent).disabled(transfer.busy)
                        }
                        if !reader.codes.isEmpty {
                            HStack(spacing:26) {
                                ShareLink(item:reader.codes.joined(separator:"\n")) { Text("숫자 코드 공유") }
                                Button("모두 지우기") { resetVisit() }
                            }
                        }
                    }
                    Text("모드 변경 시 결과 삭제 · 영상은 기기에서만 처리").font(.caption)
                }.padding(18)
                }.scrollDisabled(reader.active)
                if reader.active { Circle().frame(width:13,height:13).allowsHitTesting(false) }
            }.foregroundColor(.black).tint(Color(red:0.46,green:0.34,blue:0.18))
            .onChange(of:packet) { result in
                guard let result=result else { return }
                if transfer.paired { transfer.send(result) }
                else { local=LocalResult(packet:result) }
            }
            .sheet(item:$local) { result in
                VStack {
                    Button("측정으로 돌아가기") { local=nil }.padding(.top)
                    LocalOS(packet:result.packet)
                }
            }
            .sheet(isPresented:$pairing) {
                VStack(spacing:16) {
                    Text("매장 PC와 한 번 연결").font(.title2)
                    Text("같은 측정 모드에서 PC의 12자리 번호를 입력하세요. 연결하면 측정 직후 숫자 코드만 베러비전 서버로 자동 전송합니다.")
                    TextField("연결번호",text:$pin).keyboardType(.numberPad).textFieldStyle(.roundedBorder)
                    Button("연결하고 자동 전송 허용") {
                        let number=pin
                        pin=""
                        pairing=false
                        transfer.pair(pin:number,shape:reader.shapeMode)
                    }.disabled(pin.count != 12 || !pin.allSatisfy { $0.isNumber })
                    Button("취소") { pin=""; pairing=false }
                }.padding()
            }
            .onChange(of:phase) { p in if p != .active && reader.active { reader.stop("다시 시작해 주세요.") }; if p == .background { transfer.clear(); pin="" } }
        }
    }
}
