import { useState, useEffect, useRef, useCallback } from "react";

/* ============================================================
   UNO LIKHA — Online Multiplayer Card Game
   Custom Lebanese rules on UNO mechanics
   ============================================================ */

// ── CONSTANTS ──────────────────────────────────────────────
const COLORS = ["red", "blue", "green", "yellow"];
const NUMBERS = ["10", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const SPECIALS = ["King", "Queen", "Prince"];

const C_LABEL = { red: "Hearts", blue: "Blue", green: "Green", yellow: "Yellow" };
const C_SUIT  = { red: "♥", blue: "♦", green: "♣", yellow: "★" };
const C_GLOW  = { red: "#ef4444", blue: "#3b82f6", green: "#22c55e", yellow: "#eab308", wild: "#a855f7" };

const C_GRAD = {
  red:    "from-red-500 via-red-600 to-red-800",
  blue:   "from-blue-500 via-blue-600 to-blue-800",
  green:  "from-emerald-500 via-green-600 to-green-800",
  yellow: "from-yellow-400 via-yellow-500 to-yellow-700",
  wild:   "from-violet-600 via-purple-700 to-indigo-900",
};
const C_BORDER = {
  red:"border-red-400", blue:"border-blue-400",
  green:"border-emerald-400", yellow:"border-yellow-300",
  wild:"border-violet-400",
};
const C_TEXT = {
  red:"text-red-400", blue:"text-blue-400",
  green:"text-emerald-400", yellow:"text-yellow-400",
  wild:"text-violet-400",
};

const AVATARS = ["🦊","🐺","🦁","🐯","🦄","🐉","🦋","🎭","🐸","🦅","🦩","🐨"];

const genId   = () => Math.random().toString(36).slice(2, 11);
const genCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const shuffle = arr => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = ~~(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// ── DECK ───────────────────────────────────────────────────
function buildDeck() {
  const d = [];
  COLORS.forEach(c => {
    NUMBERS.forEach(n => {
      const likha = n === "10" && c === "yellow";
      const name  = likha ? "10 Likha" : n;
      d.push({ id: genId(), c, type: "num", v: n, name, likha });
      if (n !== "10") d.push({ id: genId(), c, type: "num", v: n, name, likha: false });
    });
    SPECIALS.forEach(s => {
      const likha = s === "Queen" && c === "blue";
      const name  = likha ? "Queen Likha" : s;
      d.push({ id: genId(), c, type: "sp", v: s, name, likha });
      d.push({ id: genId(), c, type: "sp", v: s, name, likha });
    });
  });
  for (let i = 0; i < 4; i++) {
    d.push({ id: genId(), c: "wild", type: "wild",  v: "Wild",   name: "Wild",   likha: false });
    d.push({ id: genId(), c: "wild", type: "wild4", v: "Wild+4", name: "Wild +4",likha: false });
  }
  return shuffle(d);
}

function canPlay(card, top, color, pd) {
  if (pd > 0) return card.type === "wild4" || (card.type === "sp" && card.v === "Queen");
  if (!top) return true;
  if (card.type === "wild" || card.type === "wild4") return true;
  if (card.c === color) return true;
  if (card.v === top.v) return true;
  return false;
}

function initGame(players) {
  let deck = buildDeck();
  const hands = {};
  players.forEach(p => { hands[p.id] = deck.splice(0, 7); });
  let si = deck.findIndex(c => c.type === "num");
  if (si < 0) si = 0;
  const start = deck.splice(si, 1)[0];
  return {
    deck, hands,
    pile: [start],
    cur: 0, dir: 1,
    status: "playing",
    color: start.c,
    pendingDraw: 0,
    winner: null,
    log: `🃏 Game on! ${players[0].name}'s turn`,
    turn: 0,
  };
}

// ── SOUND ENGINE ───────────────────────────────────────────
function useSound() {
  const ctx = useRef(null);
  const ac = () => {
    if (!ctx.current) {
      try { ctx.current = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
    }
    return ctx.current;
  };
  const tone = (freq, type = "sine", dur = 0.15, vol = 0.25, delay = 0) => {
    try {
      const a = ac(); if (!a) return;
      const o = a.createOscillator(), g = a.createGain();
      o.connect(g); g.connect(a.destination);
      o.type = type;
      const t = a.currentTime + delay;
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.start(t); o.stop(t + dur);
    } catch {}
  };
  return {
    card:  () => { tone(440,"square",0.1); tone(660,"square",0.08,0.2,0.05); },
    draw:  () => tone(200,"sawtooth",0.2,0.2),
    wild:  () => [440,550,660,880].forEach((f,i) => tone(f,"sine",0.1,0.3,i*0.06)),
    uno:   () => { tone(880,"square",0.12,0.4); tone(1100,"square",0.12,0.4,0.1); },
    win:   () => [440,550,660,880,1100,1320].forEach((f,i) => tone(f,"sine",0.25,0.3,i*0.09)),
    error: () => tone(150,"sawtooth",0.1,0.2),
    join:  () => { tone(550,"sine",0.1); tone(700,"sine",0.1,0.25,0.12); },
  };
}

// ── STORAGE HELPERS ────────────────────────────────────────
const SR = async (id, data) => {
  try { await window.storage.set(`room:${id}`, JSON.stringify(data), true); } catch {}
};
const LR = async id => {
  try { const r = await window.storage.get(`room:${id}`, true); return r ? JSON.parse(r.value) : null; }
  catch { return null; }
};
const SC = async (id, msgs) => {
  try { await window.storage.set(`chat:${id}`, JSON.stringify(msgs.slice(-80)), true); } catch {}
};
const LC = async id => {
  try { const r = await window.storage.get(`chat:${id}`, true); return r ? JSON.parse(r.value) : []; }
  catch { return []; }
};

// ══════════════════════════════════════════════════════════
// CARD COMPONENT
// ══════════════════════════════════════════════════════════
function Card({ card, playable, faceDown, mini, glow, onClick, className = "" }) {
  if (faceDown) {
    const s = mini ? "w-9 h-13" : "w-[70px] h-[98px]";
    return (
      <div onClick={onClick}
        className={`${s} rounded-xl border-2 border-gray-700 bg-gradient-to-br from-gray-800 to-gray-950 flex items-center justify-center flex-shrink-0 shadow-lg select-none ${className}`}>
        <div className="w-4/5 h-4/5 rounded-lg bg-gray-700/40 border border-gray-600/30 flex items-center justify-center">
          <span className="text-gray-600">🂠</span>
        </div>
      </div>
    );
  }

  const col  = card.c || "wild";
  const suit = C_SUIT[col] || "🌈";
  const isW  = card.type === "wild" || card.type === "wild4";
  const isSp = card.type === "sp";

  const mainVal = isW
    ? (card.type === "wild4" ? "+4" : "🌈")
    : isSp
    ? (card.v === "King" ? "KING" : card.v === "Queen" ? "QUEEN" : "PRINCE")
    : (card.name || card.v);

  const icon = isW ? "🌈"
    : isSp ? (card.v === "King" ? "🛑" : card.v === "Queen" ? "⬆️2" : "🔄")
    : "";

  const glowStyle = (playable || glow)
    ? { boxShadow: `0 0 20px ${C_GLOW[col]}55, 0 0 40px ${C_GLOW[col]}22, 0 6px 20px rgba(0,0,0,0.6)` }
    : { boxShadow: "0 4px 12px rgba(0,0,0,0.5)" };

  return (
    <div
      onClick={onClick}
      style={glowStyle}
      className={`
        ${mini ? "w-9 h-13 rounded-lg" : "w-[70px] h-[98px] rounded-xl"}
        bg-gradient-to-br ${C_GRAD[col]} ${C_BORDER[col]}
        border-2 flex-shrink-0 select-none relative overflow-hidden
        transition-all duration-200 ease-out
        ${playable ? "cursor-pointer hover:scale-110 hover:-translate-y-4 hover:z-20 active:scale-105" : "cursor-default"}
        ${card.likha && !mini ? "ring-2 ring-yellow-300/70 ring-offset-1 ring-offset-transparent" : ""}
        ${className}
      `}
    >
      {/* Shine overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-transparent rounded-xl pointer-events-none" />

      {/* Top corner */}
      <div className={`absolute top-1 left-1 ${mini ? "text-[7px]" : "text-[9px]"} font-black text-white/80 leading-none`}>
        {isW ? "★" : suit}
      </div>

      {/* Center */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
        {!mini && (
          <div className="w-11 h-14 rounded-lg bg-black/25 border border-white/10 flex flex-col items-center justify-center gap-0.5">
            {isSp ? (
              <>
                <div className="text-base leading-none">{icon}</div>
                <div className="text-[8px] font-black text-white/90 leading-none text-center px-0.5">{card.name}</div>
              </>
            ) : isW ? (
              <>
                <div className="text-xl leading-none">{icon}</div>
                <div className="text-[9px] font-black text-white/90">{card.type === "wild4" ? "WILD" : "WILD"}</div>
                {card.type === "wild4" && <div className="text-[9px] font-black text-white/90">+4</div>}
              </>
            ) : (
              <div className={`font-black text-white leading-none ${card.name?.length > 2 ? "text-[13px]" : "text-2xl"}`}>
                {card.name || card.v}
              </div>
            )}
          </div>
        )}
        {mini && (
          <div className="text-[10px] font-black text-white leading-none">
            {isSp ? card.v[0] : card.v}
          </div>
        )}
      </div>

      {/* Bottom corner */}
      {!mini && (
        <div className="absolute bottom-1 right-1 text-[9px] font-black text-white/80 leading-none rotate-180">
          {isW ? "★" : suit}
        </div>
      )}

      {/* Likha badge */}
      {card.likha && !mini && (
        <div className="absolute -top-0.5 -right-0.5 bg-yellow-400 text-black text-[7px] font-black px-1 py-0.5 rounded-bl-md rounded-tr-xl leading-none">
          ✨
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════
// TOAST
// ══════════════════════════════════════════════════════════
function Toast({ msg, type = "error" }) {
  if (!msg) return null;
  const styles = {
    error: "bg-red-950/95 border-red-500/40 text-red-300",
    info:  "bg-gray-900/95 border-gray-600/40 text-gray-200",
    win:   "bg-yellow-950/95 border-yellow-500/40 text-yellow-300",
  };
  return (
    <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[999] px-5 py-3 rounded-2xl border text-sm font-semibold backdrop-blur-md shadow-2xl animate-bounce ${styles[type] || styles.info}`}>
      {msg}
    </div>
  );
}

// ══════════════════════════════════════════════════════════
// MAIN APP
// ══════════════════════════════════════════════════════════
export default function App() {
  const [screen,    setScreen]    = useState("menu");
  const [playerId]                = useState(genId);
  const [avatar]                  = useState(() => AVATARS[~~(Math.random() * AVATARS.length)]);
  const [nameInput, setNameInput] = useState("");
  const [joinCode,  setJoinCode]  = useState("");
  const [playerName,setPlayerName]= useState("");
  const [roomId,    setRoomId]    = useState(null);
  const [roomData,  setRoomData]  = useState(null);
  const [gs,        setGs]        = useState(null);
  const [chat,      setChat]      = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [toast,     setToast]     = useState({ msg: "", type: "error" });
  const [showCP,    setShowCP]    = useState(false);
  const [pendingW,  setPendingW]  = useState(null);
  const [lastLog,   setLastLog]   = useState("");
  const pollRef = useRef(null);
  const sound   = useSound();

  const notify = (msg, type = "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: "", type: "error" }), 3000);
  };

  // ── Poll ──────────────────────────────────────────────────
  useEffect(() => {
    if (!roomId) return;
    const poll = async () => {
      const room = await LR(roomId);
      if (!room) return;
      setRoomData(room);
      if (room.gs) {
        setGs(prev => {
          if (prev && room.gs.log !== lastLog) setLastLog(room.gs.log);
          return room.gs;
        });
        if (room.gs.status === "playing" && screen !== "game") setScreen("game");
        if (room.gs.status === "finished" && screen === "game") {
          if (room.gs.winner === playerId) sound.win();
        }
      }
      const msgs = await LC(roomId);
      setChat(msgs);
    };
    poll();
    pollRef.current = setInterval(poll, 750);
    return () => clearInterval(pollRef.current);
  }, [roomId, screen, playerId]);

  // ── Room Actions ──────────────────────────────────────────
  const createRoom = async () => {
    if (!nameInput.trim()) { notify("Enter your name first!"); return; }
    const name = nameInput.trim();
    setPlayerName(name);
    const code = genCode();
    const room = { id: code, code, host: playerId, players: [{ id: playerId, name, avatar }], gs: null, created: Date.now() };
    await SR(code, room);
    setRoomId(code); setRoomData(room); setScreen("lobby");
    sound.join();
  };

  const joinRoom = async () => {
    if (!nameInput.trim()) { notify("Enter your name first!"); return; }
    if (!joinCode.trim())  { notify("Enter a room code!"); return; }
    const code = joinCode.trim().toUpperCase();
    const room = await LR(code);
    if (!room)                       { notify("Room not found!"); return; }
    if (room.players.length >= 4)    { notify("Room is full! (max 4)"); return; }
    if (room.gs?.status === "playing") { notify("Game already in progress!"); return; }
    const name = nameInput.trim();
    setPlayerName(name);
    if (!room.players.find(p => p.id === playerId)) {
      room.players.push({ id: playerId, name, avatar });
      await SR(code, room);
    }
    setRoomId(code); setRoomData(room); setScreen("lobby");
    sound.join();
  };

  const startGame = async () => {
    if (!roomData || roomData.players.length < 2) { notify("Need at least 2 players!"); return; }
    const gameState = initGame(roomData.players);
    const room = { ...roomData, gs: gameState };
    await SR(roomId, room);
    setRoomData(room); setGs(gameState); setScreen("game");
  };

  // ── Game Helpers ──────────────────────────────────────────
  const myIdx    = roomData?.players.findIndex(p => p.id === playerId) ?? -1;
  const isMyTurn = gs ? gs.cur === myIdx : false;
  const myHand   = gs?.hands?.[playerId] || [];
  const topCard  = gs?.pile?.[gs.pile.length - 1];

  // ── Play Card ─────────────────────────────────────────────
  const doPlay = async (card, color = null) => {
    if (!isMyTurn || !gs || !roomData) return;
    const g = JSON.parse(JSON.stringify(gs));
    const hand = g.hands[playerId];
    const ci   = hand.findIndex(c => c.id === card.id);
    if (ci < 0) return;
    hand.splice(ci, 1);
    g.pile.push(card);

    const N = roomData.players.length;
    let next = g.cur;
    let log  = `${playerName} played ${card.name || card.v}`;

    if (card.type === "wild" || card.type === "wild4") {
      g.color = color || "red";
      log += ` → ${C_LABEL[g.color]}`;
      sound.wild();
    } else {
      g.color = card.c;
      sound.card();
    }

    if (card.v === "King") {
      next = (g.cur + g.dir * 2 + N) % N;
      g.pendingDraw = 0;
      log += " 🛑 STOP!";
    } else if (card.v === "Prince") {
      g.dir *= -1;
      next = (g.cur + g.dir + N) % N;
      g.pendingDraw = 0;
      log += " 🔄 REVERSED!";
    } else if (card.v === "Queen" || card.type === "wild4") {
      const amt    = card.type === "wild4" ? 4 : 2;
      g.pendingDraw = (g.pendingDraw || 0) + amt;
      next = (g.cur + g.dir + N) % N;
      log += ` 💥 +${g.pendingDraw} stacked!`;
    } else {
      next = (g.cur + g.dir + N) % N;
      g.pendingDraw = 0;
    }

    g.cur = next;
    g.log = log;
    g.turn = (g.turn || 0) + 1;

    if (hand.length === 0) {
      g.status  = "finished";
      g.winner  = playerId;
      g.log     = `🏆 ${playerName} wins the game!`;
    } else if (hand.length === 1) {
      sound.uno();
    }

    const room = { ...roomData, gs: g };
    await SR(roomId, room);
    setGs(g); setRoomData(room);
  };

  // ── Draw Card ─────────────────────────────────────────────
  const doDraw = async () => {
    if (!isMyTurn || !gs || !roomData) return;
    const g = JSON.parse(JSON.stringify(gs));
    const N = roomData.players.length;
    const count = g.pendingDraw > 0 ? g.pendingDraw : 1;

    if (g.deck.length < count) {
      const top = g.pile[g.pile.length - 1];
      g.deck = shuffle(g.pile.slice(0, -1));
      g.pile = [top];
    }

    const drawn = g.deck.splice(0, count);
    g.hands[playerId] = [...(g.hands[playerId] || []), ...drawn];
    g.pendingDraw = 0;
    g.cur = (g.cur + g.dir + N) % N;
    g.log = `${playerName} drew ${count} card${count > 1 ? "s" : ""}`;
    g.turn = (g.turn || 0) + 1;
    sound.draw();

    const room = { ...roomData, gs: g };
    await SR(roomId, room);
    setGs(g); setRoomData(room);
  };

  // ── Card Click ────────────────────────────────────────────
  const handleCard = card => {
    if (!isMyTurn) { notify("It's not your turn! ⏳"); sound.error(); return; }
    if (!canPlay(card, topCard, gs.color, gs.pendingDraw)) {
      gs.pendingDraw > 0
        ? notify(`Must stack or draw +${gs.pendingDraw}!`)
        : notify("That card can't be played here!");
      sound.error(); return;
    }
    if (card.type === "wild" || card.type === "wild4") {
      setPendingW(card); setShowCP(true);
    } else {
      doPlay(card);
    }
  };

  const handleColor = color => {
    setShowCP(false);
    if (pendingW) { doPlay(pendingW, color); setPendingW(null); }
  };

  // ── Chat ──────────────────────────────────────────────────
  const sendChat = async () => {
    if (!chatInput.trim() || !roomId) return;
    const msgs = [...chat, {
      id: genId(), pid: playerId, name: playerName,
      avatar, text: chatInput.trim(), t: Date.now(),
    }];
    setChatInput("");
    await SC(roomId, msgs);
    setChat(msgs);
  };

  // ── RENDER ────────────────────────────────────────────────
  const sharedProps = { chat, chatInput, setChatInput, onSend: sendChat, toast, notify };

  if (screen === "menu") return (
    <MenuScreen
      nameInput={nameInput} setNameInput={setNameInput}
      joinCode={joinCode}   setJoinCode={setJoinCode}
      onCreate={createRoom} onJoin={joinRoom}
      toast={toast}
    />
  );

  if (screen === "lobby") return (
    <LobbyScreen
      roomData={roomData} playerId={playerId}
      onStart={startGame} {...sharedProps}
    />
  );

  if (screen === "game" && gs) return (
    <GameScreen
      gs={gs} roomData={roomData} playerId={playerId}
      myIdx={myIdx} isMyTurn={isMyTurn} myHand={myHand} topCard={topCard}
      onPlay={handleCard} onDraw={doDraw}
      showCP={showCP} onColorChoice={handleColor}
      {...sharedProps}
    />
  );

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <div className="text-white text-lg animate-pulse">Loading UNO Likha...</div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════
// MENU SCREEN
// ══════════════════════════════════════════════════════════
function MenuScreen({ nameInput, setNameInput, joinCode, setJoinCode, onCreate, onJoin, toast }) {
  const [tab, setTab] = useState("create");

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 relative overflow-hidden"
      style={{ background: "linear-gradient(160deg,#0d0118 0%,#06020e 50%,#000 100%)" }}>

      {/* Atmospheric orbs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-violet-600/8 rounded-full blur-3xl" style={{ animation: "pulse 4s ease-in-out infinite" }} />
        <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-blue-700/6 rounded-full blur-3xl" style={{ animation: "pulse 5s ease-in-out infinite 1.5s" }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-pink-700/4 rounded-full blur-3xl" style={{ animation: "pulse 6s ease-in-out infinite 3s" }} />
        {/* Grid */}
        <div className="absolute inset-0 opacity-[0.03]" style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,.1) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.1) 1px,transparent 1px)",
          backgroundSize: "40px 40px",
        }} />
      </div>

      <div className="relative z-10 w-full max-w-sm">
        {/* LOGO */}
        <div className="text-center mb-8">
          {/* Floating card spread */}
          <div className="flex justify-center items-end gap-0.5 mb-5" style={{ height: "72px" }}>
            {[
              { c:"red",    s:"♥", g:"from-red-500 to-red-800",    rot:"-15deg", ty:"0px" },
              { c:"blue",   s:"♦", g:"from-blue-500 to-blue-800",  rot:"-7deg",  ty:"-8px" },
              { c:"green",  s:"♣", g:"from-green-500 to-green-800",rot:"0deg",   ty:"-14px" },
              { c:"yellow", s:"★", g:"from-yellow-400 to-yellow-700",rot:"7deg", ty:"-8px" },
              { c:"wild",   s:"🌈",g:"from-violet-600 to-indigo-900",rot:"15deg",ty:"0px" },
            ].map(({ s, g, rot, ty }, i) => (
              <div key={i}
                className={`w-10 h-14 rounded-xl bg-gradient-to-br ${g} border border-white/20 flex items-center justify-center text-white text-xl font-black shadow-xl flex-shrink-0`}
                style={{ transform: `rotate(${rot}) translateY(${ty})`, zIndex: i === 2 ? 5 : 3 - Math.abs(i - 2) }}>
                {s}
              </div>
            ))}
          </div>

          <div className="font-black text-white tracking-tight"
            style={{ fontSize: "clamp(52px,13vw,80px)", lineHeight: 1, textShadow: "0 0 60px rgba(168,85,247,0.5),0 0 120px rgba(168,85,247,0.2)" }}>
            UNO
          </div>
          <div className="font-bold text-violet-300 tracking-[0.45em] text-xl mt-0.5"
            style={{ textShadow: "0 0 30px rgba(167,139,250,0.5)" }}>
            LIKHA
          </div>
          <div className="flex items-center justify-center gap-2 mt-2">
            <div className="w-8 h-px bg-violet-700/50" />
            <div className="text-gray-600 text-[10px] uppercase tracking-widest">Online Multiplayer</div>
            <div className="w-8 h-px bg-violet-700/50" />
          </div>
        </div>

        {/* FORM CARD */}
        <div className="bg-gray-900/60 backdrop-blur-2xl border border-white/8 rounded-3xl p-6 shadow-2xl"
          style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.7),inset 0 1px 0 rgba(255,255,255,0.05)" }}>

          {/* Name input */}
          <div className="mb-5">
            <div className="text-gray-500 text-[10px] font-semibold uppercase tracking-widest mb-2">Your Gamer Tag</div>
            <input
              value={nameInput} onChange={e => setNameInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && (tab === "create" ? onCreate() : onJoin())}
              placeholder="Enter your name..." maxLength={14}
              className="w-full bg-gray-800/70 border border-gray-700/60 rounded-2xl px-4 py-3.5 text-white placeholder-gray-600 focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all text-sm"
            />
          </div>

          {/* Tabs */}
          <div className="flex bg-gray-800/50 rounded-2xl p-1 mb-4 gap-1">
            {["create","join"].map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 ${tab === t ? "bg-violet-600 text-white shadow-lg shadow-violet-500/30" : "text-gray-500 hover:text-gray-300"}`}>
                {t === "create" ? "🎮 Create" : "🚪 Join"}
              </button>
            ))}
          </div>

          {tab === "create" ? (
            <button onClick={onCreate}
              className="w-full font-black py-4 rounded-2xl text-sm text-white transition-all duration-200 hover:scale-[1.02] active:scale-[0.97]"
              style={{ background: "linear-gradient(135deg,#7c3aed,#c026d3,#db2777)", boxShadow: "0 6px 24px rgba(124,58,237,0.4)" }}>
              🚀 Create New Room
            </button>
          ) : (
            <div className="space-y-3">
              <input
                value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === "Enter" && onJoin()}
                placeholder="ENTER CODE" maxLength={6}
                className="w-full bg-gray-800/70 border border-gray-700/60 rounded-2xl px-4 py-3.5 text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/30 transition-all text-center text-lg font-mono font-black tracking-[0.3em] uppercase"
              />
              <button onClick={onJoin}
                className="w-full font-black py-4 rounded-2xl text-sm text-white transition-all duration-200 hover:scale-[1.02] active:scale-[0.97]"
                style={{ background: "linear-gradient(135deg,#2563eb,#0891b2)", boxShadow: "0 6px 24px rgba(37,99,235,0.35)" }}>
                🎯 Join Room
              </button>
            </div>
          )}
        </div>

        {/* Rules */}
        <div className="mt-4 bg-gray-950/60 backdrop-blur border border-white/5 rounded-2xl p-4">
          <div className="text-gray-500 text-[9px] uppercase tracking-widest mb-2 font-semibold">Likha Rules</div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-gray-600">
            <div>♥ Red = <span className="text-red-400/80">Hearts</span></div>
            <div>🛑 King = <span className="text-gray-400">Stop</span></div>
            <div>+2 = <span className="text-gray-400">Queen</span></div>
            <div>🔄 Prince = <span className="text-gray-400">Reverse</span></div>
            <div>💙 <span className="text-blue-400/80">Queen Likha</span></div>
            <div>💛 <span className="text-yellow-400/80">10 Likha</span></div>
          </div>
        </div>

        <Toast msg={toast.msg} type={toast.type} />
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════
// LOBBY SCREEN
// ══════════════════════════════════════════════════════════
function LobbyScreen({ roomData, playerId, onStart, chat, chatInput, setChatInput, onSend, toast }) {
  const chatEnd = useRef(null);
  const isHost  = roomData?.host === playerId;
  const players = roomData?.players || [];
  const count   = players.length;

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);

  const copy = () => navigator.clipboard?.writeText(roomData?.code || "").catch(() => {});

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4"
      style={{ background: "linear-gradient(160deg,#0d0118 0%,#06020e 50%,#000 100%)" }}>

      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-violet-600/6 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-blue-600/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-5">
          <div className="text-3xl font-black text-white" style={{ textShadow: "0 0 40px rgba(168,85,247,0.4)" }}>
            🎮 Game Lobby
          </div>
          <div className="text-gray-600 text-xs mt-1">Invite friends and start when ready</div>
        </div>

        {/* Room code */}
        <div className="bg-gray-900/60 backdrop-blur-2xl border border-violet-500/15 rounded-3xl p-5 mb-4 text-center"
          style={{ boxShadow: "0 0 40px rgba(139,92,246,0.08)" }}>
          <div className="text-gray-600 text-[9px] uppercase tracking-widest mb-2">Room Code</div>
          <div className="flex items-center justify-center gap-3 mb-1">
            <div className="font-black text-5xl tracking-[0.2em]"
              style={{ background: "linear-gradient(135deg,#a855f7,#ec4899)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", textShadow:"none", filter:"drop-shadow(0 0 20px rgba(168,85,247,0.4))" }}>
              {roomData?.code}
            </div>
            <button onClick={copy}
              className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-400 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all hover:text-white">
              Copy
            </button>
          </div>
          <div className="text-gray-700 text-[10px]">Share code with friends to join</div>
        </div>

        {/* Players */}
        <div className="bg-gray-900/60 backdrop-blur-xl border border-white/6 rounded-3xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="text-gray-500 text-[9px] uppercase tracking-widest font-semibold">Players</div>
            <div className="flex gap-1">
              {[1,2,3,4].map(i => (
                <div key={i} className={`w-2 h-2 rounded-full ${i <= count ? "bg-green-400" : "bg-gray-700"}`} />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {players.map(p => (
              <div key={p.id}
                className="flex items-center gap-2.5 bg-gray-800/50 border border-white/4 rounded-2xl p-3 relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-violet-500/3 to-transparent" />
                <div className="text-2xl flex-shrink-0 relative z-10">{p.avatar}</div>
                <div className="min-w-0 relative z-10">
                  <div className="text-white font-bold text-sm leading-tight truncate">{p.name}</div>
                  <div className="text-[10px] text-gray-600">{p.id === roomData?.host ? "👑 Host" : "🎮 Player"}</div>
                </div>
                <div className="ml-auto w-1.5 h-1.5 bg-green-400 rounded-full flex-shrink-0 relative z-10" style={{ boxShadow: "0 0 6px rgba(74,222,128,0.6)" }} />
              </div>
            ))}
            {Array.from({ length: Math.max(0, 4 - count) }).map((_, i) => (
              <div key={`e${i}`} className="flex items-center justify-center border border-dashed border-gray-800 rounded-2xl p-3 h-[60px]">
                <span className="text-gray-800 text-xs">Empty</span>
              </div>
            ))}
          </div>
        </div>

        {/* Chat */}
        <div className="bg-gray-900/60 backdrop-blur-xl border border-white/6 rounded-3xl p-4 mb-4">
          <div className="text-gray-500 text-[9px] uppercase tracking-widest font-semibold mb-2">Lobby Chat</div>
          <div className="h-28 overflow-y-auto mb-3 space-y-1.5">
            {chat.map(m => (
              <div key={m.id} className="text-xs leading-relaxed">
                <span className="text-violet-400 font-semibold">{m.avatar} {m.name}: </span>
                <span className="text-gray-400">{m.text}</span>
              </div>
            ))}
            {!chat.length && <div className="text-gray-800 text-xs text-center pt-4">Quiet in here...</div>}
            <div ref={chatEnd} />
          </div>
          <div className="flex gap-2">
            <input value={chatInput} onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && onSend()}
              placeholder="Say something..."
              className="flex-1 bg-gray-800/70 border border-gray-700/50 rounded-xl px-3 py-2 text-white text-xs placeholder-gray-700 focus:outline-none focus:border-violet-500/50" />
            <button onClick={onSend} className="bg-violet-700 hover:bg-violet-600 text-white px-4 rounded-xl text-xs font-bold transition-all">→</button>
          </div>
        </div>

        {/* Start */}
        {isHost ? (
          <button onClick={onStart} disabled={count < 2}
            className="w-full font-black py-4 rounded-2xl text-base text-white transition-all duration-200 hover:scale-[1.02] active:scale-[0.97] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100"
            style={{ background: count >= 2 ? "linear-gradient(135deg,#16a34a,#15803d)" : undefined, boxShadow: count >= 2 ? "0 6px 24px rgba(22,163,74,0.35)" : undefined }}>
            {count < 2 ? `⏳ Need ${2 - count} more player${2 - count > 1 ? "s" : ""}` : "🚀 Launch Game!"}
          </button>
        ) : (
          <div className="text-center py-4 text-gray-600 text-sm">⏳ Waiting for host to start...</div>
        )}
      </div>

      <Toast msg={toast.msg} type={toast.type} />
    </div>
  );
}

// ══════════════════════════════════════════════════════════
// GAME SCREEN
// ══════════════════════════════════════════════════════════
function GameScreen({
  gs, roomData, playerId, myIdx, isMyTurn, myHand, topCard,
  onPlay, onDraw, chat, chatInput, setChatInput, onSend,
  showCP, onColorChoice, toast,
}) {
  const chatEnd   = useRef(null);
  const [showChat, setShowChat] = useState(false);
  const [animKey,  setAnimKey]  = useState(0);
  const players    = roomData.players;
  const curName    = players[gs.cur]?.name || "?";
  const others     = players.filter(p => p.id !== playerId);

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);
  useEffect(() => { setAnimKey(k => k + 1); }, [gs.turn]);

  // Finished screen
  if (gs.status === "finished") {
    const winner = players.find(p => p.id === gs.winner);
    const iWin   = gs.winner === playerId;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center p-6 relative overflow-hidden"
        style={{ background: "linear-gradient(160deg,#0d0118 0%,#000 100%)" }}>
        <div className="fixed inset-0 pointer-events-none">
          {iWin && Array.from({ length: 12 }).map((_, i) => (
            <div key={i}
              className="absolute w-3 h-3 rounded-full"
              style={{
                background: ["#ef4444","#3b82f6","#22c55e","#eab308","#a855f7"][i % 5],
                left: `${Math.random() * 100}%`,
                top: "-20px",
                animation: `fall ${2 + Math.random() * 2}s linear ${Math.random() * 2}s infinite`,
              }} />
          ))}
        </div>

        <div className="relative z-10">
          <div className="text-8xl mb-4" style={{ animation: "bounce 1s infinite" }}>
            {iWin ? "🏆" : "💔"}
          </div>
          <div className="font-black text-5xl mb-2" style={{
            background: iWin ? "linear-gradient(135deg,#fbbf24,#f59e0b,#fbbf24)" : "linear-gradient(135deg,#6b7280,#9ca3af)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
          }}>
            {iWin ? "YOU WIN!" : `${winner?.name || "?"} Wins!`}
          </div>
          <p className="text-gray-500 mb-8 text-sm">{gs.log}</p>

          {/* Final scores */}
          <div className="bg-gray-900/60 border border-white/6 rounded-2xl p-4 mb-8 text-left min-w-[260px]">
            <div className="text-gray-500 text-[9px] uppercase tracking-widest mb-3">Final Standings</div>
            {[...players].sort((a, b) => (gs.hands[a.id]?.length || 0) - (gs.hands[b.id]?.length || 0)).map((p, i) => (
              <div key={p.id} className="flex items-center gap-3 py-2 border-b border-white/4 last:border-0">
                <div className="text-gray-500 text-xs w-4">{i + 1}</div>
                <div className="text-lg">{p.avatar}</div>
                <div className="text-white text-sm font-semibold flex-1">{p.name}</div>
                <div className={`text-xs font-mono ${p.id === gs.winner ? "text-yellow-400" : "text-gray-600"}`}>
                  {p.id === gs.winner ? "🏆 WINNER" : `${gs.hands[p.id]?.length || 0} cards`}
                </div>
              </div>
            ))}
          </div>

          <button onClick={() => window.location.reload()}
            className="font-black px-10 py-4 rounded-2xl text-lg text-white transition-all hover:scale-105"
            style={{ background: "linear-gradient(135deg,#7c3aed,#db2777)", boxShadow: "0 6px 30px rgba(124,58,237,0.45)" }}>
            🔄 Play Again
          </button>
        </div>

        <style>{`
          @keyframes fall { to { transform: translateY(110vh) rotate(720deg); } }
        `}</style>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col select-none"
      style={{ background: "linear-gradient(180deg,#080c14 0%,#020408 100%)" }}>

      {/* TOP BAR */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/4 backdrop-blur-md bg-gray-950/70 flex-shrink-0">
        <div className="font-black text-white text-sm tracking-tight">🃏 UNO Likha</div>

        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-bold transition-all duration-500
          ${isMyTurn ? "bg-green-500/15 text-green-400 border-green-500/30" : "bg-gray-800/50 text-gray-500 border-gray-700/20"}`}
          style={isMyTurn ? { boxShadow: "0 0 20px rgba(74,222,128,0.15)" } : {}}>
          {isMyTurn ? (
            <><span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />YOUR TURN ⚡</>
          ) : (
            <><span className="w-1.5 h-1.5 bg-gray-600 rounded-full" />{curName}'s turn</>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="text-gray-700 text-[10px] font-mono hidden sm:block">{roomData.code}</div>
          <button onClick={() => setShowChat(s => !s)}
            className="md:hidden bg-gray-800/70 border border-gray-700/40 text-gray-400 px-2.5 py-1.5 rounded-lg text-xs font-semibold">
            💬
          </button>
        </div>
      </div>

      {/* MAIN */}
      <div className="flex flex-1 overflow-hidden">
        {/* GAME AREA */}
        <div className="flex-1 flex flex-col p-3 md:p-4 overflow-hidden min-w-0">

          {/* OPPONENTS */}
          <div className="flex justify-around items-start gap-2 mb-2 flex-wrap">
            {others.map(p => {
              const pIdx  = players.findIndex(pl => pl.id === p.id);
              const hand  = gs.hands[p.id] || [];
              const isCur = gs.cur === pIdx;
              return (
                <div key={p.id}
                  className={`flex flex-col items-center gap-1.5 transition-all duration-500 ${isCur ? "opacity-100 scale-100" : "opacity-50 scale-95"}`}>
                  <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all
                    ${isCur ? "bg-yellow-500/15 text-yellow-300 border-yellow-500/25" : "bg-gray-900/50 text-gray-600 border-gray-800/50"}`}
                    style={isCur ? { boxShadow: "0 0 16px rgba(234,179,8,0.1)" } : {}}>
                    <span className="text-base">{p.avatar}</span>
                    <span className="max-w-[80px] truncate">{p.name}</span>
                    <span className="font-mono opacity-70 text-[10px]">[{hand.length}]</span>
                    {isCur && <span className="animate-ping w-1 h-1 bg-yellow-400 rounded-full" />}
                  </div>
                  {/* Card fan */}
                  <div className="flex items-end" style={{ height: "48px", paddingBottom: "2px" }}>
                    {Array.from({ length: Math.min(hand.length, 7) }).map((_, j, arr) => (
                      <div key={j} style={{
                        marginLeft: j > 0 ? "-18px" : "0", zIndex: j,
                        transform: `rotate(${(j - arr.length / 2) * 5}deg)`,
                      }}>
                        <Card faceDown mini />
                      </div>
                    ))}
                    {hand.length > 7 && (
                      <div className="text-gray-600 text-[9px] ml-1 self-center">+{hand.length - 7}</div>
                    )}
                    {hand.length === 0 && (
                      <div className="text-gray-700 text-[9px]">No cards</div>
                    )}
                  </div>
                  {hand.length === 1 && (
                    <div className="bg-red-900/50 border border-red-500/30 text-red-400 text-[9px] font-black px-2 py-0.5 rounded-full animate-pulse">UNO!</div>
                  )}
                </div>
              );
            })}
            {others.length === 0 && (
              <div className="text-gray-700 text-xs py-2">Waiting for opponents to join...</div>
            )}
          </div>

          {/* CENTER — TABLE */}
          <div className="flex-1 flex items-center justify-center relative">
            {/* Table felt */}
            <div className="absolute inset-4 rounded-3xl opacity-20"
              style={{ background: "radial-gradient(ellipse at center,#166534 0%,#14532d 100%)", border: "1px solid rgba(34,197,94,0.1)" }} />

            <div className="flex items-center gap-8 md:gap-16 relative z-10">
              {/* DRAW PILE */}
              <div className="flex flex-col items-center gap-2">
                <div
                  onClick={isMyTurn ? onDraw : undefined}
                  className={`relative transition-all duration-200 ${isMyTurn ? "cursor-pointer hover:scale-105 hover:-translate-y-2" : "cursor-default"}`}
                  style={isMyTurn ? { filter: "drop-shadow(0 0 20px rgba(168,85,247,0.3))" } : {}}>

                  {/* Stack effect */}
                  <div className="absolute -bottom-1 -right-1 w-[70px] h-[98px] rounded-xl bg-gray-800 border border-gray-700" />
                  <div className="absolute -bottom-0.5 -right-0.5 w-[70px] h-[98px] rounded-xl bg-gray-750 border border-gray-700" />

                  <div className="w-[70px] h-[98px] rounded-xl bg-gradient-to-br from-gray-700 to-gray-900 border-2 border-gray-600 flex flex-col items-center justify-center relative shadow-xl">
                    <div className="w-11 h-15 rounded-lg bg-gray-800/60 border border-gray-600/40 flex items-center justify-center">
                      <div className="text-3xl">🂠</div>
                    </div>
                  </div>

                  {isMyTurn && (
                    <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-violet-600 text-white text-[8px] font-black px-2 py-0.5 rounded-full whitespace-nowrap"
                      style={{ boxShadow: "0 0 10px rgba(124,58,237,0.5)" }}>
                      TAP TO DRAW
                    </div>
                  )}
                </div>

                <div className="text-gray-700 text-[9px] mt-3">{gs.deck.length} cards</div>
                {gs.pendingDraw > 0 && (
                  <div className="bg-red-950/80 border border-red-500/30 text-red-400 text-[10px] font-black px-2 py-1 rounded-lg animate-pulse text-center">
                    +{gs.pendingDraw}<br/><span className="font-normal text-[8px]">pending</span>
                  </div>
                )}
              </div>

              {/* DISCARD PILE */}
              <div className="flex flex-col items-center gap-2">
                <div key={animKey} style={{ animation: "cardDrop 0.35s cubic-bezier(0.34,1.56,0.64,1)" }}>
                  {topCard ? (
                    <Card card={topCard} glow />
                  ) : (
                    <div className="w-[70px] h-[98px] rounded-xl border-2 border-dashed border-gray-700 flex items-center justify-center">
                      <span className="text-gray-700 text-xs">Empty</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span className="text-gray-600">Active:</span>
                  <span className={`font-bold ${C_TEXT[gs.color]}`}>{C_SUIT[gs.color]} {C_LABEL[gs.color]}</span>
                </div>
              </div>
            </div>
          </div>

          {/* LOG */}
          <div className="text-center min-h-5 mb-1">
            <span className="text-gray-600 text-[10px] px-3 py-1 bg-gray-900/40 rounded-full">{gs.log}</span>
          </div>

          {/* MY HAND */}
          <div className="flex flex-col items-center mt-1">
            <div className="flex items-center gap-2 mb-2">
              <div className="text-gray-600 text-[10px] uppercase tracking-widest font-semibold">Your Hand</div>
              <div className="bg-gray-800 text-gray-500 text-[9px] px-1.5 py-0.5 rounded-md font-mono">{myHand.length}</div>
              {myHand.length === 1 && (
                <div className="bg-yellow-500/20 border border-yellow-500/30 text-yellow-400 text-[10px] font-black px-2 py-0.5 rounded-full"
                  style={{ animation: "pulse 0.8s ease-in-out infinite", boxShadow: "0 0 15px rgba(234,179,8,0.3)" }}>
                  UNO! 🃏
                </div>
              )}
              {!isMyTurn && (
                <div className="text-gray-700 text-[9px]">wait for your turn</div>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-1 max-w-full px-2 overflow-y-auto"
              style={{ maxHeight: "120px" }}>
              {myHand.map(card => {
                const playable = isMyTurn && canPlay(card, topCard, gs.color, gs.pendingDraw);
                return (
                  <Card key={card.id} card={card} playable={playable} onClick={() => onPlay(card)} />
                );
              })}
              {myHand.length === 0 && gs.status === "playing" && (
                <div className="text-gray-700 text-xs py-4">No cards in hand</div>
              )}
            </div>
          </div>
        </div>

        {/* CHAT SIDEBAR */}
        <div className={`
          flex-col border-l border-white/4 bg-gray-950/80 backdrop-blur-md
          ${showChat ? "flex" : "hidden md:flex"} 
          w-full absolute inset-0 z-40 md:relative md:inset-auto md:w-56 md:z-auto
          transition-all duration-300
        `}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/4">
            <div className="text-gray-500 text-[9px] uppercase tracking-widest font-semibold">Live Chat</div>
            <button onClick={() => setShowChat(false)} className="md:hidden text-gray-600 hover:text-gray-400 text-xl leading-none">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
            {chat.map(m => (
              <div key={m.id} className="text-xs">
                <span className="text-violet-400 font-semibold">{m.avatar} {m.name}: </span>
                <span className="text-gray-400 break-words">{m.text}</span>
              </div>
            ))}
            {!chat.length && <div className="text-gray-800 text-xs text-center pt-8">No messages yet...</div>}
            <div ref={chatEnd} />
          </div>
          <div className="p-3 border-t border-white/4 flex gap-2">
            <input value={chatInput} onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && onSend()}
              placeholder="Chat..."
              className="flex-1 bg-gray-800/70 border border-gray-700/40 rounded-xl px-2.5 py-2 text-white text-xs placeholder-gray-700 focus:outline-none focus:border-violet-500/50 min-w-0" />
            <button onClick={onSend} className="bg-violet-700 hover:bg-violet-600 text-white px-3 rounded-xl text-xs font-bold transition-all flex-shrink-0">→</button>
          </div>
        </div>
      </div>

      {/* COLOR PICKER */}
      {showCP && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-white/8 rounded-3xl p-6 w-72 shadow-2xl"
            style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.8),0 0 60px rgba(168,85,247,0.1)" }}>
            <div className="text-white font-black text-center text-lg mb-0.5">Choose Color</div>
            <div className="text-gray-500 text-xs text-center mb-5">Pick the new active color</div>
            <div className="grid grid-cols-2 gap-3">
              {COLORS.map(col => (
                <button key={col} onClick={() => onColorChoice(col)}
                  className={`rounded-2xl h-20 flex flex-col items-center justify-center gap-1.5 font-bold text-white transition-all hover:scale-105 active:scale-95 bg-gradient-to-br ${C_GRAD[col]} ${C_BORDER[col]} border-2`}
                  style={{ boxShadow: `0 4px 20px ${C_GLOW[col]}33` }}>
                  <span className="text-3xl">{C_SUIT[col]}</span>
                  <span className="text-xs tracking-wide">{C_LABEL[col]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <Toast msg={toast.msg} type={toast.type} />

      <style>{`
        @keyframes cardDrop {
          0%   { transform: translateY(-30px) scale(0.85) rotate(-8deg); opacity: 0; }
          100% { transform: translateY(0) scale(1) rotate(0deg); opacity: 1; }
        }
      `}</style>
    </div>
  );
}