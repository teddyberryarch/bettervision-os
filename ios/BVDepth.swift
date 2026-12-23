import SwiftUI
import ARKit
import AVFoundation
import Vision
import ImageIO
import UIKit

final class Reader: NSObject, ObservableObject, ARSessionDelegate {
    @Published var message = "안경을 벗고 세로로 들어 주세요."
    @Published var active = false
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
        guard !active, codes.count < 3 else { return }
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
    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        let timestamp = frame.capturedDepthDataTimestamp
        guard active, timestamp.isFinite, timestamp > 0, timestamp-last >= 0.085,
              abs(frame.timestamp-timestamp) <= 0.035, let data = frame.capturedDepthData else { return }
        last = timestamp
        depthFrames += 1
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
            stop(codes.count == 3 ? "완료 · PC 대조 화면에 코드를 입력하세요." : "폰을 내렸다가 같은 위치에서 다시 측정하세요.")
        }
    }
}

@main struct BVDepthApp: App {
    @StateObject private var reader = Reader()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(red:0.98, green:0.97, blue:0.95).ignoresSafeArea()
                VStack(spacing:12) {
                    Text("BETTERVISION   /   DEPTH  01").font(.caption).tracking(2)
                    Text("현재 주시 동공 간격").font(.title2)
                    Text("실험 전용 · 원거리 PD 및 주문용 사용 금지").font(.footnote)
                    Text("폰을 눈높이 약 40 cm에 두고 중앙 점을 봐 주세요.").font(.footnote)
                    Text(reader.message).multilineTextAlignment(.center).font(.callout)
                    ProgressView(value:Double(reader.count),total:Double(Burst.required))
                    Text("깊이 표본 \(reader.depthFrames)   ·   최대 연속 유효 \(reader.peak) / 12").font(.caption)
                    Spacer()
                    if !reader.active {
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
                        if reader.codes.count < 3 {
                            Button("\(reader.codes.count+1)회차 측정") { reader.start() }.buttonStyle(.borderedProminent)
                        }
                        if !reader.codes.isEmpty {
                            HStack(spacing:26) {
                                ShareLink(item:reader.codes.joined(separator:"\n")) { Text("숫자 코드 공유") }
                                Button("모두 지우기") { reader.codes.removeAll(); reader.depthFrames = 0; reader.peak = 0; reader.message = "새 측정을 시작하세요." }
                            }
                        }
                    }
                    Text("영상은 기기에서만 처리합니다.").font(.caption)
                }.padding(22)
                if reader.active { Circle().frame(width:13,height:13).allowsHitTesting(false) }
            }.foregroundColor(.black).tint(Color(red:0.46,green:0.34,blue:0.18))
            .onChange(of:phase) { p in if p != .active && reader.active { reader.stop("다시 시작해 주세요.") } }
        }
    }
}
