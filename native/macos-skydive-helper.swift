import AppKit
import ApplicationServices
import CoreGraphics
import Darwin
import Foundation
import ImageIO
import Security
import Vision

typealias AXNode = AXUIElement

@_silgen_name("flock")
private func c_flock(_ fd: Int32, _ operation: Int32) -> Int32

let helperVersion = "1.0.0"
let helperProtocol = 1
let skydiveBundleId = "com.openai.sky.dive"
let openAISigningRequirement =
  "anchor apple generic and identifier \"com.openai.sky.dive\" and certificate leaf[subject.OU] = \"2DC432GLL2\" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists"

let stopMenuTitles: Set<String> = [
  "Stop Skydive",
  "Stop Skydive and Hide Composer",
  "Stop and hide composer",
]
let showComposerTitles: Set<String> = [
  "Show Composer",
  "Open Skydive",
  "Show Launcher",
]
let receiptLeadingNoise = CharacterSet.whitespacesAndNewlines.union(
  CharacterSet(charactersIn: "•*\"'“”‘’「」『』[]()"))
let receiptSeparators = CharacterSet(charactersIn: " :：-\t—–")

func finish(_ payload: [String: Any], _ exitCode: Int32 = 0) -> Never {
  if let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
     let line = String(data: data, encoding: .utf8)
  {
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
  } else {
    FileHandle.standardOutput.write(Data("{\"error\":\"serialization_failed\"}\n".utf8))
  }
  Darwin.exit(exitCode)
}

func fail(_ reason: String, _ exitCode: Int32 = 1) -> Never {
  finish(["error": reason], exitCode)
}

func makeRequirement(_ source: String) -> SecRequirement? {
  var requirement: SecRequirement?
  let status = SecRequirementCreateWithString(
    source as CFString, SecCSFlags(), &requirement)
  return status == errSecSuccess ? requirement : nil
}

func makeOpenAIRequirement() -> SecRequirement? {
  makeRequirement(openAISigningRequirement)
}

func verifyProcessSignature(_ pid: pid_t, requirementString: String) -> Bool {
  guard let requirement = makeRequirement(requirementString) else { return false }
  let attributes: [CFString: Any] = [kSecGuestAttributePid: NSNumber(value: pid)]
  var code: SecCode?
  guard
    SecCodeCopyGuestWithAttributes(nil, attributes as CFDictionary, SecCSFlags(), &code)
      == errSecSuccess,
    let guest = code
  else { return false }
  return SecCodeCheckValidity(guest, SecCSFlags(), requirement) == errSecSuccess
}

func verifyOpenAISignature(_ pid: pid_t) -> Bool {
  verifyProcessSignature(pid, requirementString: openAISigningRequirement)
}

func isValidSingleLineTask(_ task: String) -> Bool {
  let trimmed = task.trimmingCharacters(in: .whitespacesAndNewlines)
  if trimmed.isEmpty || task.utf16.count > 800 { return false }
  if task.rangeOfCharacter(from: .controlCharacters.union(.newlines)) != nil { return false }
  for scalar in task.unicodeScalars {
    let category = scalar.properties.generalCategory
    if category == .control || category == .format || category == .lineSeparator
      || category == .paragraphSeparator
    {
      return false
    }
  }
  return true
}

func isValidBundleIdentifier(_ target: String) -> Bool {
  if target.isEmpty || target.utf8.count > 255 || target == "screen" { return false }
  return target.range(
    of: "^[A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)+\\z", options: .regularExpression) != nil
}

func containsHanScript(_ text: String) -> Bool {
  text.range(of: "\\p{Han}", options: .regularExpression) != nil
}

func axValue(_ element: AXNode, _ attribute: String) -> AnyObject? {
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(element, ("AX" + attribute) as CFString, &value)
  return value
}

func axString(_ element: AXNode, _ attribute: String) -> String {
  axValue(element, attribute) as? String ?? ""
}

func axChildren(_ element: AXNode, _ attribute: String = "Children") -> [AXNode] {
  axValue(element, attribute) as? [AXNode] ?? []
}

func axLabel(_ element: AXNode) -> String {
  ["Title", "Description", "Help", "Value", "Identifier"]
    .map { axString(element, $0) }
    .filter { !$0.isEmpty }
    .joined(separator: "|")
}

