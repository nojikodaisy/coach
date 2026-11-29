package app.coach.session

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Le pont entre l'écran (JavaScript) et le service qui fait tourner la séance. */
class CoachSessionModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // Une voix à part pour lister les voix et le bouton « Tester », sans démarrer de séance.
  private var tester: Speaker? = null
  private fun tester(): Speaker = tester ?: Speaker(context).also { tester = it }

  override fun definition() = ModuleDefinition {
    Name("CoachSession")

    Function("start") { key: String, title: String, kinds: List<String>, secs: List<Int>, at: Double, voice: String, voiceOn: Boolean ->
      SessionService.send(context, SessionService.START) {
        putExtra("key", key)
        putExtra("title", title)
        putExtra("kinds", kinds.toTypedArray())
        putExtra("secs", secs.toIntArray())
        putExtra("at", at)
        putExtra("voice", voice)
        putExtra("voiceOn", voiceOn)
      }
    }

    Function("pause") { SessionService.send(context, SessionService.PAUSE) }
    Function("resume") { SessionService.send(context, SessionService.RESUME) }
    Function("skip") { SessionService.send(context, SessionService.SKIP) }
    Function("prev") { SessionService.send(context, SessionService.PREV) }
    Function("stop") { if (Session.active) SessionService.send(context, SessionService.STOP) }

    Function("setVoice") { voice: String, voiceOn: Boolean ->
      tester?.setVoice(voice)
      if (Session.active) SessionService.send(context, SessionService.VOICE) {
        putExtra("voice", voice)
        putExtra("voiceOn", voiceOn)
      }
    }

    /** L'état lu par l'écran plusieurs fois par seconde. */
    Function("state") {
      mapOf(
        "active" to Session.active,
        "running" to Session.running,
        "key" to Session.key,
        "elapsed" to Session.elapsedMs() / 1000.0
      )
    }

    Function("takeCompleted") { SessionService.takeCompleted(context) }

    AsyncFunction("voices") { promise: Promise ->
      val s = tester()
      s.whenReady { promise.resolve(s.voices()) }
    }

    Function("test") { voice: String ->
      val s = tester()
      s.setVoice(voice)
      if (voice == "none") s.beep(Tone(880.0, .09), Tone(880.0, .09, .5), Tone(1200.0, .09, 1.0))
      else s.speak("Cours, 2 minutes. Tu gères !")
    }

    /** Android 16 : l'utilisateur peut couper les « Live Updates » de l'appli. */
    Function("canPromote") {
      if (Build.VERSION.SDK_INT >= 36) context.getSystemService(NotificationManager::class.java).canPostPromotedNotifications()
      else false
    }

    Function("supportsLiveUpdates") { Build.VERSION.SDK_INT >= 36 }

    /** Numéro de build installé, comparé à la dernière Release GitHub. */
    Function("build") {
      context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode.toInt()
    }

    Function("openNotificationSettings") {
      val intent = if (Build.VERSION.SDK_INT >= 36)
        Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS)
      else
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
      intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { context.startActivity(intent) } catch (e: Exception) {
        context.startActivity(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
      }
    }

    OnDestroy { tester?.shutdown(); tester = null }
  }
}
