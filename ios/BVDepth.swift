import SwiftUI
import ARKit
import AVFoundation
import Vision
import ImageIO
import UIKit
import CoreImage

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

// A single, local-only acquisition. No images, depth maps, identifiers or
// handoff tokens in this payload. Mesh sections are not a physical head width.
struct FitSnapshot: Encodable {
    var format = "BV-FIT-1"
    var landmarks: [String:Double]? = nil
    let samples: Int
    let gapMM, distanceMM, rangeMM, width8MM, width14MM, relief8MM, relief14MM: Double
    var json: String {
        guard let data = try? JSONEncoder().encode(self) else { return "" }
        return String(decoding:data,as:UTF8.self)
    }
}

enum LandmarkMode: String, CaseIterable {
    case nose, temples, leftEar, rightEar
    var title: String {
        switch self {
        case .nose: return "코받침 두 점"
        case .temples: return "양쪽 관자놀이"
        case .leftEar: return "왼쪽 눈꼬리~귀"
        case .rightEar: return "오른쪽 눈꼬리~귀"
        }
    }
    var prompt: String {
        switch self {
        case .nose: return "정면에서 코받침이 닿을 두 지점을 표시합니다."
        case .temples: return "정면에서 좌우 관자놀이의 같은 높이를 표시합니다."
        case .leftEar: return "본인 왼쪽이 보이게 돌려 눈 바깥꼬리와 귀 위 지지점을 표시합니다."
        case .rightEar: return "본인 오른쪽이 보이게 돌려 눈 바깥꼬리와 귀 위 지지점을 표시합니다."
        }
    }
    var range: ClosedRange<Double> {
        switch self {
        case .nose: return 4...55
        case .temples: return 80...215
        default: return 35...170
        }
    }
}

// Both taps refer to one synchronized, unmirrored image. Copy depth into an
// ephemeral array instead of holding camera buffers while the user marks points.
struct MarkFrame {
    let image: UIImage
    let clockwise: Bool
    let width, height: Int
    let depthMM: [Double]
    let k: simd_float3x3
    let size: CGSize
    func position(_ p: CGPoint) -> SIMD3<Double>? {
        let x=Double(p.x), y=Double(p.y)
        let u=clockwise ? y : 1-y, v=clockwise ? 1-x : x
        let ix=Int(u*Double(width)), iy=Int(v*Double(height))
        guard ix>=2, ix+2<width, iy>=2, iy+2<height else { return nil }
        var patch=[Double]()
        for j in iy-2...iy+2 {
            for i in ix-2...ix+2 { patch.append(depthMM[j*width+i]) }
        }
        guard let z=Reading.surface(patch), (250...550).contains(z),
              k.columns.0.x>0, k.columns.1.y>0 else { return nil }
        let xx=(u*Double(size.width)-Double(k.columns.2.x))*z/Double(k.columns.0.x)
        let yy=(v*Double(size.height)-Double(k.columns.2.y))*z/Double(k.columns.1.y)
        return SIMD3<Double>(xx,yy,z)
    }
}

final class Reader: NSObject, ObservableObject, ARSessionDelegate {
    @Published var message = "안경을 벗고 세로로 들어 주세요."
    @Published var active = false
    @Published var combined = true
    @Published private(set) var preview: UIImage?
    @Published private(set) var signal = ""
    @Published private(set) var sensorInfo = ""
    private let renderer = CIContext(options: [.cacheIntermediates:false])
    private var previewTime = -Double.infinity
    private var receivedDepth = false
    private var successfulSampleTime = -Double.infinity
    // Copy a reduced preview, never keep the camera pixel buffer or ARFrame.
    private func updatePreview(_ frame: ARFrame) {
        guard frame.timestamp - previewTime >= 0.15 else { return }
        previewTime = frame.timestamp
        autoreleasepool {
            let orientation = frame.displayTransform(for:.portrait, viewportSize:CGSize(width:360,height:640))
            let source = CIImage(cvPixelBuffer:frame.capturedImage)
                .oriented(orientation.b > 0 ? .right : .left)
            let scale = min(1.0, 420.0 / max(1.0, source.extent.width))
            let small = source.transformed(by:CGAffineTransform(scaleX:scale,y:scale))
            if let cg = renderer.createCGImage(small,from:small.extent) {
                preview = UIImage(cgImage:cg)
            }
        }
        if frame.timestamp - successfulSampleTime > 0.6 {
            signal = receivedDepth ? "깊이 동기화 대기 중" : "깊이 신호 대기 중"
        }
    }

