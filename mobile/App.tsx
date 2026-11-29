import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState, Linking, Modal, type ScrollViewInstance, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Text,
  useColorScheme, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path } from 'react-native-svg';
import { CoachSession as N, type SessionState, type Voice } from './modules/coach-session';
import { LABEL, locate, mmss, PROGRAMS, startOf, total } from './src/programs';

/* VOICE everyday, calm and sporty: a tool you glance at mid-run
   IDEA a running watch face: the whole screen turns the colour of what you must do now
   COLOUR coral #ff5b45 = courir, lilac #a594f9 = marcher, ink #17121a, white / night #131016
   TYPE Archivo, condensed width for numbers, normal width for text */
const RUN = '#ff5b45', WALK = '#a594f9', ON = '#17121a';
const THEMES = {
  light: { bg: '#ffffff', ink: '#17121a', mute: '#6d6470', line: '#ebe6ec', chip: '#f5f2f6' },
  dark: { bg: '#131016', ink: '#f4eff5', mute: '#a79fab', line: '#2a2430', chip: '#1d1921' },
};
const F = { text: 'Archivo-Regular', semi: 'Archivo-SemiBold', title: 'Archivo-Bold80', phase: 'Archivo-Bold75', time: 'Archivo-Time' };
const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const DAY = 864e5;
const REPO = 'nojikodaisy/coach';
const IDLE: SessionState = { active: false, running: false, key: '', elapsed: 0 };

const prog = PROGRAMS[0];
const W = prog.weeks;
const fd = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');
const wkDate = (i: number) => new Date(prog.start.getTime() + i * 7 * DAY);
const thisWeek = () => Math.max(0, Math.min(W.length - 1, Math.floor((Date.now() - prog.start.getTime()) / (7 * DAY))));
const store = {
  async get<T>(k: string, d: T): Promise<T> {
    try { const v = await AsyncStorage.getItem('coach-' + k); return v ? JSON.parse(v) : d; } catch { return d; }
  },
  set(k: string, v: unknown) { AsyncStorage.setItem('coach-' + k, JSON.stringify(v)).catch(() => {}); },
};

export default function App() {
  return <SafeAreaProvider><Coach /></SafeAreaProvider>;
}

