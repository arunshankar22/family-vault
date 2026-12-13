package expo.modules.ondeviceai

import android.os.Build
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads the details of a document from text that was already read on this phone, using
 * Gemini Nano through Android AICore (ML Kit GenAI Prompt API). Inference runs on the phone;
 * this module sends nothing anywhere and has no cloud fallback. Google Play services may
 * download the model itself the first time, which carries no document data.
 */
class OnDeviceAIModule : Module() {
  private val model by lazy { Generation.getClient() }

  override fun definition() = ModuleDefinition {
    Name("OnDeviceAI")

    /** "available", "unsupported", or "preparing" (the model can be or is being downloaded). */
    AsyncFunction("status") Coroutine { ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Coroutine "unsupported"
      try {
        when (model.checkStatus()) {
          FeatureStatus.AVAILABLE -> "available"
          FeatureStatus.DOWNLOADABLE, FeatureStatus.DOWNLOADING -> "preparing"
          else -> "unsupported"
        }
      } catch (_: Throwable) {
        "unsupported"
      }
    }

    /** Asks AICore to download Gemini Nano when the phone supports it. Returns the new status. */
    AsyncFunction("prepare") Coroutine { ->
      try {
        when (model.checkStatus()) {
          FeatureStatus.AVAILABLE -> "available"
          FeatureStatus.DOWNLOADABLE, FeatureStatus.DOWNLOADING -> {
            var failed = false
            model.download().collect { s -> if (s is DownloadStatus.DownloadFailed) failed = true }
            if (failed) "preparing" else if (model.checkStatus() == FeatureStatus.AVAILABLE) "available" else "preparing"
          }
          else -> "unsupported"
        }
      } catch (_: Throwable) {
        "unsupported"
      }
    }

    /** Returns the model's answer (JSON text, as asked for in the instructions). */
    AsyncFunction("extract") Coroutine { instructions: String, text: String ->
      if (model.checkStatus() != FeatureStatus.AVAILABLE) {
        throw CodedException("UNAVAILABLE", "Gemini Nano is not available on this phone", null)
      }
      val response = model.generateContent("$instructions\n\nDocument text:\n$text\n\nJSON:")
      response.candidates.firstOrNull()?.text.orEmpty()
    }
  }
}