    // A separate centre-patch reading shows whether depth is working, even
    // before the pupil detector locks. Never use it as pupil depth.
    private func checkDepth(_ data:AVDepthData, at time:Double) {
        let map = data.converting(toDepthDataType:kCVPixelFormatType_DepthFloat32).depthDataMap
        let size = String(CVPixelBufferGetWidth(map)) + " × " + String(CVPixelBufferGetHeight(map))
        if data.depthDataAccuracy != .absolute {
            sensorInfo = "상대 깊이 · " + size
            signal = "절대 거리 수신 대기 중"
            return
        }
        sensorInfo = "절대 깊이 · " + size
        successfulSampleTime = time
        signal = "깊이 수신 중 · 얼굴을 중앙에 맞추세요."
        guard CVPixelBufferLockBaseAddress(map,.readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(map,.readOnly) }
        if let mm = depth(Point(x:0.5,y:0.5),map) {
            signal = String(format:"화면 중앙까지 약 %.0f cm",mm/10)
        }
    }
    @Published var snapshot: FitSnapshot?
    @Published var shapeMode = true
    @Published var shapeCode = ""
    private var shapes: [FaceProfile] = []
    private var faceID: UUID?
    var required: Int { !combined && shapeMode ? 5 : Burst.required }
    @Published var extra: LandmarkMode?
    @Published var frozen: MarkFrame?
    @Published var marks: [CGPoint] = []
    @Published var proposed: Double?
    private var freezeNext=false
    func beginMark(_ item:LandmarkMode) {
        guard snapshot != nil, !active else { return }
        clearMark()
        extra=item
        start()
        message=item.prompt
    }
    func clearMark() {
        if active { stop("") }
        freezeNext=false
        extra=nil
        frozen=nil
        marks=[]
        proposed=nil
        message=""
    }
    func freeze() {
        guard active, extra != nil else { return }
        freezeNext=true
        message="동기화된 깊이 신호를 기다립니다."
    }
    private func takeMark(_ frame:ARFrame,_ data:AVDepthData) {
        guard freezeNext, data.depthDataAccuracy == .absolute else { return }
        let faces=frame.anchors.compactMap { $0 as? ARFaceAnchor }.filter { $0.isTracked }
        guard faces.count == 1 else { message="한 사람만 나오도록 정면 쪽으로 조금 돌려 주세요.";return }
        let pixel=frame.capturedImage
        let size=CGSize(width:CVPixelBufferGetWidth(pixel),height:CVPixelBufferGetHeight(pixel))
        let map=data.converting(toDepthDataType:kCVPixelFormatType_DepthFloat32).depthDataMap
        let w=CVPixelBufferGetWidth(map),h=CVPixelBufferGetHeight(map)
        let orientation=frame.displayTransform(for:.portrait, viewportSize:CGSize(width:360,height:640))
        guard abs(orientation.b)>abs(orientation.a),
              abs(CGFloat(w)*size.height/(CGFloat(h)*size.width)-1)<0.02,
              CVPixelBufferLockBaseAddress(map,.readOnly)==kCVReturnSuccess else { return }
        defer {CVPixelBufferUnlockBaseAddress(map,.readOnly)}
        guard let address=CVPixelBufferGetBaseAddress(map) else {return}
        let cw=orientation.b>0
        let ci=CIImage(cvPixelBuffer:pixel).oriented(cw ? .right : .left)
        guard let img=renderer.createCGImage(ci,from:ci.extent) else {return}
        var mm=[Double]();mm.reserveCapacity(w*h)
        for row in 0..<h {
            let a=address.advanced(by:row*CVPixelBufferGetBytesPerRow(map)).assumingMemoryBound(to:Float32.self)
            for i in 0..<w {mm.append(Double(a[i])*1000)}
        }
        frozen=MarkFrame(image:UIImage(cgImage:img),clockwise:cw,width:w,height:h,depthMM:mm,k:frame.camera.intrinsics,size:size)
        freezeNext=false
        stop("사진에서 두 점을 차례로 눌러 주세요.")
    }
    func mark(_ p:CGPoint) {
        guard let m=frozen,let item=extra else {return}
        if marks.count==2 { marks=[];proposed=nil }
        guard let b=m.position(p) else {message="깊이가 불안정합니다. 윤곽선 안쪽을 다시 눌러 주세요.";return}
        if let q=marks.first,let a=m.position(q) {
            let d=simd_distance(a,b)
            guard item.range.contains(d) else {message="두 번째 지점을 다시 확인하세요.";return}
            proposed=(d*10).rounded()/10
            message="두 점의 직선거리입니다. 조제용 치수로 사용하지 마세요."
        } else {message="두 번째 점을 눌러 주세요."}
        marks.append(p)
    }
    func acceptMark() {
        guard let item=extra,let d=proposed,var result=snapshot else {return}
        var values=result.landmarks ?? [:]
        values[item.rawValue]=d
        result.format="BV-FIT-2"
        result.landmarks=values
        snapshot=result
        clearMark()
    }
    func reset() {
        clearMark()
        if active { stop("") }
        preview = nil
        sensorInfo = ""
        signal = ""
        snapshot = nil
        count = 0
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
        guard !active, (snapshot == nil || extra != nil), (shapeMode ? shapeCode.isEmpty : codes.count < 3) else { return }
        guard ARFaceTrackingConfiguration.isSupported,
              AVCaptureDevice.default(.builtInTrueDepthCamera, for: .video, position: .front) != nil else {
            message = "전면 TrueDepth 카메라가 필요합니다."; return
        }
        switch AVCaptureDevice.authorizationStatus(for:.video) {
        case .authorized: break
        case .notDetermined:
            AVCaptureDevice.requestAccess(for:.video) { ok in
                DispatchQueue.main.async { if ok && UIApplication.shared.applicationState == .active { self.start() } else { self.message = ok ? "준비됐습니다. 측정을 눌러 주세요." : "설정에서 카메라 접근을 허용해 주세요." } }
            }
            return
        default: message = "설정에서 카메라 접근을 허용해 주세요."; return
        }
        let id = UUID()
        runID = id
        receivedDepth = false
        previewTime = -Double.infinity
        successfulSampleTime = -Double.infinity
        signal = "깊이 신호 대기 중"
        sensorInfo = ""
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
            if self.depthFrames == 0 {
                self.stop(self.receivedDepth ? "영상과 깊이 시각이 맞지 않습니다." : "깊이 신호 없음 · 전면 센서를 확인하세요.")
            } else {
                self.stop("시간 초과 · " + self.reason)
            }
        }
    }
    func stop(_ text: String) {
        active = false
        preview = nil
        signal = ""
        renderer.clearCaches()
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
    private func discardPair() {
        burst = Burst()
        shapes.removeAll()
        count = 0
        message = reason
    }
    private func collectFit(_ frame: ARFrame, _ data: AVDepthData, _ t: Double) {
        guard let f = frame.anchors.compactMap({ $0 as? ARFaceAnchor }).first,
              let r = autoreleasepool(invoking: { self.sample(frame,data) }) else {
            discardPair()
            return
        }
        if faceID != f.identifier { discardPair(); faceID = f.identifier }
        reason = "약 40 cm 거리에서 두 눈과 코가 보이게 해 주세요."
        signal = String(format:"눈 주변까지 약 %.0f cm",r.distance/10)
        guard (350...450).contains(r.distance) else {
            reason = r.distance < 350 ? "폰을 조금 더 멀리 두세요." : "폰을 조금 더 가까이 두세요."
            discardPair()
            return
        }
        let a = f.leftEyeTransform.columns.3, b = f.rightEyeTransform.columns.3
        let mesh = f.geometry
        guard let profile = FaceProfile.sample(mesh.vertices,mesh.triangleIndices,
                    x:Double(a.x+b.x)/2, y:Double(a.y+b.y)/2) else { discardPair(); return }
        _ = burst.append(r,at:t)
        shapes.append(profile)
        // Keep only measurements from the exact same stable video frames.
        shapes = Array(shapes.suffix(burst.readings.count))
        count = shapes.count
        peak = max(peak,count)
        reason = "정면을 보며 잠시 멈춰 주세요."
        message = reason
        guard count == Burst.required else { return }
        let widths = shapes.map { $0.upper.width }
        let lower = shapes.map { $0.lower.width }
        let upperZ = shapes.map { $0.upper.relief }
        let lowerZ = shapes.map { $0.lower.relief }
        func span(_ a: [Double]) -> Double { (a.max() ?? 0) - (a.min() ?? 0) }
        guard [widths,lower,upperZ,lowerZ].allSatisfy({span($0) <= 3}) else {
            reason = "얼굴 단면이 흔들립니다. 정면을 유지해 주세요."
            discardPair()
            return
        }
        let gap = burst.readings.map { $0.gap }
        snapshot = FitSnapshot(samples:count,gapMM:Reading.median(gap),
            distanceMM:Reading.median(burst.readings.map { $0.distance }),rangeMM:span(gap),
            width8MM:Reading.median(widths),width14MM:Reading.median(lower),
            relief8MM:Reading.median(upperZ),relief14MM:Reading.median(lowerZ))
        stop("같은 깊이 프레임 12개에서 계산했습니다.")
    }
    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard active else { return }
        updatePreview(frame)
        guard let data = frame.capturedDepthData else { return }
        receivedDepth = true
        let timestamp = frame.capturedDepthDataTimestamp
        guard timestamp.isFinite, timestamp > 0, timestamp-last >= 0.085,
              abs(frame.timestamp-timestamp) <= 0.035 else { return }
        checkDepth(data,at:timestamp)
        if timestamp-last > 0.45 { shapes.removeAll(); burst = Burst(); count = 0 }
        last = timestamp
        depthFrames += 1
        if extra != nil { takeMark(frame,data); return }
        if combined { collectFit(frame,data,timestamp); return }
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

// No query parameters, URL fragments or shared pasteboard in this path.
// The only receiver is the production review form in a fresh WebKit session.
private struct ExamSheet: Identifiable {
    let id = UUID()
    let reading: FitSnapshot
}

private struct ExamView: UIViewRepresentable {
    let reading: FitSnapshot
    @Binding var status: String
    static let endpoint = URL(string: "https://bettervision-os-production.up.railway.app/refraction.html")!
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    @MainActor final class Coordinator: NSObject, WKNavigationDelegate {
        let owner: ExamView
        var delivered = false
        init(_ owner: ExamView) { self.owner = owner }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard action.targetFrame?.isMainFrame == true,
                  let u = action.request.url, u.scheme == "https", u.host == ExamView.endpoint.host,
                  u.port == nil, u.user == nil, u.password == nil,
                  ["/login.html","/refraction.html"].contains(u.path) else {
                decisionHandler(.cancel); return
            }
            decisionHandler(.allow)
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard let u = webView.url else { return }
            if u.path == "/login.html" { delivered = false; owner.status = "매장 계정으로 로그인하세요."; return }
            guard u == ExamView.endpoint, !delivered else { return }
            guard let data = try? JSONEncoder().encode(owner.reading.json) else { return }
            let encoded = String(decoding:data,as:UTF8.self)
            let script = "typeof window.receiveBVFit === 'function' && window.receiveBVFit(\(encoded))"
            webView.evaluateJavaScript(script) { [weak self] value, error in
                guard let self = self else { return }
                if error == nil, value as? Bool == true {
                    self.delivered = true
                    self.owner.status = "측정값을 불러왔습니다. 저장 전 손님을 확인하세요."
                } else {
                    self.owner.status = "연동 화면을 열지 못했습니다. 닫고 수치 복사를 이용하세요."
                }
            }
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            owner.status = "연결을 확인하고 다시 여세요."
        }
    }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = context.coordinator
        web.load(URLRequest(url:Self.endpoint,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:25))
        return web
    }
    func updateUIView(_ webView: WKWebView,context:Context) {}
}