func axPress(_ element: AXNode) -> Bool {
  AXUIElementPerformAction(element, kAXPressAction as CFString) == .success
}

func axSubtree(_ element: AXNode, _ depth: Int = 0) -> [AXNode] {
  [element] + (depth < 9 ? axChildren(element).flatMap { axSubtree($0, depth + 1) } : [])
}

func windowNodes(_ app: AXNode) -> [AXNode] {
  axChildren(app, "Windows").flatMap { axSubtree($0) }
}

func menuItems(_ menuBar: AXNode) -> [AXNode] {
  let topItems = axChildren(menuBar)
  let sessionItems = topItems
    .filter { axString($0, "Title") == "Session" }
    .flatMap { axChildren($0) }
    .flatMap { axChildren($0) }
  if !sessionItems.isEmpty { return sessionItems }
  return topItems
    .filter { axString($0, "Title") != "Apple" }
    .flatMap { axChildren($0) }
    .flatMap { axChildren($0) }
}

func findStopMenuItem(_ menuBar: AXNode) -> AXNode? {
  let items = menuItems(menuBar)
  if let exact = items.first(where: { stopMenuTitles.contains(axString($0, "Title")) }) {
    return exact
  }
  return items.first(where: { axString($0, "Title").hasPrefix("Stop Skydive") })
}

func findShowComposerItem(_ menuBar: AXNode) -> AXNode? {
  menuItems(menuBar).first(where: { showComposerTitles.contains(axString($0, "Title")) })
}

func findComposerField(_ app: AXNode) -> AXNode? {
  let all = windowNodes(app)
  if let exact = all.first(where: {
    axString($0, "Role") == "AXTextArea" && axString($0, "Description") == "Instructions"
  }) {
    return exact
  }
  return all.first(where: {
    axString($0, "Role") == "AXTextArea"
      && axLabel($0).localizedCaseInsensitiveContains("Instructions")
  })
}

func currentSkydiveState(_ app: AXNode, _ menuBar: AXNode) -> String {
  let nodes = windowNodes(app)
  if nodes.contains(where: { axString($0, "Role") == "AXUnknown" && axLabel($0) == "Working" }) {
    return "working"
  }
  guard let stop = findStopMenuItem(menuBar),
        let enabled = axValue(stop, "Enabled") as? Bool
  else {
    return "unknown"
  }
  return enabled ? "active" : "idle"
}

func stopSkydiveIfRunning(_ app: AXNode, _ menuBar: AXNode) -> (stopped: Bool, state: String) {
  let initial = currentSkydiveState(app, menuBar)
  if initial == "idle" { return (true, "idle") }
  guard let stopItem = findStopMenuItem(menuBar),
        (axValue(stopItem, "Enabled") as? Bool) == true,
        axPress(stopItem)
  else {
    return (false, initial)
  }
  for _ in 0..<25 {
    usleep(100_000)
    let next = currentSkydiveState(app, menuBar)
    if next == "idle" { return (true, "idle") }
  }
  let final = currentSkydiveState(app, menuBar)
  return (final == "idle", final)
}

func stdinClosed(_ watchStdin: Bool) -> Bool {
  if !watchStdin { return false }
  var descriptor = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
  let ready = Darwin.poll(&descriptor, 1, 0)
  if ready <= 0 { return false }
  if (descriptor.revents & Int16(POLLHUP | POLLERR | POLLNVAL)) != 0 { return true }
  if (descriptor.revents & Int16(POLLIN)) != 0 {
    var byte: UInt8 = 0
    return Darwin.read(STDIN_FILENO, &byte, 1) == 0
  }
  return false
}

func extractReceiptAnswer(from rawLine: String, id: String) -> String? {
  let cleaned = rawLine.trimmingCharacters(in: receiptLeadingNoise)
  guard cleaned.hasPrefix(id) else { return nil }
  let remainder = String(cleaned.dropFirst(id.count))
  guard let firstScalar = remainder.unicodeScalars.first,
        receiptSeparators.contains(firstScalar) || firstScalar.value > 0x7F
  else {
    return nil
  }
  let answer = remainder
    .trimmingCharacters(in: receiptSeparators)
    .trimmingCharacters(in: CharacterSet(charactersIn: "\"'“”‘’「」"))
    .trimmingCharacters(in: .whitespacesAndNewlines)
  return answer.isEmpty ? nil : answer
}