function Coach() {
  const t = THEMES[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [wk, setWk] = useState(thisWeek);
  const [va, setVa] = useState(0);
  const [done, setDone] = useState<Record<string, number>>({});
  const [voiceOn, setVoiceOn] = useState(true);
  const [vName, setVName] = useState('');
  const [voices, setVoices] = useState<Voice[]>([]);
  const [picker, setPicker] = useState(false);
  const [ns, setNs] = useState<SessionState>(IDLE);   // la séance vue du service Android
  const [pos, setPos] = useState(0);                   // position choisie avant de démarrer
  const [finished, setFinished] = useState(false);
  const [askLive, setAskLive] = useState(false);
  const loaded = useRef(false);

  const sess = W[wk][Math.min(va, W[wk].length - 1)];
  const key = `${prog.id}:${wk}:${va}`;
  const tot = total(sess);
  const mine = ns.active && ns.key === key;
  const running = mine && ns.running;
  const e = mine ? ns.elapsed : finished ? tot : pos;
  const [i, inb] = locate(sess, e);
  const b = sess.blocks;

  // ───────── Chargement ─────────
  useEffect(() => {
    (async () => {
      const [w, d, vo, vn] = await Promise.all([
        store.get(prog.id + '-wk', thisWeek()), store.get(prog.id + '-done', {}),
        store.get('voice', true), store.get('vname', ''),
      ]);
      setDone(d); setVoiceOn(vo); setVName(vn);
      const s = N?.state();
      if (s?.active && s.key.startsWith(prog.id + ':')) {        // séance déjà en cours (appli rouverte)
        const [, w2, v2] = s.key.split(':').map(Number);
        setWk(w2); setVa(v2); setNs(s);
      } else setWk(Math.min(w, W.length - 1));
      loaded.current = true;
    })();
    N?.voices().then(setVoices).catch(() => {});
  }, []);

  // Nouvelle version publiée sur GitHub ? On propose de la télécharger.
  const [update, setUpdate] = useState<string | null>(null);
  useEffect(() => {
    if (!N) return;
    fetch('https://api.github.com/repos/' + REPO + '/releases/latest')
      .then(r => r.json())
      .then(rel => {
        const n = Number(String(rel.tag_name || '').replace('android-', ''));
        const apk = (rel.assets || []).find((a: { name: string }) => a.name === 'Coach.apk');
        if (apk && n > N!.build()) setUpdate(apk.browser_download_url);
      })
      .catch(() => {});
  }, []);

  const checkLive = useCallback(() => {
    setAskLive(!!N && N.supportsLiveUpdates() && !N.canPromote());
  }, []);
  useEffect(checkLive, [checkLive]);

  // ───────── Lecture de l'état du service (4 fois par seconde, appli ouverte) ─────────
  useEffect(() => {
    const native = N;
    if (!native) return;
    let n = 0, active = AppState.currentState === 'active';
    const id = setInterval(() => {
      if (!active) return;
      setNs(native.state());
      if (n++ % 4 === 0) {
        const keys = native.takeCompleted();
        if (keys.length) {
          setDone(d => {
            const next = { ...d };
            for (const k of keys) {
              const [p, w] = k.split(':');
              if (p === prog.id) next[w] = (next[w] || 0) + 1;
            }
            store.set(prog.id + '-done', next);
            return next;
          });
          if (keys.includes(key)) setFinished(true);
        }
      }
    }, 250);
    const sub = AppState.addEventListener('change', s => { active = s === 'active'; if (active) checkLive(); });
    return () => { clearInterval(id); sub.remove(); };
  }, [key, checkLive]);

  // ───────── Commandes ─────────
  async function play() {
    if (!N) return;
    const n = N;
    if (mine) { running ? n.pause() : n.resume(); setNs(n.state()); return; }
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
    }
    setFinished(false);
    n.start(key, sess.name, b.map(x => x[0]), b.map(x => x[1]), pos >= tot ? 0 : pos, vName, voiceOn);
    setTimeout(() => { setNs(n.state()); checkLive(); }, 300);
  }
  function reset() { if (mine) N?.stop(); setPos(0); setFinished(false); setNs(IDLE); }
  function skip() {
    if (mine) return N?.skip();
    setFinished(false); setPos(Math.min(tot, startOf(sess, i + 1)));
  }
  function prev() {
    if (mine) return N?.prev();
    setFinished(false); setPos(startOf(sess, inb < 3 && i > 0 ? i - 1 : i));
  }
  function choose(w: number, v: number) {
    if (ns.active) N?.stop();
    setWk(w); setVa(v); setPos(0); setFinished(false); setNs(IDLE);
    store.set(prog.id + '-wk', w);
  }
  function toggleVoice() {
    const on = !voiceOn; setVoiceOn(on); store.set('voice', on); N?.setVoice(vName, on);
  }
  function pickVoice(name: string) {
    setVName(name); store.set('vname', name); N?.setVoice(name, voiceOn); setPicker(false);
  }

  // ───────── Ce qu'on affiche ─────────
  const over = i >= b.length;
  const kind = over ? null : b[i][0];
  const stageBg = over ? t.chip : kind === 'run' ? RUN : WALK;
  const fg = over ? t.ink : ON;
  const phase = over ? 'Bravo !' : e === 0 && !running ? 'Prête ?' : LABEL[kind!];
  const nx = b[i + 1];
  const nextText = over ? 'Séance terminée. Pense à t\'étirer.'
    : nx ? 'Ensuite : ' + LABEL[nx[0]].toLowerCase() + ' ' + mmss(nx[1]) : 'Dernier bloc, tu y es presque';
  const days = prog.goal ? Math.ceil((prog.goal.date.getTime() - Date.now()) / DAY) : 0;
  const vIndex = voices.findIndex(v => v.name === vName);
  const vLabel = vName === 'none' ? 'Bips seulement'
    : vIndex >= 0 ? `Voix ${vIndex + 1} · ${voices[vIndex].label}` : 'Voix du téléphone';
  const timeSize = Math.min(230, Math.max(96, width * 0.3));

  const s = useMemo(() => styles(t), [t]);

  return (
    <View style={[s.app, { paddingTop: insets.top }]}>
      <StatusBar style="auto" />
      <View style={s.header}>
        <View style={s.top}>
          <Text style={[s.h1, { fontSize: Math.min(40, Math.max(28, width * 0.06)) }]}>Coach</Text>
          {prog.goal && <Text style={s.race}>{days > 0 ? `J-${days} · ${prog.goal.label}` : prog.goal.label}</Text>}
        </View>
        <Weeks wk={wk} done={done} onPick={w => choose(w, 0)} s={s} />
        <View style={s.desc}>
          {W[wk].map((x, j) => (
            <Pressable key={j} onPress={() => choose(wk, j)} style={[s.var, j === va && s.varOn]}>
              <Text style={[s.varText, j === va && { fontFamily: F.semi }]}>{x.name}</Text>
            </Pressable>
          ))}
          {sess.info && <Text style={s.race}>{sess.info}</Text>}
        </View>
      </View>

      <View style={[s.stage, { backgroundColor: stageBg }]}>
        <Text style={[s.phase, { color: fg, fontSize: Math.min(84, Math.max(40, width * 0.11)) }]}>{phase}</Text>
        <Text style={[s.time, { color: fg, fontSize: timeSize, lineHeight: timeSize * 0.95 }]}>{over ? '0:00' : mmss(b[i][1] - inb)}</Text>
        <Text style={[s.next, { color: fg }]}>{nextText}</Text>
        <View style={s.track}>
          {b.map((x, j) => (
            <View key={j} style={[s.seg, { flex: x[1] / tot, backgroundColor: alpha(fg, x[0] === 'run' ? .38 : .18) }]}>
              <View style={{ width: `${j < i ? 100 : j === i ? Math.min(100, (inb / x[1]) * 100) : 0}%`, height: '100%', backgroundColor: fg }} />
            </View>
          ))}
        </View>
        <View style={s.stats}>
          <Text style={[s.stat, { color: fg }]}>Écoulé {mmss(Math.min(e, tot))}</Text>
          <Text style={[s.stat, { color: fg }]}>{over ? '' : `Bloc ${i + 1}/${b.length}`}</Text>
          <Text style={[s.stat, { color: fg }]}>Reste {mmss(tot - e)}</Text>
        </View>
      </View>

      <View style={s.ctrl}>
        <Round s={s} label="Recommencer" onPress={reset} d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" color={t.ink} />
        <Round s={s} label="Bloc précédent" onPress={prev} d="M6 6h2v12H6zM9.5 12 18 18V6z" color={t.ink} />
        <Pressable accessibilityLabel={running ? 'Pause' : 'Démarrer'} onPress={play} style={s.play}>
          <Svg viewBox="0 0 24 24" width={34} height={34}>
            <Path fill={t.bg} d={running ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5v14l11-7z'} />
          </Svg>
        </Pressable>
        <Round s={s} label="Bloc suivant" onPress={skip} d="M6 18l8.5-6L6 6zM16 6h2v12h-2z" color={t.ink} />
        <Round s={s} label="Voix" onPress={toggleVoice} color={t.ink} off={!voiceOn}
          d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z" />
      </View>

      <View style={[s.set, { paddingBottom: Math.max(14, insets.bottom) }]}>
        <Pressable style={s.select} onPress={() => setPicker(true)}>
          <Text style={s.selectText} numberOfLines={1}>{vLabel}</Text>
        </Pressable>
        <Pressable style={s.var} onPress={() => N?.test(vName)}><Text style={s.varText}>Tester</Text></Pressable>
        {askLive && (
          <Pressable style={[s.var, s.varOn]} onPress={() => N?.openNotificationSettings()}>
            <Text style={[s.varText, { fontFamily: F.semi }]}>Activer le direct</Text>
          </Pressable>
        )}
        {update && (
          <Pressable style={[s.var, { borderColor: RUN }]} onPress={() => Linking.openURL(update)}>
            <Text style={[s.varText, { fontFamily: F.semi }]}>Mise à jour</Text>
          </Pressable>
        )}
        {!N && <Text style={s.race}>Le chrono en arrière-plan n'existe que sur Android pour l'instant.</Text>}
      </View>

      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={s.scrim} onPress={() => setPicker(false)}>
          <View style={[s.sheet, { paddingBottom: Math.max(16, insets.bottom) }]}>
            <Text style={s.sheetTitle}>Voix</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {[...voices.map((v, j) => ({ name: v.name, label: `Voix ${j + 1} · ${v.label}` })),
                ...(voices.length ? [] : [{ name: '', label: 'Voix du téléphone' }]),
                { name: 'none', label: 'Bips seulement' }].map(v => (
                <Pressable key={v.name || 'default'} onPress={() => pickVoice(v.name)} style={s.option}>
                  <Text style={[s.optionText, v.name === vName && { fontFamily: F.semi }]}>{v.label}</Text>
                  {v.name === vName && <View style={s.dot} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function Weeks({ wk, done, onPick, s }: { wk: number; done: Record<string, number>; onPick: (w: number) => void; s: ReturnType<typeof styles> }) {
  const ref = useRef<ScrollViewInstance>(null);
  const xs = useRef<number[]>([]);
  const { width } = useWindowDimensions();
  const centered = useRef(false);
  const center = (x: number) => ref.current?.scrollTo({ x: Math.max(0, x - width / 2 + 40), animated: centered.current });
  useEffect(() => { if (xs.current[wk] != null) center(xs.current[wk]); }, [wk]);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.weeks}>
      {W.map((_, j) => (
        <Pressable key={j} onPress={() => onPick(j)} style={[s.wk, j === wk && s.wkOn]}
          onLayout={ev => {
            xs.current[j] = ev.nativeEvent.layout.x;
            if (j === wk && !centered.current) { center(xs.current[j]); centered.current = true; }
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[s.wkB, j === wk && s.wkOnText]}>Sem. {j + 1}</Text>
            {!!done[j] && <View style={[s.dot, { marginLeft: 6 }]} />}
          </View>
          <Text style={[s.wkS, j === wk && s.wkOnText, j === wk && { opacity: .7 }]}>{fd(wkDate(j))}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Round({ d, label, onPress, color, off, s }: { d: string; label: string; onPress: () => void; color: string; off?: boolean; s: ReturnType<typeof styles> }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityState={off == null ? undefined : { selected: !off }} onPress={onPress} style={s.round}>
      <Svg viewBox="0 0 24 24" width={24} height={24}><Path fill={color} d={d} /></Svg>
      {off && <View style={[s.slash, { backgroundColor: color }]} />}
    </Pressable>
  );
}

const styles = (t: typeof THEMES.light) => StyleSheet.create({
  app: { flex: 1, backgroundColor: t.bg },
  header: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 10 },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  h1: { fontFamily: F.title, color: t.ink, letterSpacing: -0.6, includeFontPadding: false },
  race: { fontFamily: F.text, color: t.mute, fontSize: 14 },
  weeks: { gap: 8, paddingTop: 14, paddingBottom: 6, paddingHorizontal: 2 },
  wk: { backgroundColor: t.chip, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, minWidth: 66, minHeight: 52 },
  wkOn: { backgroundColor: t.ink },
  wkOnText: { color: t.bg },
  wkB: { fontFamily: F.title, fontSize: 16, color: t.ink },
  wkS: { fontFamily: F.text, fontSize: 13, color: t.mute },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: RUN },
  desc: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 },
  var: { borderWidth: 1.5, borderColor: t.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  varOn: { borderColor: t.ink },
  varText: { fontFamily: F.text, fontSize: 15, color: t.ink },
  stage: { flex: 1, justifyContent: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 16 },
  phase: { fontFamily: F.phase, letterSpacing: -1, includeFontPadding: false },
  time: { fontFamily: F.time, letterSpacing: -4, includeFontPadding: false, fontVariant: ['tabular-nums'] },
  next: { fontFamily: F.text, fontSize: 17, opacity: .8, minHeight: 26 },
  track: { flexDirection: 'row', gap: 3, height: 22, marginTop: 6 },
  seg: { borderRadius: 4, overflow: 'hidden' },
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  stat: { fontFamily: F.text, fontSize: 15, opacity: .85, fontVariant: ['tabular-nums'] },
  ctrl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingVertical: 16, paddingHorizontal: 16 },
  round: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: t.line, alignItems: 'center', justifyContent: 'center' },
  slash: { position: 'absolute', width: 30, height: 2, transform: [{ rotate: '-45deg' }] },
  play: { width: 84, height: 84, borderRadius: 42, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' },
  set: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  select: { backgroundColor: t.chip, borderWidth: 1.5, borderColor: t.line, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, minHeight: 44, maxWidth: 260, justifyContent: 'center' },
  selectText: { fontFamily: F.text, fontSize: 16, color: t.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: t.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 18, paddingHorizontal: 16 },
  sheetTitle: { fontFamily: F.title, fontSize: 24, color: t.ink, marginBottom: 8 },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.line },
  optionText: { fontFamily: F.text, fontSize: 16, color: t.ink },
});