@main struct BVDepthApp: App {
    @StateObject private var reader = Reader()
    @Environment(\.scenePhase) private var phase
    @StateObject private var transfer = Transfer()
    @State private var pin = ""
    @State private var local: LocalResult?
    @State private var pairing = false
    @State private var exam: ExamSheet?
    @State private var examStatus = ""
    @State private var copied = false
    @State private var mode = 0
    private var packet: DepthPacket? {
        DepthPacket(shape:reader.shapeMode,profile:reader.shapeCode,readings:reader.codes)
    }
    private func resetVisit() {
        transfer.clear()
        copied = false
        reader.reset()
        pin = ""
        pairing = false
        local = nil
    }
    @ViewBuilder private var connection: some View {
        if !reader.active && !reader.combined {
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
                    Text("BETTERVISION   /   DEPTH  07").font(.caption).tracking(2)
                    Picker("측정",selection:$mode) {
                        Text("한 번에 측정").tag(0)
                        Text("얼굴 단면").tag(1)
                        Text("동공 간격").tag(2)
                    }.pickerStyle(.segmented).disabled(reader.active || transfer.busy)
                    .onChange(of:mode) { value in
                        resetVisit()
                        reader.combined = value == 0
                        reader.shapeMode = value != 2
                    }
                    Text("실험 전용 · 원거리 PD 및 주문용 사용 금지").font(.footnote)
                    Text("폰을 눈높이 약 40 cm에 두고 중앙 점을 봐 주세요.").font(.footnote)
                    if reader.active { LiveDepth(reader:reader) }
                    if !reader.sensorInfo.isEmpty { Text(reader.sensorInfo).font(.caption.monospacedDigit()) }
                    Text(reader.message).multilineTextAlignment(.center).font(.callout)
                    ProgressView(value:Double(reader.count),total:Double(reader.required))
                    Text("깊이 표본 \(reader.depthFrames)   ·   최대 연속 유효 \(reader.peak) / \(reader.required)").font(.caption)
                    connection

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
                    if let item=reader.extra {
                        MarkPanel(reader:reader,item:item)
                    } else if reader.active {
                        Button("중단") { reader.stop("측정을 중단했습니다.") }.buttonStyle(.bordered)
                    } else if reader.combined {
                        if let fit = reader.snapshot {
                            FitSummary(fit:fit)
                            Text("선택 · 두 점 직접 표시 / 실험용").font(.caption)
                            ForEach(LandmarkMode.allCases,id: \.rawValue) { item in
                                Button(item.title + (fit.landmarks?[item.rawValue].map {String(format:"  %.1f mm",$0)} ?? "  +")) {
                                    copied=false
                                    reader.beginMark(item)
                                }
                            }
                            Button("측정값으로 OS 검안 기록 열기") {
                                examStatus = "베러비전 OS에 연결 중입니다."
                                exam = ExamSheet(reading:fit)
                            }.buttonStyle(.borderedProminent)
                            Text("수치만 검안 화면에 표시합니다. 서버에 저장하려면 직원 확인이 필요합니다.").font(.caption)
                            Button(copied ? "복사됨 · 모바일 데모에 붙여넣기" : "모바일 데모용 수치 복사") {
                                UIPasteboard.general.setItems([["public.utf8-plain-text":fit.json]],
                                    options:[.localOnly:true,.expirationDate:Date().addingTimeInterval(120)])
                                copied = true
                            }.buttonStyle(.borderedProminent)
                            Text("복사한 값은 이 기기에서 2분간 유지됩니다.").font(.caption)
                            Button("결과 지우기") { resetVisit() }
                        } else {
                            Button("TrueDepth 측정 시작") { reader.start() }.buttonStyle(.borderedProminent)
                        }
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
                }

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
            .sheet(item:$exam) { entry in
                VStack(spacing:8) {
                    HStack {
                        Text(examStatus).font(.footnote)
                        Spacer()
                        Button("닫기") { exam=nil }
                    }.padding(.horizontal).padding(.top)
                    ExamView(reading:entry.reading,status:$examStatus)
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
            .onChange(of:phase) { p in if p != .active && reader.active { reader.stop("다시 시작해 주세요.") }; if p != .active && reader.extra != nil { reader.clearMark() }; if p == .background { transfer.clear(); pin="" } }
        }
    }
}

private struct LiveDepth: View {
    @ObservedObject var reader: Reader
    var body: some View {
        VStack(spacing:6) {
            ZStack {
                Color.black
                if let image = reader.preview {
                    Image(uiImage:image).resizable().scaledToFill().scaleEffect(x:-1,y:1)
                }
                Ellipse().stroke(.white.opacity(0.75),style:StrokeStyle(lineWidth:1.5,dash:[6,5]))
                    .padding(.horizontal,38).padding(.vertical,9)
                Circle().fill(.black).frame(width:12,height:12)
                    .overlay(Circle().stroke(.white,lineWidth:2))
            }
            .frame(width:236,height:218).clipShape(RoundedRectangle(cornerRadius:16))
            Text(reader.signal).font(.callout.monospacedDigit())
        }.accessibilityElement(children:.combine)
    }
}

private struct FitSummary: View {
    let fit: FitSnapshot
    var body: some View {
        VStack(alignment:.leading,spacing:8) {
            Text("TrueDepth · 정면").font(.headline)
            Text(String(format:"동공 간격 추정 %.1f mm · 변동폭 %.1f mm",fit.gapMM,fit.rangeMM))
            Text(String(format:"센서 거리 %.0f mm",fit.distanceMM))
            Text("눈 중심 기준 8 / 14 mm 아래").font(.subheadline)
            Text(String(format:"모델 폭 %.1f / %.1f mm",fit.width8MM,fit.width14MM))
            Text(String(format:"중앙 돌출 %.1f / %.1f mm",fit.relief8MM,fit.relief14MM))
            Text("얼굴 모델의 단면입니다. 실제 머리 폭이나 안경 코받침 폭과 다릅니다.").font(.caption)
        }.padding()
    }
}
private struct MarkPanel: View {
    @ObservedObject var reader:Reader
    let item:LandmarkMode
    var body: some View {
        VStack(spacing:10) {
            Text(item.title).font(.headline)
            Text(item.prompt).font(.caption)
            if let f=reader.frozen {
                Image(uiImage:f.image).resizable().scaledToFit()
                    .overlay(GeometryReader { geo in
                        ZStack(alignment:.topLeading) {
                            Color.clear.contentShape(Rectangle())
                                .gesture(SpatialTapGesture().onEnded { tap in
                                    reader.mark(CGPoint(x:tap.location.x/geo.size.width,y:tap.location.y/geo.size.height))
                                })
                            ForEach(reader.marks.indices,id:\.self) { i in
                                Circle().stroke(.white,lineWidth:2).background(Circle().fill(.brown.opacity(0.65)))
                                    .frame(width:14,height:14)
                                    .position(x:reader.marks[i].x*geo.size.width,y:reader.marks[i].y*geo.size.height)
                                    .allowsHitTesting(false)
                            }
                        }
                    }).frame(maxHeight:390)
                if let mm=reader.proposed {
                    Text(String(format:"두 점 사이 %.1f mm",mm))
                    Button("참고값에 추가") { reader.acceptMark() }.buttonStyle(.borderedProminent)
                }
                Button("두 점 다시 표시") {reader.marks=[];reader.proposed=nil;reader.message="다시 두 점을 눌러 주세요."}
            }
            if reader.active {
                Button("지금 화면 고정") {reader.freeze()}.buttonStyle(.borderedProminent)
            } else {
                Button("다시 촬영") {reader.beginMark(item)}
            }
            Button("취소") {reader.clearMark()}
        }
    }
}