func recognizeTextObservations(
  cgImage: CGImage,
  level: VNRequestTextRecognitionLevel,
  languages: [String],
  autoDetect: Bool
) -> [VNRecognizedTextObservation] {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = level
  request.recognitionLanguages = languages
  request.automaticallyDetectsLanguage = autoDetect
  request.usesLanguageCorrection = false
  do {
    try VNImageRequestHandler(cgImage: cgImage, options: [:]).perform([request])
    return request.results ?? []
  } catch {
    return []
  }
}

func extractFromObservations(_ observations: [VNRecognizedTextObservation], id: String) -> String? {
  for observation in observations {
    for candidateObj in observation.topCandidates(3) {
      let candidate = candidateObj.string
      if let direct = extractReceiptAnswer(from: candidate, id: id) {
        return direct
      }
      let stripped = candidate
        .trimmingCharacters(in: receiptLeadingNoise)
        .trimmingCharacters(in: receiptSeparators)
      if stripped == id {
        let box = observation.boundingBox
        let siblings = observations
          .filter { other in
            other !== observation
              && abs(other.boundingBox.midY - box.midY) <= max(box.height, other.boundingBox.height) * 0.65
              && other.boundingBox.minX >= box.maxX - 0.03
          }
          .sorted { $0.boundingBox.minX < $1.boundingBox.minX }
          .compactMap { $0.topCandidates(1).first?.string.trimmingCharacters(in: .whitespacesAndNewlines) }
          .filter { !$0.isEmpty }
        if !siblings.isEmpty,
           let joined = extractReceiptAnswer(from: id + " " + siblings.joined(separator: " "), id: id)
        {
          return joined
        }
      }
    }
  }
  return nil
}

func recognizeReceiptText(at imageURL: URL, id: String) -> String? {
  guard let source = CGImageSourceCreateWithURL(imageURL as CFURL, nil),
        let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else {
    return nil
  }
  let passes: [(VNRequestTextRecognitionLevel, [String], Bool)] = [
    (.accurate, ["en-US", "zh-Hans", "zh-Hant", "ja-JP"], true),
    (.accurate, ["en-US"], false),
    (.accurate, ["ja-JP", "zh-Hans", "zh-Hant", "en-US"], false),
  ]
  var anyObservations = false
  for (level, languages, autoDetect) in passes {
    let observations = recognizeTextObservations(
      cgImage: cgImage, level: level, languages: languages, autoDetect: autoDetect)
    if !observations.isEmpty { anyObservations = true }
    if let matched = extractFromObservations(observations, id: id) {
      return matched
    }
  }
  if !anyObservations {
    let fast = recognizeTextObservations(
      cgImage: cgImage, level: .fast, languages: ["en-US"], autoDetect: false)
    if let matched = extractFromObservations(fast, id: id) {
      return matched
    }
  }
  return nil
}

func debugRecognizedLines(at imageURL: URL) -> [String] {
  guard let source = CGImageSourceCreateWithURL(imageURL as CFURL, nil),
        let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else {
    return ["<cgimage_failed>"]
  }
  let autoLines = recognizeTextObservations(
    cgImage: cgImage, level: .accurate,
    languages: ["en-US", "zh-Hans", "zh-Hant", "ja-JP"], autoDetect: true
  ).compactMap { $0.topCandidates(1).first?.string }
  let enLines = recognizeTextObservations(
    cgImage: cgImage, level: .accurate, languages: ["en-US"], autoDetect: false
  ).compactMap { $0.topCandidates(1).first?.string }
  let combined = (autoLines.map { "[auto] " + $0 }) + (enLines.map { "[en] " + $0 })
  return combined.isEmpty ? ["<no_observations>"] : combined
}

func isValidPNGImage(at url: URL) -> Bool {
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        CGImageSourceCreateImageAtIndex(source, 0, nil) != nil
  else { return false }
  return true
}

