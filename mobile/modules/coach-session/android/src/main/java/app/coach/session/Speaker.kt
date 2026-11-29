package app.coach.session

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin

/** Une note : fréquence (Hz), durée (s), départ (s après le début du motif). */
data class Tone(val freq: Double, val dur: Double, val at: Double = 0.0)

/**
 * La voix et les bips.
 * Comme un GPS : on demande au téléphone de baisser la musique le temps d'une annonce
 * (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK), puis on la rend. La musique ne s'arrête jamais.
 */
class Speaker(context: Context) : TextToSpeech.OnInitListener {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val attrs = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()
  private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
    .setAudioAttributes(attrs)
    .build()
  private val tts = TextToSpeech(context.applicationContext, this)
  private var ready = false
  private var speaking = false
  private var voiceName = ""
  private val waiting = mutableListOf<() -> Unit>()
  private val release = Runnable { if (!speaking) audio.abandonAudioFocusRequest(focus) }

  override fun onInit(status: Int) {
    main.post {
      if (status == TextToSpeech.SUCCESS) {
        tts.setAudioAttributes(attrs)
        tts.language = Locale.FRANCE
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(id: String?) {}
          override fun onDone(id: String?) = finished()
          @Deprecated("Deprecated in Java") override fun onError(id: String?) = finished()
        })
        ready = true
        applyVoice()
      }
      waiting.forEach { it() }
      waiting.clear()
    }
  }

  private fun finished() {
    main.post { speaking = false; main.removeCallbacks(release); main.postDelayed(release, 350) }
  }

  /** Lance [block] quand la synthèse vocale est prête. */
  fun whenReady(block: () -> Unit) { if (ready) block() else waiting.add(block) }

  /** Voix françaises du téléphone : nom technique + libellé lisible. */
  fun voices(): List<Map<String, String>> {
    if (!ready) return emptyList()
    return (tts.voices ?: emptySet())
      .filter { it.locale.language == "fr" }
      .sortedWith(compareBy({ it.locale.country != "FR" }, { it.isNetworkConnectionRequired }, { it.name }))
      .map { v ->
        val short = v.name.removePrefix("fr-fr-x-").removePrefix("fr-").substringBefore("#")
        val where = if (v.locale.country != "FR" && v.locale.country.isNotEmpty()) " (${v.locale.country})" else ""
        val net = if (v.isNetworkConnectionRequired) " · en ligne" else ""
        mapOf("name" to v.name, "label" to short + where + net)
      }
  }

  /** "" = voix par défaut, "none" = bips seulement. */
  fun setVoice(name: String) { voiceName = name; applyVoice() }

  private fun applyVoice() {
    if (!ready || voiceName.isEmpty() || voiceName == "none") return
    tts.voices?.firstOrNull { it.name == voiceName }?.let { tts.voice = it }
  }

  fun speak(text: String) {
    if (voiceName == "none") return
    whenReady {
      if (!ready) return@whenReady
      grab()
      speaking = true
      tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "coach-" + System.nanoTime())
    }
  }

  fun stopSpeaking() { if (ready) tts.stop(); speaking = false; main.post(release) }

  /** Joue un motif de bips d'un seul tenant (une piste audio courte). */
  fun beep(vararg tones: Tone) {
    val rate = 44100
    val length = tones.maxOf { it.at + it.dur } + 0.05
    val pcm = ShortArray((length * rate).toInt())
    for (t in tones) {
      val start = (t.at * rate).toInt()
      val n = (t.dur * rate).toInt()
      for (i in 0 until n) {
        val attack = min(1.0, i / (0.01 * rate))
        val decay = 1.0 - i.toDouble() / n
        val v = sin(2 * PI * t.freq * i / rate) * 0.4 * attack * decay * decay
        val k = start + i
        if (k < pcm.size) pcm[k] = (pcm[k] + v * Short.MAX_VALUE).toInt().coerceIn(-32767, 32767).toShort()
      }
    }
    try {
      val track = AudioTrack.Builder()
        .setAudioAttributes(attrs)
        .setAudioFormat(
          AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(rate)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build()
        )
        .setTransferMode(AudioTrack.MODE_STATIC)
        .setBufferSizeInBytes(pcm.size * 2)
        .build()
      track.write(pcm, 0, pcm.size)
      grab()
      track.play()
      val ms = (length * 1000).toLong()
      main.postDelayed({ track.release() }, ms + 200)
      main.removeCallbacks(release)
      main.postDelayed(release, ms + 300)
    } catch (e: Exception) {}
  }

  private fun grab() {
    main.removeCallbacks(release)
    audio.requestAudioFocus(focus)
  }

  fun shutdown() {
    main.removeCallbacksAndMessages(null)
    audio.abandonAudioFocusRequest(focus)
    try { tts.shutdown() } catch (e: Exception) {}
  }
}
