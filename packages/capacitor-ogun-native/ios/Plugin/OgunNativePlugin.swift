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

    @objc func hashFilePath(_ call: CAPPluginCall) {
        guard let path = call.getString("path"),
              let algorithm = call.getString("algorithm") else {
            call.reject("Missing required 'path' or 'algorithm'")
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
        guard let inputPath = call.getString("inputPath"),
              let outputPath = call.getString("outputPath"),
              let passphrase = call.getString("passphrase"),
              let algorithm = call.getString("algorithm") else {
            call.reject("Missing required encryption parameters")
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
        guard let inputPath = call.getString("inputPath"),
              let outputPath = call.getString("outputPath"),
              let passphrase = call.getString("passphrase") else {
            call.reject("Missing required decryption parameters")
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
        guard let inputPaths = call.getArray("inputPaths", String.self),
              let outputPath = call.getString("outputPath"),
              let format = call.getString("format") else {
            call.reject("Missing required archive compression parameters")
            return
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
        guard let archivePath = call.getString("archivePath"),
              let entryPath = call.getString("entryPath"),
              let outputPath = call.getString("outputPath") else {
            call.reject("Missing required archive extraction parameters")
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