func verifyScratchAndAcquireLock(env: [String: String], fm: FileManager) -> (scratchDir: URL, lockFd: Int32) {
  guard let scratchPath = env["SKYDIVE_HELPER_SCRATCH"], scratchPath.hasPrefix("/") else {
    fail("Missing SKYDIVE_HELPER_SCRATCH directory")
  }
  let scratchDir = URL(fileURLWithPath: scratchPath, isDirectory: true)
  do {
    let attrs = try fm.attributesOfItem(atPath: scratchDir.path)
    guard attrs[.type] as? FileAttributeType == .typeDirectory,
          attrs[.ownerAccountID] as? UInt32 == getuid(),
          ((attrs[.posixPermissions] as? Int ?? 0o777) & 0o077) == 0
    else {
      fail("Scratch directory must be owned by the current user with 0700 permissions")
    }
  } catch {
    fail("Cannot verify scratch directory")
  }

  let lockPath = env["SKYDIVE_HELPER_LOCK"] ?? scratchDir.appendingPathComponent("dispatch.lock").path
  let lockFd = Darwin.open(lockPath, O_RDWR | O_CREAT | O_NOFOLLOW | O_CLOEXEC, 0o600)
  guard lockFd >= 0, c_flock(lockFd, LOCK_EX | LOCK_NB) == 0 else {
    if lockFd >= 0 { Darwin.close(lockFd) }
    fail("Another Skydive task is already active")
  }
  var lockStat = Darwin.stat()
  guard Darwin.fstat(lockFd, &lockStat) == 0,
        (lockStat.st_mode & S_IFMT) == S_IFREG,
        lockStat.st_uid == getuid(),
        lockStat.st_nlink == 1
  else {
    Darwin.close(lockFd)
    fail("Dispatch lock file failed ownership or link checks")
  }
  return (scratchDir, lockFd)
}

func renderSyntheticReceiptPNG(
  to url: URL,
  lines: [String],
  darkBackground: Bool = false,
  width: Int = 840,
  height: Int = 260
) -> Bool {
  guard
    let rep = NSBitmapImageRep(
      bitmapDataPlanes: nil,
      pixelsWide: width,
      pixelsHigh: height,
      bitsPerSample: 8,
      samplesPerPixel: 4,
      hasAlpha: true,
      isPlanar: false,
      colorSpaceName: .deviceRGB,
      bytesPerRow: width * 4,
      bitsPerPixel: 32),
    let graphics = NSGraphicsContext(bitmapImageRep: rep)
  else { return false }

  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = graphics
  let bgColor = darkBackground
    ? NSColor(deviceRed: 0.11, green: 0.12, blue: 0.15, alpha: 1.0)
    : NSColor(deviceRed: 1.0, green: 1.0, blue: 1.0, alpha: 1.0)
  let fgColor = darkBackground
    ? NSColor(deviceRed: 0.96, green: 0.97, blue: 0.99, alpha: 1.0)
    : NSColor(deviceRed: 0.04, green: 0.04, blue: 0.05, alpha: 1.0)
  bgColor.setFill()
  NSRect(x: 0, y: 0, width: width, height: height).fill()

  let font = NSFont.systemFont(ofSize: 36, weight: .semibold)
  let attributes: [NSAttributedString.Key: Any] = [
    .font: font,
    .foregroundColor: fgColor,
  ]
  let stepY = Double(height) / Double(max(lines.count + 1, 2))
  for (index, text) in lines.enumerated() {
    let y = Double(height) - Double(index + 1) * stepY - 18.0
    (text as NSString).draw(at: NSPoint(x: 32.0, y: max(18.0, y)), withAttributes: attributes)
  }
  graphics.flushGraphics()
  NSGraphicsContext.restoreGraphicsState()

  guard let pixels = rep.bitmapData else { return false }
  let bgLuma = darkBackground ? 30 : 255
  var contrastingPixels = 0
  let totalBytes = width * height * 4
  var offset = 0
  while offset + 2 < totalBytes {
    let luma = (Int(pixels[offset]) + Int(pixels[offset + 1]) + Int(pixels[offset + 2])) / 3
    if abs(luma - bgLuma) > 80 {
      contrastingPixels += 1
    }
    offset += 4
  }
  guard contrastingPixels > 200,
        let pngData = rep.representation(using: .png, properties: [:])
  else { return false }
  do {
    try pngData.write(to: url, options: .atomic)
    return isValidPNGImage(at: url)
  } catch {
    return false
  }
}

