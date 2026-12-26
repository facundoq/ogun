package dev.ogun.nativeplugin

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.concurrent.Executors

/**
 * OgunNativePlugin — Android Capacitor bridge to UniFFI-generated Kotlin bindings (`ogun_native_ffi`).
 * Streams >200 MB disk-to-disk crypto and archive workloads off the WebView heap.
 */
@CapacitorPlugin(name = "OgunNative")
class OgunNativePlugin : Plugin() {
    private val executor = Executors.newSingleThreadExecutor()

    private fun resolveSandboxPath(rawPath: String?): String? {
        if (rawPath.isNullOrBlank() || rawPath.contains('\u0000')) {
            return null
        }
        return try {
            val target = File(rawPath).canonicalFile
            val targetPath = target.path
            val allowedRoots = listOfNotNull(
                context?.filesDir,
                context?.cacheDir,
                context?.externalCacheDir
            ).map { it.canonicalFile.path }
            val allowed = allowedRoots.any { root ->
                val prefix = if (root.endsWith(File.separator)) root else "$root${File.separator}"
                targetPath.startsWith(prefix)
            }
            if (allowed) targetPath else null
        } catch (_: Exception) {
            null
        }
    }

    @PluginMethod
    fun hashFilePath(call: PluginCall) {
        val rawPath = call.getString("path") ?: return call.reject("Missing 'path'")
        val algorithm = call.getString("algorithm") ?: return call.reject("Missing 'algorithm'")
        val path = resolveSandboxPath(rawPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        executor.execute {
            try {
                // Calls UniFFI-generated Kotlin binding when jniLibs/libogun_native_ffi.so is packaged.
                val ffiClass = Class.forName("uniffi.ogun_native_ffi.Ogun_native_ffiKt")
                val method = ffiClass.getMethod("hashFilePath", String::class.java, String::class.java)
                val res = method.invoke(null, path, algorithm)
                val out = JSObject()
                out.put("algorithm", res.javaClass.getMethod("getAlgorithm").invoke(res))
                out.put("hex", res.javaClass.getMethod("getHex").invoke(res))
                out.put("byteLength", res.javaClass.getMethod("getByteLength").invoke(res))
                call.resolve(out)
            } catch (err: Throwable) {
                call.reject("OgunNative.hashFilePath failed: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    fun encryptFilePath(call: PluginCall) {
        val rawInputPath = call.getString("inputPath") ?: return call.reject("Missing 'inputPath'")
        val rawOutputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val passphrase = call.getString("passphrase") ?: return call.reject("Missing 'passphrase'")
        val algorithm = call.getString("algorithm") ?: return call.reject("Missing 'algorithm'")
        val inputPath = resolveSandboxPath(rawInputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        val outputPath = resolveSandboxPath(rawOutputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        if (inputPath == outputPath) {
            return call.reject("Input and output paths must be distinct")
        }
        executor.execute {
            try {
                val ffiClass = Class.forName("uniffi.ogun_native_ffi.Ogun_native_ffiKt")
                val method = ffiClass.getMethod(
                    "encryptFilePath",
                    String::class.java,
                    String::class.java,
                    String::class.java,
                    String::class.java
                )
                val res = method.invoke(null, inputPath, outputPath, passphrase, algorithm)
                val out = JSObject()
                out.put("outputPath", res.javaClass.getMethod("getOutputPath").invoke(res))
                out.put("bytesWritten", res.javaClass.getMethod("getBytesWritten").invoke(res))
                call.resolve(out)
            } catch (err: Throwable) {
                call.reject("OgunNative.encryptFilePath failed: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    fun decryptFilePath(call: PluginCall) {
        val rawInputPath = call.getString("inputPath") ?: return call.reject("Missing 'inputPath'")
        val rawOutputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val passphrase = call.getString("passphrase") ?: return call.reject("Missing 'passphrase'")
        val inputPath = resolveSandboxPath(rawInputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        val outputPath = resolveSandboxPath(rawOutputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        if (inputPath == outputPath) {
            return call.reject("Input and output paths must be distinct")
        }
        executor.execute {
            try {
                val ffiClass = Class.forName("uniffi.ogun_native_ffi.Ogun_native_ffiKt")
                val method = ffiClass.getMethod(
                    "decryptFilePath",
                    String::class.java,
                    String::class.java,
                    String::class.java
                )
                val res = method.invoke(null, inputPath, outputPath, passphrase)
                val out = JSObject()
                out.put("outputPath", res.javaClass.getMethod("getOutputPath").invoke(res))
                out.put("bytesWritten", res.javaClass.getMethod("getBytesWritten").invoke(res))
                call.resolve(out)
            } catch (err: Throwable) {
                call.reject("OgunNative.decryptFilePath failed: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    fun compressArchivePaths(call: PluginCall) {
        val inputArray = call.getArray("inputPaths") ?: return call.reject("Missing 'inputPaths'")
        val rawOutputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val format = call.getString("format") ?: return call.reject("Missing 'format'")
        if (inputArray.length() > 5000) {
            return call.reject("Too many input files for archive compression (max 5000)")
        }
        val outputPath = resolveSandboxPath(rawOutputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        val paths = mutableListOf<String>()
        for (i in 0 until inputArray.length()) {
            val safe = resolveSandboxPath(inputArray.getString(i))
                ?: return call.reject("Unauthorized file path outside app sandbox")
            paths.add(safe)
        }
        executor.execute {
            try {
                val ffiClass = Class.forName("uniffi.ogun_native_ffi.Ogun_native_ffiKt")
                val method = ffiClass.getMethod(
                    "compressArchivePaths",
                    List::class.java,
                    String::class.java,
                    String::class.java
                )
                val res = method.invoke(null, paths, outputPath, format)
                val out = JSObject()
                out.put("outputPath", res.javaClass.getMethod("getOutputPath").invoke(res))
                out.put("bytesWritten", res.javaClass.getMethod("getBytesWritten").invoke(res))
                call.resolve(out)
            } catch (err: Throwable) {
                call.reject("OgunNative.compressArchivePaths failed: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    fun extractArchivePath(call: PluginCall) {
        val rawArchivePath = call.getString("archivePath") ?: return call.reject("Missing 'archivePath'")
        val entryPath = call.getString("entryPath") ?: return call.reject("Missing 'entryPath'")
        val rawOutputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val archivePath = resolveSandboxPath(rawArchivePath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        val outputPath = resolveSandboxPath(rawOutputPath)
            ?: return call.reject("Unauthorized file path outside app sandbox")
        if (archivePath == outputPath) {
            return call.reject("Input and output paths must be distinct")
        }
        executor.execute {
            try {
                val ffiClass = Class.forName("uniffi.ogun_native_ffi.Ogun_native_ffiKt")
                val method = ffiClass.getMethod(
                    "extractArchivePath",
                    String::class.java,
                    String::class.java,
                    String::class.java
                )
                val res = method.invoke(null, archivePath, entryPath, outputPath)
                val out = JSObject()
                out.put("outputPath", res.javaClass.getMethod("getOutputPath").invoke(res))
                out.put("bytesWritten", res.javaClass.getMethod("getBytesWritten").invoke(res))
                call.resolve(out)
            } catch (err: Throwable) {
                call.reject("OgunNative.extractArchivePath failed: ${err.message}", err)
            }
        }
    }
}
