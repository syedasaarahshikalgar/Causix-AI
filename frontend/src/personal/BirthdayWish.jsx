import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ArrowDown, ArrowUpRight, Check, LoaderCircle, Maximize2, Minimize2, Music2, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import './birthday.css';

const path = '/saarah/birthday/wish';
function BirthdayMusic() {
  const audio = useRef(null), allowAutoStart = useRef(true);
  const [playing, setPlaying] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const player = audio.current;
    let active = true;
    const removeUnlock = () => {
      document.removeEventListener('click', unlock);
      document.removeEventListener('keydown', unlock);
    };
    const start = () => {
      if (!player || !active || !allowAutoStart.current || document.hidden) return;
      player.volume = .2;
      player.play().catch(error => {
        if (!active || !allowAutoStart.current || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') setWaiting(true);
        else setError('Music could not load. Tap the music button to try again.');
      });
    };
    const unlock = event => {
      // The dedicated control handles its own click, including an intentional pause.
      if (event.target instanceof Element && event.target.closest('.bd-music')) return;
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      start();
    };
    const playing = () => { removeUnlock(); if (active) setWaiting(false); };
    const quietWhenAway = () => { if (document.hidden) player?.pause(); };
    player?.addEventListener('playing', playing);
    document.addEventListener('click', unlock);
    document.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', quietWhenAway);
    start();
    return () => {
      active = false;
      removeUnlock();
      document.removeEventListener('visibilitychange', quietWhenAway);
      player?.removeEventListener('playing', playing);
      player?.pause();
    };
  }, []);
  return <div className="bd-music">
    <audio ref={audio} src="/audio/birthday-music-box.wav" preload="auto" loop onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setBusy(false); setError('Music could not load. Tap to try again.'); }} />
    <button className={`bd-motion bd-music-toggle ${playing ? 'bd-music-playing' : ''}`} disabled={busy} aria-label={playing ? 'Pause birthday music' : 'Play birthday music'} aria-pressed={playing} title={error || 'A gentle birthday music-box tune'} onClick={async () => {
      const player = audio.current;
      if (!player || busy) return;
      allowAutoStart.current = false;
      setWaiting(false);
      setError('');
      if (!player.paused) { player.pause(); return; }
      setBusy(true);
      try { player.volume = .2; await player.play(); }
      catch { setError('Music could not start. Tap to try again.'); }
      finally { setBusy(false); }
    }}>
      {busy ? <LoaderCircle className="spin" size={14} /> : playing ? <Pause size={14} /> : <Music2 size={14} />}
      <span>{playing ? 'A little birthday melody' : waiting ? 'Tap anywhere for music' : 'Play a little music'}</span>
      <span className="bd-music-bars" aria-hidden="true"><i /><i /><i /></span>
    </button>
    {error && <span className="bd-music-error" role="status">{error}</span>}
  </div>;
}
function Flower({ className = '', color = '#ed7358' }) {
  return <svg className={className} viewBox="0 0 100 100" fill="none" aria-hidden="true"><g fill={color}>{Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx="50" cy="24" rx="12" ry="22" transform={`rotate(${i * 45} 50 50)`} />)}</g><circle cx="50" cy="50" r="17" fill="#f9d85e" /><path d="M43 50q7 9 14 0" stroke="#414939" strokeWidth="2.5" strokeLinecap="round" /><circle cx="44" cy="44" r="1.7" fill="#414939" /><circle cx="56" cy="44" r="1.7" fill="#414939" /></svg>;
}
function ComplimentStickers() {
  return <div className="bd-compliment-stickers" aria-label="Two little compliments, just for you">
    <div className="bd-pretty-sticker">
      <span className="bd-sticker-mini">A SMALL OBSERVATION</span>
      <Flower className="bd-pretty-flower" color="#dba29a" />
      <span className="bd-pretty-caption">effortlessly<br /><strong>beautiful.</strong></span>
      <span className="bd-sticker-handwriting">just by being you.</span>
      <span className="bd-pretty-star" aria-hidden="true">✧</span>
    </div>
    <div className="bd-eyes-sticker">
      <span className="bd-sticker-mini">AND THOSE EYES…</span>
      <span className="bd-sticker-stardust" aria-hidden="true">✧</span>
      <span className="bd-eyes-caption">a little <em>stardust.</em></span>
      <span className="bd-sticker-handwriting">the prettiest kind of sparkle.</span>
    </div>
  </div>;
}
function BirthdayTreat() {
  return <figure className="bd-birthday-treat" aria-label="A hot plate of tahari with rising steam and a Pepsi on the side">
    <span className="bd-treat-eyebrow">AND OF COURSE, A LITTLE BIRTHDAY TREAT</span>
    <div className="bd-treat-scene">
      <div className="bd-tahari-photo">
        <img src="/images/birthday-tahari.png" alt="A white platter of golden tahari rice with meat and green chillies" loading="lazy" decoding="async" />
        <span className="bd-tahari-label">fresh & hot <span aria-hidden="true">✷</span></span>
      </div>
      <svg className="bd-tahari-steam" viewBox="0 0 160 120" fill="none" aria-hidden="true">
        <path d="M32 110c-27-24 26-33 1-58S43 23 37 8" /><path d="M80 116c-30-29 29-35 2-64S91 22 85 4" /><path d="M128 110c-27-24 26-33 1-58s10-29 4-44" />
      </svg>
      <div className="bd-pepsi-side">
      <span className="bd-pepsi-caption">something chilled<br />on the side. <span aria-hidden="true">↗</span></span>
      <svg className="bd-pepsi-can" viewBox="0 0 110 210" fill="none" role="img" aria-label="A chilled Pepsi can">
        <defs><linearGradient id="bd-pepsi-metal" x1="8" y1="0" x2="104" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#718da2" /><stop offset=".25" stopColor="#e2e9e8" /><stop offset=".7" stopColor="#b5c4ca" /><stop offset="1" stopColor="#6b8799" /></linearGradient><linearGradient id="bd-pepsi-blue" x1="13" y1="0" x2="100" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#143a85" /><stop offset=".3" stopColor="#3067b1" /><stop offset=".64" stopColor="#245a9e" /><stop offset="1" stopColor="#183a79" /></linearGradient><clipPath id="bd-pepsi-globe"><circle cx="55" cy="98" r="26" /></clipPath></defs>
        <ellipse cx="55" cy="198" rx="47" ry="7" fill="#34483c" opacity=".12" />
        <path d="M19 20q36-12 72 0l5 17v143q-41 19-82 0V37Z" fill="url(#bd-pepsi-metal)" />
        <path d="M16 39q39 13 78 0v135q-39 16-78 0Z" fill="url(#bd-pepsi-blue)" />
        <path d="M24 48v117" stroke="#c7e2ff" strokeWidth="4" opacity=".13" strokeLinecap="round" />
        <ellipse cx="55" cy="21" rx="36" ry="9" fill="url(#bd-pepsi-metal)" stroke="#8c9fac" strokeWidth="1.5" />
        <ellipse cx="55" cy="21" rx="28" ry="5" fill="#a7b8c0" /><ellipse cx="55" cy="20" rx="10" ry="3" fill="#dfe6e5" stroke="#829ba9" strokeWidth="1" />
        <circle cx="55" cy="98" r="29" fill="#112a52" /><circle cx="55" cy="98" r="26" fill="#fdfbf1" />
        <g clipPath="url(#bd-pepsi-globe)"><path d="M27 71h56v19c-22 1-35 18-56 14Z" fill="#df514b" /><path d="M27 110c22 3 37-14 56-13v29H27Z" fill="#2459a0" /></g>
        <text x="55" y="149" textAnchor="middle" fill="#fffdf5" fontFamily="Arial, sans-serif" fontSize="19" fontWeight="700" letterSpacing="-.7">pepsi</text>
        <path d="M18 179q37 13 74 0" stroke="#dce7e7" strokeWidth="2" opacity=".6" />
        <g fill="#d9eeff" opacity=".55"><ellipse cx="34" cy="65" rx="1.7" ry="2.6" /><ellipse cx="77" cy="56" rx="1.4" ry="2.2" /><ellipse cx="82" cy="123" rx="1.7" ry="2.6" /><ellipse cx="29" cy="134" rx="1.2" ry="2" /><ellipse cx="71" cy="165" rx="1.4" ry="2.3" /></g>
      </svg>
      </div>
    </div>
    <figcaption><strong>Hot tahari. Chilled Pepsi.</strong><span>Now that’s a birthday plan.</span></figcaption>
  </figure>;
}
function Cake({ blown = false }) {
  return <svg viewBox="0 0 180 180" fill="none" aria-hidden="true"><ellipse cx="90" cy="153" rx="74" ry="10" fill="#375f4e" opacity=".1" /><path d="M32 111h116v34q-58 20-116 0z" fill="#f0b1b5" /><ellipse cx="90" cy="111" rx="58" ry="17" fill="#fff4dc" /><path d="M32 112v14q8 10 14 0t14 0t14 0t14 0t14 0t14 0t14 0t18 0v-14" fill="#fff4dc" /><path d="M47 141q43 12 86 0" stroke="#d7828a" strokeWidth="3" strokeDasharray="3 7" /><path d="M65 96V65m25 29V58m25 38V65" stroke="#5279b3" strokeWidth="7" /><path d="M62 73l6 5m19-13 6 5m19 3 6 5m-56 6 6 5m19-13 6 5m19 3 6 5" stroke="#fff4dc" strokeWidth="2" />{!blown && <g className="bd-flames" fill="#efae35"><path d="M65 60q-12-7 0-23 12 16 0 23" /><path d="M90 53q-12-7 0-23 12 16 0 23" /><path d="M115 60q-12-7 0-23 12 16 0 23" /></g>}<circle cx="51" cy="107" r="4" fill="#df694e" /><circle cx="127" cy="109" r="4" fill="#df694e" /><path d="m75 111 6-3m21 7 5-3" stroke="#5279b3" strokeWidth="3" strokeLinecap="round" /></svg>;
}
function Balloons() {
  return <svg className="bd-balloons" viewBox="0 0 190 350" fill="none" aria-hidden="true"><path d="M65 145c-50 70 60 85 12 180M136 110c55 90-74 120-30 225M102 195c-35 45 36 70-7 145" stroke="#a2977a" strokeWidth="1.2" /><g className="bd-balloon-one"><ellipse cx="61" cy="87" rx="43" ry="57" fill="#c3cfe1" transform="rotate(-18 61 87)" /><path d="m60 142-5 9 13-2z" fill="#a5b9d3" /><path d="M35 57q-12 14-9 31" stroke="#f6f5ed" strokeWidth="4" strokeLinecap="round" opacity=".65" /></g><g className="bd-balloon-two"><ellipse cx="132" cy="61" rx="41" ry="53" fill="#e9b3ac" transform="rotate(16 132 61)" /><path d="m135 112-4 10 13-2z" fill="#d99a95" /><path d="M111 32q-11 10-11 25" stroke="#fff3e5" strokeWidth="4" strokeLinecap="round" opacity=".7" /></g><g className="bd-balloon-three"><ellipse cx="104" cy="151" rx="38" ry="49" fill="#c7b6d3" /><path d="m104 198-7 9h13z" fill="#b09abd" /><path d="M86 127q-9 9-9 21" stroke="#fff3e5" strokeWidth="4" strokeLinecap="round" opacity=".6" /></g></svg>;
}
function LittleNotes({ notes }) {
  const [revealed, setRevealed] = useState([]);
  return <section className="bd-little-notes" aria-labelledby="bd-notes-title">
    <span className="bd-eyebrow">A FEW MORE THINGS, TUCKED AWAY FOR YOU</span>
    <h2 id="bd-notes-title">Good things come<br />in <em>little notes.</em></h2>
    <p>Three tiny reminders. Open whichever one you need.</p>
    <div className="bd-notes-grid">{notes.map((note, index) => {
      const open = revealed.includes(index);
      return <button key={note.label} className={`bd-pocket-note bd-note-${note.color} ${open ? 'bd-note-revealed' : ''}`} aria-expanded={open} aria-controls={`bd-note-message-${index}`} onClick={() => setRevealed(values => open ? values.filter(value => value !== index) : [...values, index])}>
        <span className="bd-note-number">0{index + 1}<span aria-hidden="true">{['✿', '✧', '✳'][index]}</span></span>
        <span className="bd-note-label">{note.label}</span>
        <span className="bd-note-content" id={`bd-note-message-${index}`} hidden={!open}><strong>{note.title}</strong><span>{note.message}</span></span>
        {!open && <span className="bd-note-fold" aria-hidden="true">a small reminder,<br />just for you.</span>}
        <span className="bd-note-action">{open ? 'Fold this little note' : 'Unfold a little happy'}<ArrowUpRight size={15} /></span>
      </button>;
    })}</div>
    <span className="bd-notes-postscript">No grand speech. Just a few things I hope you never forget.</span>
  </section>;
}
function Confetti({ burst, paused }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!burst || paused || !canvas.current) return;
    const node = canvas.current, ctx = node.getContext('2d');
    if (!ctx) return;
    const width = innerWidth, height = innerHeight, ratio = Math.min(devicePixelRatio || 1, 2);
    node.width = width * ratio; node.height = height * ratio; ctx.scale(ratio, ratio);
    const colors = ['#ef765a', '#efbd48', '#436aa1', '#658a64', '#b19ac7', '#f4a5ac'];
    const pieces = Array.from({ length: 150 }, (_, i) => ({
      x: i % 2 ? width * .08 : width * .92, y: height * .75,
      vx: (i % 2 ? 1 : -1) * (150 + Math.random() * 360), vy: -350 - Math.random() * 480,
      spin: Math.random() * 6, r: Math.random() * 7, color: colors[i % colors.length], size: 5 + Math.random() * 6,
    }));
    let id, last, started;
    const frame = time => {
      started ??= time;
      const dt = Math.min((time - (last ?? time)) / 1000, .035); last = time;
      ctx.clearRect(0, 0, width, height);
      for (const p of pieces) {
        p.vy += 330 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.spin * dt;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - (time - started) / 4200); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .55); ctx.restore();
      }
      if (time - started < 4200) id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(id); ctx.clearRect(0, 0, width, height); };
  }, [burst, paused]);
  return <canvas ref={canvas} className="bd-confetti" aria-hidden="true" />;
}
export default function BirthdayWish() {
  const [state, setState] = useState({ loading: true });
  const [opened, setOpened] = useState(false), [burst, setBurst] = useState(0), [wish, setWish] = useState(false);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(false);
  const [fullScreen, setFullScreen] = useState(false), [screenError, setScreenError] = useState('');
  const letter = useRef(null), timer = useRef(null);
  const still = paused || reduce;
  const load = async signal => {
    setState({ loading: true });
    try {
      const response = await fetch('/api/personal/birthday', { credentials: 'same-origin', cache: 'no-store', signal });
      if (response.status === 401) return setState({ login: true });
      if (response.status === 404 || response.status === 403) return setState({ denied: true });
      if (!response.ok) throw new Error('Please try again in a moment.');
      setState({ data: await response.json() });
    } catch (error) { if (error.name !== 'AbortError') setState({ error: 'This page could not be opened. Please try again.' }); }
  };
  useEffect(() => {
    const controller = new AbortController(); load(controller.signal);
    const media = matchMedia('(prefers-reduced-motion: reduce)'), update = () => setReduce(media.matches);
    media.addEventListener('change', update);
    const screenChanged = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', screenChanged);
    const meta = document.createElement('meta'); meta.name = 'robots'; meta.content = 'noindex, nofollow, noarchive'; document.head.appendChild(meta);
    const oldTitle = document.title;
    return () => { controller.abort(); document.removeEventListener('fullscreenchange', screenChanged); media.removeEventListener('change', update); clearTimeout(timer.current); meta.remove(); document.title = oldTitle; };
  }, []);
  useEffect(() => { if (state.data) document.title = 'A little birthday surprise'; }, [state.data]);
  if (state.login) return <Navigate replace to={`/login?next=${encodeURIComponent(path)}`} />;
  if (!state.data) return <main className="birthday-page bd-gate"><span className="bd-mini-star" aria-hidden="true">✳</span>{state.loading ? <><LoaderCircle className="spin" size={22} /><p>One little moment…</p></> : state.denied ? <><h1>Page not found.</h1><p>This page isn’t available for this account.</p></> : <><h1>A little pause.</h1><p role="alert">{state.error}</p><button className="bd-pill" onClick={() => load()}>Try again <RotateCcw size={15} /></button></>}</main>;
  const data = state.data;
  const openLetter = () => {
    if (opened) { letter.current?.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'start' }); return; }
    setOpened(true); setBurst(value => value + 1);
    timer.current = setTimeout(() => { letter.current?.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'start' }); letter.current?.focus({ preventScroll: true }); }, still ? 0 : 900);
  };
  return <main className={`birthday-page ${still ? 'bd-still' : ''}`}>
    <Confetti burst={burst} paused={still} />
    <header className="bd-top"><span className="bd-brand"><span aria-hidden="true">✳</span> a little pocket of happy</span><div className="bd-header-actions">
      <BirthdayMusic />
      {document.fullscreenEnabled && <button className="bd-motion" onClick={async () => { try { setScreenError(''); if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { setScreenError('Full screen is unavailable in this browser. The page still fills the window.'); } }} aria-label={fullScreen ? 'Exit full screen' : 'Enter full screen'}>{fullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span>{fullScreen ? 'Back to your window' : 'Just this little world'}</span></button>}
      <button className="bd-motion" onClick={() => setPaused(value => !value)} aria-pressed={still} disabled={reduce} aria-label={still ? 'Play animations' : 'Pause animations'}>{still ? <Play size={14} /> : <Pause size={14} />}<span>{reduce ? 'Reduced motion' : paused ? 'Play the little things' : 'Pause the little things'}</span></button>
    </div></header>
    {screenError && <p className="bd-screen-message" role="status">{screenError}</p>}

    <section className="bd-hero" aria-labelledby="bd-heading">
      <div className="bd-room-decor" aria-hidden="true"><Balloons /><svg className="bd-party-ribbon" viewBox="0 0 200 140" fill="none"><path d="M-10 15c60 60 130 45 220 0" stroke="#a8b29b" strokeWidth="1.5" />{[0,1,2,3,4].map(i => <path key={i} d={`m${i * 43} ${26 + Math.sin(i / 4 * Math.PI) * 27} 16 34 18-30z`} fill={['#e6b1a5','#ddc77f','#a5bacb','#b6bf9b','#c3afd0'][i]} />)}</svg><span className="bd-side-caption">a day as lovely<br />as you are.</span><div className="bd-sunshine-sticker">a little<br /><strong>sunshine</strong><span>in human form.</span><Flower color="#dfba54" /></div></div>
      <div className="bd-eyebrow"><span /> ONE VERY SPECIAL HUMAN. ONE VERY SPECIAL DAY. <span /></div>
      <h1 id="bd-heading">Today is a little<br /><em>brighter.</em> <span className="bd-title-star" aria-hidden="true">✺</span></h1>
      <p className="bd-intro">A small surprise. A whole lot of good wishes.<br />And a letter with your name on it.</p>
      <ComplimentStickers />
      <div className="bd-scene">
        <div className="bd-keepsake-ticket" aria-hidden="true"><span>THE ONE & ONLY</span><strong>{data.name}</strong><span>NO. 1 IN A BILLION <span>✷</span></span></div>
        <div className="bd-sticker bd-cake"><Cake blown={wish} /><span>more cake.<br />more happy.</span></div>
        <Flower className="bd-flower bd-flower-one" />
        <span className="bd-birthday-stamp">IT’S YOUR<br /><strong>DAY!</strong><span aria-hidden="true">✷</span></span>
        <div className={`bd-envelope-wrap ${opened ? 'bd-open' : ''}`}>
          <div className="bd-envelope-shadow" />
          <button className="bd-envelope" onClick={openLetter} aria-expanded={opened} aria-controls="birthday-letter" aria-label={opened ? 'Read your birthday letter' : 'Open your birthday letter'}>
            <span className="bd-envelope-back" />
            <span className="bd-letter-peek"><span>for you,</span><strong>{data.name}</strong><span>with all the good wishes ✷</span></span>
            <span className="bd-envelope-front" />
            <span className="bd-envelope-flap" />
            <span className="bd-envelope-label"><small>PERSONAL DELIVERY</small><strong>To {data.name},</strong><span>the birthday girl.</span></span>
            <span className="bd-seal" aria-hidden="true">✳</span>
            <span className="bd-postmark" aria-hidden="true">HAPPY MAIL<br />────────<br />JUST FOR YOU</span>
          </button>
        </div>
        <span className="bd-tiny-spark bd-spark-one" aria-hidden="true">✧</span><span className="bd-tiny-spark bd-spark-two" aria-hidden="true">✷</span>
        <div className="bd-note">a little something<br />worth opening <svg viewBox="0 0 100 60" fill="none" aria-hidden="true"><path d="M3 7c65-14 95 11 67 43m-1-14 1 16 15-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></div>
      </div>
      <button className="bd-pill bd-open-button" onClick={openLetter}>{opened ? 'Read your letter' : 'Go on, open it'} {opened ? <ArrowDown size={17} /> : <ArrowUpRight size={17} />}</button>
      <small className="bd-footnote">{opened ? 'The good wishes are officially out of the envelope.' : 'Psst… tap the envelope. There might be confetti.'}</small>
    </section>
    {opened && <article className="bd-letter" id="birthday-letter" ref={letter} tabIndex={-1} aria-labelledby="bd-letter-title">
      <span className="bd-tape" aria-hidden="true" />
      <div className="bd-letter-meta"><span>A NOTE TO KEEP</span><span aria-hidden="true">✷ ✷ ✷</span></div>
      <Flower className="bd-letter-flower" color="#7e9c78" />
      <span className="bd-script">Dear {data.name},</span>
      <h2 id="bd-letter-title">{data.title}</h2>
      <div className="bd-letter-body">{data.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
        <blockquote>{data.lines.map((text, i) => <p key={i}>{text}</p>)}</blockquote>
        <p>{data.closing}</p>
        <p className="bd-signoff">{data.signoff}<span aria-hidden="true">✷</span></p>
      </div>
      <BirthdayTreat />
      <div className="bd-letter-bottom"><span>ONE IN A BILLION.</span><span>Always worth celebrating.</span></div>
    </article>}
    {opened && data.surprises?.length > 0 && <LittleNotes notes={data.surprises} />}
    {opened && <section className="bd-wish" aria-labelledby="bd-wish-title"><Flower className="bd-wish-flower" color="#9b86ad" /><span className="bd-eyebrow">ONE LAST LITTLE THING</span><h2 id="bd-wish-title">{wish ? 'Here’s to your next chapter.' : 'Make a wish.'}</h2><p aria-live="polite">{wish ? 'More laughter. More little adventures. More reasons to smile.' : 'Take a second. Think of something wonderful. Keep it just for you.'}</p><div className="bd-wish-cake"><Cake blown={wish} /></div><button className="bd-pill" onClick={() => { setWish(true); setBurst(value => value + 1); }}>{wish ? <><Sparkles size={17} /> A little more confetti</> : <>Blow out the candles <Check size={17} /></>}</button><small>No wish is too big. No happy moment too small.</small></section>}
    <footer className="bd-footer"><span>Made of good wishes & a little confetti.</span><span>HAVE THE HAPPIEST BIRTHDAY <span aria-hidden="true">✳</span></span></footer>
  </main>;
}