func runSelfTest() -> Never {
  guard makeOpenAIRequirement() != nil else {
    fail("OpenAI code-signing requirement rejected by Security.framework")
  }
  guard isValidSingleLineTask("Calculate 246 + 137"),
        isValidSingleLineTask("在计算器里算 246 + 137 👋"),
        !isValidSingleLineTask(" "),
        !isValidSingleLineTask("line1\nline2"),
        !isValidSingleLineTask("bad\u{202E}bidi"),
        !isValidSingleLineTask("zero\u{200D}width"),
        !isValidSingleLineTask(String(repeating: "a", count: 801)),
        isValidBundleIdentifier("com.apple.calculator"),
        !isValidBundleIdentifier("screen"),
        !isValidBundleIdentifier("../secret"),
        extractReceiptAnswer(from: "ZK654321 383", id: "ZK654321") == "383",
        extractReceiptAnswer(from: "• ZK654321：已完成", id: "ZK654321") == "已完成",
        extractReceiptAnswer(from: "ZK654321999 wrong", id: "ZK654321") == nil
  else {
    fail("Self-test argument or receipt parser validation failed")
  }

  let sleepProc = Process()
  sleepProc.executableURL = URL(fileURLWithPath: "/bin/sleep")
  sleepProc.arguments = ["5"]
  do {
    try sleepProc.run()
  } catch {
    fail("Cannot launch /bin/sleep for Security.framework guest signature test")
  }
  defer {
    if sleepProc.isRunning { sleepProc.terminate() }
    sleepProc.waitUntilExit()
  }
  let sleepPid = sleepProc.processIdentifier
  guard verifyProcessSignature(sleepPid, requirementString: "anchor apple") else {
    fail("Security.framework failed to validate Apple-signed /bin/sleep guest PID")
  }
  guard !verifyOpenAISignature(sleepPid), !verifyOpenAISignature(getpid()) else {
    fail("OpenAI code-signing requirement erroneously accepted a non-OpenAI process")
  }

  let fm = FileManager.default
  let tempDir = fm.temporaryDirectory.appendingPathComponent(
    "dsh-skydive-selftest-" + UUID().uuidString, isDirectory: true)
  do {
    try fm.createDirectory(
      at: tempDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
  } catch {
    fail("Cannot create self-test directory")
  }
  defer { try? fm.removeItem(at: tempDir) }

  let corpus: [(name: String, id: String, lines: [String], dark: Bool, expected: String)] = [
    ("en_plain", "ZK654321", ["ZK654321 383"], false, "383"),
    ("en_dark_hud", "ZK402918", ["Skydive Session", "ZK402918: Ready to export", "ZK402918999 decoy"], true, "Ready to export"),
    ("zh_hans", "ZK804219", ["提示标题", "ZK804219：计算完成 383"], false, "计算完成 383"),
    ("ja_jp", "ZK912345", ["ZK912345 完了しました"], true, "完了しました"),
  ]
  var ocrResults: [String: String] = [:]
  for item in corpus {
    let pngURL = tempDir.appendingPathComponent(item.name + ".png")
    guard renderSyntheticReceiptPNG(to: pngURL, lines: item.lines, darkBackground: item.dark) else {
      fail("Cannot render synthetic PNG for \(item.name)")
    }
    let normalizedMatch: (String) -> Bool = { value in
      if containsHanScript(item.expected) {
        return value.replacingOccurrences(of: " ", with: "")
          == item.expected.replacingOccurrences(of: " ", with: "")
      }
      return value == item.expected
    }
    guard let recognized = recognizeReceiptText(at: pngURL, id: item.id),
          normalizedMatch(recognized)
    else {
      let actual = recognizeReceiptText(at: pngURL, id: item.id) ?? "<nil>"
      let raw = debugRecognizedLines(at: pngURL).joined(separator: " | ")
      fail("Vision OCR mismatch for \(item.name): expected '\(item.expected)', got '\(actual)' (raw: \(raw))")
    }
    ocrResults[item.name] = recognized
  }
  let collisionURL = tempDir.appendingPathComponent("collision.png")
  guard renderSyntheticReceiptPNG(to: collisionURL, lines: ["ZK1122334455 should_not_match"]),
        recognizeReceiptText(at: collisionURL, id: "ZK112233") == nil
  else {
    fail("Vision OCR failed prefix-collision isolation check")
  }

  finish([
    "apple_guest_verified": true,
    "non_openai_rejected": true,
    "ocr": ocrResults["en_plain"] ?? "",
    "ocr_cases": ocrResults.count,
    "protocol": helperProtocol,
    "requirement": true,
    "self_test": "ok",
    "version": helperVersion,
  ])
}

let args = Array(CommandLine.arguments.dropFirst())
let command = args.first ?? "--help"
let env = ProcessInfo.processInfo.environment
let watchStdin = env["SKYDIVE_WATCH_STDIN"] == "1"
let fm = FileManager.default
umask(0o077)

if command == "--version" && args.count == 1 {
  finish(["protocol": helperProtocol, "version": helperVersion])
}
if command == "--self-test" && args.count == 1 {
  runSelfTest()
}
if command == "--self-test-lock" && args.count == 2 {
  guard let holdMs = Int(args[1]), (0...30_000).contains(holdMs) else {
    fail("Expected hold duration in milliseconds (0..30000)")
  }
  let (_, lockFd) = verifyScratchAndAcquireLock(env: env, fm: fm)
  defer { Darwin.close(lockFd) }
  let deadline = ProcessInfo.processInfo.systemUptime + Double(holdMs) / 1000.0
  while ProcessInfo.processInfo.systemUptime < deadline {
    if stdinClosed(watchStdin) {
      finish(["cancelled": true, "locked": true], 2)
    }
    usleep(20_000)
  }
  finish(["cancelled": false, "locked": true])
}
if command == "--self-test-ocr" && args.count == 3 {
  let imageURL = URL(fileURLWithPath: args[1])
  let receiptId = args[2]
  guard isValidPNGImage(at: imageURL) else {
    fail("Invalid PNG input for --self-test-ocr")
  }
  if let text = recognizeReceiptText(at: imageURL, id: receiptId) {
    finish(["id": receiptId, "matched": true, "text": text])
  }
  finish(["id": receiptId, "matched": false])
}
if ["help", "--help", "-h"].contains(command) {
  finish([
    "protocol": helperProtocol,
    "usage": "macos-skydive-helper status | stop | run TASK | frame BUNDLE_ID OUTPUT_PNG TASK | --version | --self-test",
    "version": helperVersion,
  ])
}

let isFrame = command == "frame"
let isRun = command == "run"
guard
  (["status", "stop"].contains(command) && args.count == 1)
    || (isRun && args.count == 2)
    || (isFrame && args.count == 4)
else {
  fail("Invalid arguments")
}

if isRun {
  guard isValidSingleLineTask(args[1]) else {
    fail("Expected a single-line task up to 800 UTF-16 units")
  }
}
if isFrame {
  guard isValidBundleIdentifier(args[1]) else {
    fail("Expected a valid app bundle identifier")
  }
  guard args[2].hasPrefix("/") && args[2].hasSuffix(".png") && !args[2].contains("..") else {
    fail("Expected an absolute PNG output path")
  }
  guard isValidSingleLineTask(args[3]) else {
    fail("Expected a single-line task up to 800 UTF-16 units")
  }
}

var acquiredScratchDir: URL?
var acquiredLockFd: Int32 = -1
if isRun || isFrame {
  let locked = verifyScratchAndAcquireLock(env: env, fm: fm)
  acquiredScratchDir = locked.scratchDir
  acquiredLockFd = locked.lockFd
}
defer {
  if acquiredLockFd >= 0 { Darwin.close(acquiredLockFd) }
}

guard AXIsProcessTrusted() else {
  fail("Accessibility permission is required on the Mac running DSH")
}

let running = NSRunningApplication.runningApplications(withBundleIdentifier: skydiveBundleId)
guard running.count == 1, let skydiveProcess = running.first else {
  fail("Open one official Skydive instance from ChatGPT for Mac before using this tool")
}
let skydivePid = skydiveProcess.processIdentifier
guard verifyOpenAISignature(skydivePid) else {
  fail("Running com.openai.sky.dive process did not pass OpenAI code-signature verification")
}

let appElement = AXUIElementCreateApplication(skydivePid)
guard let rawMenuBar = axValue(appElement, "MenuBar") else {
  fail("Skydive menu bar is unavailable")
}
let menuBar = rawMenuBar as! AXNode

if command == "status" {
  finish([
    "composer": findComposerField(appElement) != nil,
    "screen_access": CGPreflightScreenCaptureAccess(),
    "signed": true,
    "state": currentSkydiveState(appElement, menuBar),
  ])
}

if command == "stop" {
  let outcome = stopSkydiveIfRunning(appElement, menuBar)
  finish(
    ["state": outcome.state, "stopped": outcome.stopped],
    outcome.stopped ? 0 : 2)
}

guard CGPreflightScreenCaptureAccess() else {
  fail("Screen Recording permission is required on the Mac running DSH")
}

let scratchDir = acquiredScratchDir!

func postReturnKey(_ pid: pid_t) {
  for keyDown in [true, false] {
    if let event = CGEvent(keyboardEventSource: nil, virtualKey: 36, keyDown: keyDown) {
      event.flags = []
      event.postToPid(pid)
    }
  }
}

func postUnicodeText(_ text: String, to pid: pid_t) {
  let units = Array(text.utf16)
  var index = 0
  while index < units.count {
    var end = min(index + 16, units.count)
    if end < units.count && (0xD800...0xDBFF).contains(units[end - 1]) {
      end -= 1
    }
    var slice = Array(units[index..<end])
    index = end
    for keyDown in [true, false] {
      if let event = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: keyDown) {
        event.flags = []
        if keyDown {
          event.keyboardSetUnicodeString(stringLength: slice.count, unicodeString: &slice)
        }
        event.postToPid(pid)
      }
    }
    usleep(25_000)
  }
}

