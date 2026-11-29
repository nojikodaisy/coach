package app.coach.session

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import kotlin.math.ceil

/**
 * La séance en cours. Une seule à la fois, partagée entre le service et le module JS.
 * Le temps est mesuré avec l'horloge du téléphone (elapsedRealtime), qui avance
 * même quand l'écran est éteint.
 */
object Session {
  @Volatile var key = ""
  @Volatile var title = ""
  @Volatile var kinds: Array<String> = emptyArray()   // run, walk, warm, cool
  @Volatile var secs: IntArray = IntArray(0)
  @Volatile var active = false
  @Volatile var running = false
  @Volatile var accMs = 0L
  @Volatile var since = 0L
  @Volatile var voiceOn = true

  val size get() = secs.size
  fun total() = secs.sum()
  fun elapsedMs(): Long = if (running) accMs + (SystemClock.elapsedRealtime() - since) else accMs

  /** → index du bloc, secondes déjà faites dans ce bloc. */
  fun locate(e: Double): Pair<Int, Double> {
    var c = 0.0
    for (i in secs.indices) {
      if (e < c + secs[i]) return i to (e - c)
      c += secs[i]
    }
    return size to 0.0
  }

  fun startOf(i: Int): Long = secs.take(i).sum() * 1000L
}

class SessionService : Service() {
  companion object {
    const val START = "app.coach.START"
    const val PAUSE = "app.coach.PAUSE"
    const val RESUME = "app.coach.RESUME"
    const val SKIP = "app.coach.SKIP"
    const val PREV = "app.coach.PREV"
    const val STOP = "app.coach.STOP"
    const val VOICE = "app.coach.VOICE"

    private const val CHANNEL = "seance"
    private const val NOTIF_ID = 2027
    private const val PREFS = "coach-session"
    private val CORAL = Color.parseColor("#FF5B45")
    private val LILAC = Color.parseColor("#A594F9")

    fun label(kind: String) = when (kind) {
      "run" -> "Cours"
      "walk" -> "Marche"
      "warm" -> "Échauffement"
      else -> "Retour au calme"
    }

    fun mmss(seconds: Double): String {
      val s = maxOf(0, ceil(seconds).toInt())
      val h = s / 3600; val m = s % 3600 / 60; val x = (s % 60).toString().padStart(2, '0')
      return if (h > 0) "$h:${m.toString().padStart(2, '0')}:$x" else "$m:$x"
    }

    /** Pour la voix : « 2 minutes », « 1:30 », « 45 secondes ». */
    fun spoken(s: Int) = when {
      s < 60 -> "$s secondes"
      s % 60 != 0 -> mmss(s.toDouble())
      s == 60 -> "1 minute"
      else -> "${s / 60} minutes"
    }

    /** Séances finies que l'appli n'a pas encore comptées (si elle était fermée). */
    fun takeCompleted(context: Context): List<String> {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val list = prefs.getString("completed", "")!!.split("\n").filter { it.isNotEmpty() }
      prefs.edit().remove("completed").apply()
      return list
    }

    fun send(context: Context, action: String, extras: Intent.() -> Unit = {}) {
      val intent = Intent(context, SessionService::class.java).setAction(action).apply(extras)
      if (action == START) context.startForegroundService(intent) else context.startService(intent)
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private lateinit var speaker: Speaker
  private var wake: PowerManager.WakeLock? = null
  private var cur = -1
  private val cues = mutableSetOf<String>()
  private var lastNotify = 0L
  private val tick = object : Runnable {
    override fun run() {
      if (!Session.running) return
      step()
      if (Session.running) main.postDelayed(this, 200)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    speaker = Speaker(this)
    val channel = NotificationChannel(CHANNEL, "Séance en cours", NotificationManager.IMPORTANCE_DEFAULT).apply {
      description = "Le bloc en cours et le temps restant, aussi sur l'écran verrouillé"
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      START -> start(intent)
      PAUSE -> pause()
      RESUME -> resume()
      SKIP -> seekBlock(+1)
      PREV -> seekBlock(-1)
      VOICE -> {
        Session.voiceOn = intent.getBooleanExtra("voiceOn", true)
        speaker.setVoice(intent.getStringExtra("voice") ?: "")
        if (!Session.voiceOn) speaker.stopSpeaking()
      }
      STOP -> { stopSession(); return START_NOT_STICKY }
    }
    if (!Session.active && intent?.action != START) stopSelf()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    releaseWake()
    speaker.shutdown()
    super.onDestroy()
  }

  // ───────── Commandes ─────────

  private fun start(intent: Intent) {
    Session.key = intent.getStringExtra("key") ?: ""
    Session.title = intent.getStringExtra("title") ?: "Séance"
    Session.kinds = intent.getStringArrayExtra("kinds") ?: emptyArray()
    Session.secs = intent.getIntArrayExtra("secs") ?: IntArray(0)
    Session.voiceOn = intent.getBooleanExtra("voiceOn", true)
    speaker.setVoice(intent.getStringExtra("voice") ?: "")
    Session.accMs = (intent.getDoubleExtra("at", 0.0) * 1000).toLong().coerceIn(0, Session.total() * 1000L)
    Session.since = SystemClock.elapsedRealtime()
    Session.active = true
    Session.running = true
    cur = -1
    cues.clear()
    ServiceCompat.startForeground(
      this, NOTIF_ID, build(),
      if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
    )
    holdWake()
    main.removeCallbacks(tick)
    main.post(tick)
  }

  private fun pause() {
    if (!Session.running) return
    Session.accMs = Session.elapsedMs()
    Session.running = false
    main.removeCallbacks(tick)
    releaseWake()
    say("Pause")
    notifyNow()
  }

  private fun resume() {
    if (Session.running || !Session.active) return
    Session.since = SystemClock.elapsedRealtime()
    Session.running = true
    holdWake()
    say("C'est reparti")
    main.post(tick)
  }

  /** +1 : bloc suivant. -1 : début du bloc, ou bloc d'avant si on vient d'y entrer. */
  private fun seekBlock(dir: Int) {
    if (!Session.active) return
    val (i, inb) = Session.locate(Session.elapsedMs() / 1000.0)
    val target = if (dir > 0) i + 1 else if (inb < 3 && i > 0) i - 1 else i
    Session.accMs = Session.startOf(target.coerceIn(0, Session.size))
    Session.since = SystemClock.elapsedRealtime()
    if (Session.running) { cur = -1; step() } else notifyNow()
  }

  private fun stopSession() {
    Session.active = false
    Session.running = false
    main.removeCallbacks(tick)
    speaker.stopSpeaking()
    releaseWake()
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  // ───────── Le déroulé : annonces, bips, notification ─────────

  private fun step() {
    val e = Session.elapsedMs() / 1000.0
    val (i, inb) = Session.locate(e)
    if (i != cur) {
      cur = i
      cues.clear()
      announce(i)
      if (i >= Session.size) { finish(); return }
      notifyNow()
      return
    }
    val len = Session.secs[i]
    val rem = len - inb
    val r = ceil(rem).toInt()
    if (r in 1..3 && cues.add("b$r")) beep(Tone(if (r == 1) 1200.0 else 880.0, .09))
    if (len >= 180 && rem <= 60 && cues.add("m")) say("Encore une minute")
    if (Session.kinds[i] == "run" && len >= 600 && inb >= len / 2.0 && cues.add("h")) say("Mi-temps, continue comme ça")
    if (SystemClock.elapsedRealtime() - lastNotify > 10_000) notifyNow()
  }

  private fun announce(i: Int) {
    if (i >= Session.size) {
      say("Séance terminée. Bravo, tu peux être fière de toi !")
      beep(Tone(660.0, .15), Tone(880.0, .15, .18), Tone(1100.0, .3, .36))
      return
    }
    val k = Session.kinds[i]
    val s = Session.secs[i]
    val f = if (k == "run") 990.0 else 600.0
    beep(Tone(f, .18), Tone(f, .18, .25))
    say(
      when (k) {
        "warm" -> "Échauffement : marche ${spoken(s)}"
        "cool" -> "Retour au calme : marche ${spoken(s)}"
        else -> "${label(k)}, ${spoken(s)}"
      }
    )
  }

  private fun finish() {
    Session.running = false
    Session.active = false
    Session.accMs = Session.total() * 1000L
    main.removeCallbacks(tick)
    releaseWake()
    val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    prefs.edit().putString("completed", prefs.getString("completed", "") + Session.key + "\n").apply()
    val done = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.coach_notification)
      .setContentTitle("Séance terminée")
      .setContentText("Bravo ! ${mmss(Session.total().toDouble())} · pense à t'étirer.")
      .setColor(CORAL)
      .setSilent(true)
      .setAutoCancel(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(openApp())
      .build()
    post(done)
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH)
    main.postDelayed({ if (!Session.active) stopSelf() }, 8000)   // le temps de finir la phrase
  }

  private fun say(text: String) { if (Session.voiceOn) speaker.speak(text) }
  private fun beep(vararg tones: Tone) { if (Session.voiceOn) speaker.beep(*tones) }

  // ───────── Notification « Live Update » ─────────

  private fun notifyNow() {
    lastNotify = SystemClock.elapsedRealtime()
    if (Session.active) post(build())
  }

  private fun post(n: Notification) {
    try { NotificationManagerCompat.from(this).notify(NOTIF_ID, n) } catch (e: SecurityException) {}
  }

  private fun build(): Notification {
    val e = Session.elapsedMs() / 1000.0
    val (found, inb) = Session.locate(e)
    val n = Session.size
    val i = found.coerceAtMost(n - 1).coerceAtLeast(0)
    val kind = Session.kinds.getOrElse(i) { "run" }
    val len = Session.secs.getOrElse(i) { 0 }
    val rem = if (found < n) len - inb else 0.0
    val accent = if (kind == "run") CORAL else LILAC
    val next = if (i + 1 < n) "Ensuite : ${label(Session.kinds[i + 1]).lowercase()} ${mmss(Session.secs[i + 1].toDouble())}"
      else "Dernier bloc, tu y es presque"

    val b = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.coach_notification)
      .setContentTitle((if (Session.running) "" else "En pause · ") + label(kind))
      .setContentText(if (Session.running) next else "Reste ${mmss(rem)} · $next")
      .setSubText("Bloc ${i + 1}/$n")
      .setColor(accent)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setRequestPromotedOngoing(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(openApp())

    // Compte à rebours tenu par le système : il défile seul, à la seconde, écran verrouillé compris.
    if (Session.running) {
      b.setWhen(System.currentTimeMillis() + (rem * 1000).toLong())
        .setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
    } else {
      b.setShowWhen(false)
    }

    // La barre de la séance : un segment par bloc, corail = courir, lilas = marcher.
    val total = Session.total()
    val done = e.toInt().coerceIn(0, total)
    if (Build.VERSION.SDK_INT >= 36) {
      b.setStyle(
        NotificationCompat.ProgressStyle()
          .setProgressSegments(Session.secs.indices.map {
            NotificationCompat.ProgressStyle.Segment(Session.secs[it])
              .setColor(if (Session.kinds[it] == "run") CORAL else LILAC)
          })
          .setProgress(done)
      )
    } else {
      b.setProgress(total, done, false)
    }

    if (Session.running) {
      b.addAction(0, "Pause", action(PAUSE))
      b.addAction(0, "Suivant", action(SKIP))
    } else {
      b.addAction(0, "Reprendre", action(RESUME))
      b.addAction(0, "Arrêter", action(STOP))
    }
    return b.build()
  }

  private fun action(name: String): PendingIntent =
    PendingIntent.getService(
      this, name.hashCode(),
      Intent(this, SessionService::class.java).setAction(name),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

  private fun openApp(): PendingIntent {
    val launch = packageManager.getLaunchIntentForPackage(packageName)!!
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(this, 1, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  // ───────── Garder le processeur éveillé pendant la séance (pas l'écran) ─────────

  private fun holdWake() {
    if (wake?.isHeld == true) return
    val left = Session.total() * 1000L - Session.elapsedMs()
    wake = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "coach:session")
      .apply { acquire(left + 15 * 60_000L) }
  }

  private fun releaseWake() {
    try { wake?.takeIf { it.isHeld }?.release() } catch (e: Exception) {}
    wake = null
  }
}
