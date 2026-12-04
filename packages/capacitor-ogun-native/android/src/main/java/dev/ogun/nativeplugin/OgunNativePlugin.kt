package dev.ogun.nativeplugin

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors

/**
 * OgunNativePlugin — Android Capacitor bridge to UniFFI-generated Kotlin bindings (`ogun_native_ffi`).
 * Streams >200 MB disk-to-disk crypto and archive workloads off the WebView heap.
 */
@CapacitorPlugin(name = "OgunNative")
class OgunNativePlugin : Plugin() {
    private val executor = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun hashFilePath(call: PluginCall) {
        val path = call.getString("path") ?: return call.reject("Missing 'path'")
        val algorithm = call.getString("algorithm") ?: return call.reject("Missing 'algorithm'")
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
        val inputPath = call.getString("inputPath") ?: return call.reject("Missing 'inputPath'")
        val outputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val passphrase = call.getString("passphrase") ?: return call.reject("Missing 'passphrase'")
        val algorithm = call.getString("algorithm") ?: return call.reject("Missing 'algorithm'")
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
        val inputPath = call.getString("inputPath") ?: return call.reject("Missing 'inputPath'")
        val outputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val passphrase = call.getString("passphrase") ?: return call.reject("Missing 'passphrase'")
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
        val outputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
        val format = call.getString("format") ?: return call.reject("Missing 'format'")
        val paths = mutableListOf<String>()
        for (i in 0 until inputArray.length()) {
            paths.add(inputArray.getString(i))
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
        val archivePath = call.getString("archivePath") ?: return call.reject("Missing 'archivePath'")
        val entryPath = call.getString("entryPath") ?: return call.reject("Missing 'entryPath'")
        val outputPath = call.getString("outputPath") ?: return call.reject("Missing 'outputPath'")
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