func dispatchTask(_ rawTask: String) -> String {
  guard currentSkydiveState(appElement, menuBar) == "idle" else {
    fail("Skydive is busy or in an unknown state; no task was sent")
  }
  if findComposerField(appElement) == nil {
    guard let showItem = findShowComposerItem(menuBar), axPress(showItem) else {
      fail("Cannot open the Skydive composer")
    }
    for _ in 0..<40 {
      usleep(100_000)
      if findComposerField(appElement) != nil { break }
    }
    usleep(250_000)
  }
  if let input = findComposerField(appElement),
     (axValue(input, "Value") as? String) == "",
     (axValue(input, "Focused") as? Bool) == false
  {
    AXUIElementSetAttributeValue(input, "AXFocused" as CFString, kCFBooleanTrue)
    usleep(150_000)
  }
  guard
    let composer = findComposerField(appElement),
    (axValue(composer, "Value") as? String) == "",
    (axValue(composer, "Focused") as? Bool) == true,
    currentSkydiveState(appElement, menuBar) == "idle"
  else {
    fail("Skydive composer is not focused, already contains a draft, or is busy")
  }
  if stdinClosed(watchStdin) {
    fail("Cancelled before dispatch")
  }

  let receiptId = "ZK" + String(Int.random(in: 100_000...999_999))
  let useChinese = containsHanScript(rawTask)
  let promptSuffix: String
  if isFrame {
    promptSuffix = useChinese
      ? " 完成后保留目标窗口及可见结果，直接结束，不要画屏幕标注。"
      : " When finished, keep the target window and visible result on screen and end without drawing annotations."
  } else {
    promptSuffix = useChinese
      ? " 完成后必须用屏幕文字标注显示结果，只画一行，格式为 \(receiptId): 加空格和简短结果，勿复述问题。"
      : " When finished, draw a single-line on-screen text label starting with \(receiptId): followed by a space and the brief result, without repeating the prompt."
  }
  let fullPrompt = rawTask + promptSuffix

  postUnicodeText(fullPrompt, to: skydivePid)
  usleep(200_000)
  guard axString(composer, "Value") == fullPrompt,
        (axValue(composer, "Focused") as? Bool) == true
  else {
    fail("Composer text verification failed before pressing Return; inspect the draft in Skydive")
  }
  if stdinClosed(watchStdin) {
    AXUIElementSetAttributeValue(composer, "AXValue" as CFString, "" as CFTypeRef)
    fail("Cancelled before submitting Return")
  }

  postReturnKey(skydivePid)
  for _ in 0..<40 {
    if stdinClosed(watchStdin) {
      let stopped = stopSkydiveIfRunning(appElement, menuBar)
      finish(
        [
          "cancelled": true,
          "id": receiptId,
          "state": stopped.state,
          "stopped": stopped.stopped,
        ], 2)
    }
    usleep(100_000)
    let state = currentSkydiveState(appElement, menuBar)
    if state == "working" || state == "active" {
      return receiptId
    }
  }
  finish(["id": receiptId, "state": "unconfirmed"], 2)
}

