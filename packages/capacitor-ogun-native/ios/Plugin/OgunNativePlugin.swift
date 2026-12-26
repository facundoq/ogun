import Foundation
import Capacitor

/**
 * OgunNativePlugin — iOS Capacitor bridge to UniFFI-generated Swift bindings (`ogun_native_ffi`).
 * Invoked transparently by `EngineRouter` for files exceeding the 200 MB WKWebView RAM threshold.
 */
@objc(OgunNativePlugin)
public class OgunNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OgunNativePlugin"
    public let jsName = "OgunNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "hashFilePath", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "encryptFilePath", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "decryptFilePath", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "compressArchivePaths", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "extractArchivePath", returnType: CAPPluginReturnPromise),
    ]

    private let workerQueue = DispatchQueue(label: "dev.ogun.native.ffi", qos: .userInitiated)

    private func resolveSandboxPath(_ rawPath: String) -> String? {
        if rawPath.isEmpty || rawPath.contains("\0") {
            return nil
        }
        let targetPath = URL(fileURLWithPath: rawPath)
            .standardizedFileURL
            .resolvingSymlinksInPath()
            .path

        let fm = FileManager.default
        var roots: [String] = []
        if let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first {
            roots.append(docs.standardizedFileURL.resolvingSymlinksInPath().path)
        }
        if let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask).first {
            roots.append(caches.standardizedFileURL.resolvingSymlinksInPath().path)
        }
        roots.append(fm.temporaryDirectory.standardizedFileURL.resolvingSymlinksInPath().path)

        for root in roots {
            let prefix = root.hasSuffix("/") ? root : root + "/"
            if targetPath.hasPrefix(prefix) {
                return targetPath
            }
        }
        return nil
    }

    @objc func hashFilePath(_ call: CAPPluginCall) {
        guard let rawPath = call.getString("path"),
              let algorithm = call.getString("algorithm") else {
            call.reject("Missing required 'path' or 'algorithm'")
            return
        }
        guard let path = resolveSandboxPath(rawPath) else {
            call.reject("Unauthorized file path outside app sandbox")
            return
        }
        workerQueue.async {
            #if canImport(ogun_native_ffi)
            do {
                let res = try ogun_native_ffi.hashFilePath(path: path, algorithm: algorithm)
                call.resolve([
                    "algorithm": res.algorithm,
                    "hex": res.hex,
                    "byteLength": res.byteLength,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
            #else
            call.reject("ogun_native_ffi XCFramework not linked in this build")
            #endif
        }
    }

    @objc func encryptFilePath(_ call: CAPPluginCall) {
        guard let rawInputPath = call.getString("inputPath"),
              let rawOutputPath = call.getString("outputPath"),
              let passphrase = call.getString("passphrase"),
              let algorithm = call.getString("algorithm") else {
            call.reject("Missing required encryption parameters")
            return
        }
        guard let inputPath = resolveSandboxPath(rawInputPath),
              let outputPath = resolveSandboxPath(rawOutputPath) else {
            call.reject("Unauthorized file path outside app sandbox")
            return
        }
        guard inputPath != outputPath else {
            call.reject("Input and output paths must be distinct")
            return
        }
        workerQueue.async {
            #if canImport(ogun_native_ffi)
            do {
                let res = try ogun_native_ffi.encryptFilePath(
                    inputPath: inputPath,
                    outputPath: outputPath,
                    passphrase: passphrase,
                    algorithm: algorithm
                )
                call.resolve([
                    "outputPath": res.outputPath,
                    "bytesWritten": res.bytesWritten,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
            #else
            call.reject("ogun_native_ffi XCFramework not linked in this build")
            #endif
        }
    }

    @objc func decryptFilePath(_ call: CAPPluginCall) {
        guard let rawInputPath = call.getString("inputPath"),
              let rawOutputPath = call.getString("outputPath"),
              let passphrase = call.getString("passphrase") else {
            call.reject("Missing required decryption parameters")
            return
        }
        guard let inputPath = resolveSandboxPath(rawInputPath),
              let outputPath = resolveSandboxPath(rawOutputPath) else {
            call.reject("Unauthorized file path outside app sandbox")
            return
        }
        guard inputPath != outputPath else {
            call.reject("Input and output paths must be distinct")
            return
        }
        workerQueue.async {
            #if canImport(ogun_native_ffi)
            do {
                let res = try ogun_native_ffi.decryptFilePath(
                    inputPath: inputPath,
                    outputPath: outputPath,
                    passphrase: passphrase
                )
                call.resolve([
                    "outputPath": res.outputPath,
                    "bytesWritten": res.bytesWritten,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
            #else
            call.reject("ogun_native_ffi XCFramework not linked in this build")
            #endif
        }
    }

    @objc func compressArchivePaths(_ call: CAPPluginCall) {
        guard let rawInputPaths = call.getArray("inputPaths", String.self),
              let rawOutputPath = call.getString("outputPath"),
              let format = call.getString("format") else {
            call.reject("Missing required archive compression parameters")
            return
        }
        guard rawInputPaths.count <= 5000 else {
            call.reject("Too many input files for archive compression (max 5000)")
            return
        }
        guard let outputPath = resolveSandboxPath(rawOutputPath) else {
            call.reject("Unauthorized file path outside app sandbox")
            return
        }
        var inputPaths: [String] = []
        inputPaths.reserveCapacity(rawInputPaths.count)
        for raw in rawInputPaths {
            guard let safe = resolveSandboxPath(raw) else {
                call.reject("Unauthorized file path outside app sandbox")
                return
            }
            inputPaths.append(safe)
        }
        workerQueue.async {
            #if canImport(ogun_native_ffi)
            do {
                let res = try ogun_native_ffi.compressArchivePaths(
                    inputPaths: inputPaths,
                    outputPath: outputPath,
                    format: format
                )
                call.resolve([
                    "outputPath": res.outputPath,
                    "bytesWritten": res.bytesWritten,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
            #else
            call.reject("ogun_native_ffi XCFramework not linked in this build")
            #endif
        }
    }

    @objc func extractArchivePath(_ call: CAPPluginCall) {
        guard let rawArchivePath = call.getString("archivePath"),
              let entryPath = call.getString("entryPath"),
              let rawOutputPath = call.getString("outputPath") else {
            call.reject("Missing required archive extraction parameters")
            return
        }
        guard let archivePath = resolveSandboxPath(rawArchivePath),
              let outputPath = resolveSandboxPath(rawOutputPath) else {
            call.reject("Unauthorized file path outside app sandbox")
            return
        }
        guard archivePath != outputPath else {
            call.reject("Input and output paths must be distinct")
            return
        }
        workerQueue.async {
            #if canImport(ogun_native_ffi)
            do {
                let res = try ogun_native_ffi.extractArchivePath(
                    archivePath: archivePath,
                    entryPath: entryPath,
                    outputPath: outputPath
                )
                call.resolve([
                    "outputPath": res.outputPath,
                    "bytesWritten": res.bytesWritten,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
            #else
            call.reject("ogun_native_ffi XCFramework not linked in this build")
            #endif
        }
    }
}