func readOverlayReceipt(_ receiptId: String) -> String? {
  let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID)
    as? [[String: Any]] ?? []
  let candidates = windows.filter {
    ($0[kCGWindowOwnerPID as String] as? Int32) == skydivePid
      && (($0[kCGWindowLayer as String] as? Int) ?? 0) > 0
  }.sorted {
    let left = ($0[kCGWindowLayer as String] as? Int) == 102 ? 0 : 1
    let right = ($1[kCGWindowLayer as String] as? Int) == 102 ? 0 : 1
    return left < right
  }
  for window in candidates {
    guard let windowNumber = window[kCGWindowNumber as String] as? Int else { continue }
    let tempImage = scratchDir.appendingPathComponent("overlay-" + UUID().uuidString + ".png")
    defer { try? fm.removeItem(at: tempImage) }
    let capture = Process()
    capture.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    capture.arguments = ["-x", "-o", "-l\(windowNumber)", tempImage.path]
    capture.standardError = FileHandle.nullDevice
    do {
      try capture.run()
      capture.waitUntilExit()
      guard capture.terminationStatus == 0 else { continue }
      if let recognized = recognizeReceiptText(at: tempImage, id: receiptId) {
        return recognized
      }
    } catch {
      continue
    }
  }
  return nil
}

func captureTargetWindow(id: String, target: String, outputPath: String) -> Never {
  let pids = Set(
    NSRunningApplication.runningApplications(withBundleIdentifier: target).map {
      $0.processIdentifier
    })
  let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID)
    as? [[String: Any]] ?? []
  guard
    let window = windows.first(where: {
      pids.contains(($0[kCGWindowOwnerPID as String] as? Int32) ?? -1)
        && (($0[kCGWindowLayer as String] as? Int) ?? -1) == 0
    }),
    let windowNumber = window[kCGWindowNumber as String] as? Int
  else {
    finish(["id": id, "state": "window_unavailable", "target": target], 2)
  }

  let outputURL = URL(fileURLWithPath: outputPath)
  let tempURL = scratchDir.appendingPathComponent("capture-" + UUID().uuidString + ".png")
  let capture = Process()
  capture.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
  capture.arguments = ["-x", "-o", "-l\(windowNumber)", tempURL.path]
  capture.standardError = FileHandle.nullDevice
  do {
    try capture.run()
    capture.waitUntilExit()
    guard
      capture.terminationStatus == 0,
      isValidPNGImage(at: tempURL),
      currentSkydiveState(appElement, menuBar) == "idle"
    else {
      throw CocoaError(.fileReadUnknown)
    }
    if fm.fileExists(atPath: outputURL.path) {
      try fm.removeItem(at: outputURL)
    }
    try fm.moveItem(at: tempURL, to: outputURL)
    finish([
      "id": id,
      "path": outputURL.path,
      "source": "macos_snapshot",
      "state": "frame_ready",
      "target": target,
    ])
  } catch {
    try? fm.removeItem(at: tempURL)
    finish(["id": id, "state": "capture_failed", "target": target], 2)
  }
}

let taskText = isFrame ? args[3] : args[1]
let receiptId = dispatchTask(taskText)
let deadline = ProcessInfo.processInfo.systemUptime + 90.0

repeat {
  if stdinClosed(watchStdin) {
    let stopped = stopSkydiveIfRunning(appElement, menuBar)
    finish(
      [
        "cancelled": true,
        "id": receiptId,
        "state": stopped.state,
        "stopped": stopped.stopped,
      ], 2)
  }
  let state = currentSkydiveState(appElement, menuBar)
  if isFrame && state == "idle" {
    usleep(650_000)
    if stdinClosed(watchStdin) {
      let stopped = stopSkydiveIfRunning(appElement, menuBar)
      finish(
        [
          "cancelled": true,
          "id": receiptId,
          "state": stopped.state,
          "stopped": stopped.stopped,
        ], 2)
    }
    if currentSkydiveState(appElement, menuBar) == "idle" {
      captureTargetWindow(id: receiptId, target: args[1], outputPath: args[2])
    }
  }
  if !isFrame && state == "idle", let answer = readOverlayReceipt(receiptId) {
    finish(["id": receiptId, "source": "overlay_ocr", "state": "result", "text": answer])
  }
  usleep(500_000)
} while ProcessInfo.processInfo.systemUptime < deadline

let timedOutStop = stopSkydiveIfRunning(appElement, menuBar)
finish(
  [
    "id": receiptId,
    "state": "timeout",
    "stopped": timedOutStop.stopped,
  ], 2)
