import React, { useEffect, useMemo, useState} from "react";
import { createClient } from "@supabase/supabase-js";
import { ArrowLeft, Copy, DoorOpen, Eye, EyeOff, KeyRound, Moon, Play, ScrollText, Users, Volume2, VolumeX } from "lucide-react";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const roleDetails = {
  "John — The Beloved": "Your vote counts twice during elimination votes.",
  "Thomas — The Seer": "Every night, you can secretly discover another player's role.",
  "Peter — The Hunter": "When you are eliminated, you can immediately eliminate a player of your choice.",
  "Matthew — The Collector": "Starting from the third voting round, you may use your gold coin once to secretly ask the Game Master who Judas is without telling the other players.",
  "James — The Watchman": "Every night, watch over a different player. If they are attacked, you discover the identity of their attacker.",
  "Judas": "Each night, you and the other Judases secretly agree on one player to eliminate.",
  "Loyal disciple": "You have no special abilities. Observe carefully, take part in the discussions, and help your fellow disciples uncover Judas."
};

function App() {
  const [screen, setScreen] = useState("home");
  const [nickname, setNickname] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [version, setVersion] = useState("small");
  const [director, setDirector] = useState("automatic");
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [myRole, setMyRole] = useState(null);
  const [myPlayerId, setMyPlayerId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [introSkipped, setIntroSkipped] = useState(false);
  const [showRole, setShowRole] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);


const roleDetails = {
  "John — The Beloved":
    "Your vote counts twice during elimination votes.",

  "Thomas — The Seer":
    "Each night, you can discover the role of one player.",

  "Peter — The Hunter":
    "If you are eliminated, you can take out another player with you.",

  "Matthew — The Collector":
    "Once per game, you can secretly ask The Game Master who Judas is but cannot tell the other players.",

  "James — The Watchman":
    "If Judas eliminates you, you have one more chance to stay in the game.",

  "Judas":
    "Your mission is to secretly eliminate the disciples.",

  "Faithful Disciple":
    "You have no special power. Your mission is to identify Judas."
};


  const isConfigured = Boolean(supabase);
  const isHost = room && myPlayerId && room.host_player_id === myPlayerId;
  const maxPlayers = 12;
  const minPlayers = 4;
  const roomLink = roomCode ? `${window.location.origin}/?room=${roomCode}` : "";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invite = params.get("room");
    if (invite) setRoomCode(invite.toUpperCase());
    if (!supabase) return;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) await supabase.auth.signInAnonymously();
      setSessionReady(true);
    }).catch(() => setSessionReady(true));
  }, []);

  useEffect(() => {
    if (!room?.id || !supabase) return;
    const channel = supabase.channel(`room-${room.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_players", filter: `room_id=eq.${room.id}` }, refreshRoom)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${room.id}` }, refreshRoom)
      .subscribe();
    refreshRoom();
    return () => { supabase.removeChannel(channel); };
  }, [room?.id]);


useEffect(() => {
  if (!room) return;

  if (room.phase === "lobby") {
    setScreen("lobby");
  } else if (room.phase === "intro" && !introSkipped) {
    setScreen("intro");
  } else if (room.phase === "intro" && introSkipped) {
    setScreen("role");
  } else if (
    ["night", "day", "finished"].includes(room.phase)
  ) {
    if (screen !== "role") {
      setScreen("game");
    }
  }
}, [room?.phase, introSkipped]);

async function refreshRoom() {
  if (!room?.id || !supabase) return;

  try {
    const [{ data: r, error: roomError }, { data: p, error: playersError }] =
      await Promise.all([
        supabase.from("rooms").select("*").eq("id", room.id).single(),
        supabase
          .from("room_players")
          .select("id,nickname,is_host,is_alive,intro_skipped,joined_at")
          .eq("room_id", room.id)
          .order("joined_at")
      ]);

    if (roomError) throw roomError;
    if (playersError) throw playersError;

    if (r) setRoom(r);
    if (p) setPlayers(p);

    if (r?.phase && r.phase !== "lobby") {
      const { data: role, error: roleError } = await supabase.rpc(
        "get_my_role",
        { p_room_code: r.code }
      );

      if (roleError) throw roleError;
      if (role) setMyRole(role);
    }
  } catch (e) {
    setMessage(e.message);
  }
}


  async function createRoom() {
    if (!supabase) return setMessage("Le site n'est pas encore connecté à Supabase. Suis le guide INSTALLATION.md.");
    if (!nickname.trim()) return setMessage("Enter a pseudonym before creating a room.");
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.rpc("create_room", {
        p_nickname: nickname.trim(),
        p_version: version,
        p_director: director
      });
      if (error) throw error;
      await enterRoom(data);
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function joinRoom() {
    if (!supabase) return setMessage("Le site n'est pas encore connecté à Supabase. Suis le guide INSTALLATION.md.");
    if (!nickname.trim() || !roomCode.trim()) return setMessage("Enter a pseudonym and the code of the room.");
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.rpc("join_room", {
        p_room_code: roomCode.trim().toUpperCase(),
        p_nickname: nickname.trim()
      });
      if (error) throw error;
      await enterRoom(data);
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function enterRoom(data) {
    const roomId = data.room_id;
    setMyPlayerId(data.player_id);
    const { data: r, error } = await supabase.from("rooms").select("*").eq("id", roomId).single();
    if (error) throw error;
    setRoom(r);
    setRoomCode(r.code);
    const { data: p } = await supabase.from("room_players").select("id,nickname,is_host,is_alive,intro_skipped,joined_at").eq("room_id", roomId).order("joined_at");
    setPlayers(p || []);
    setScreen(r.phase === "lobby" ? "lobby" : r.phase === "intro" ? "intro" : "game");
  }

  async function startGame() {
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.rpc("start_room", { p_room_code: room.code });
      if (error) throw error;
      const { data: role, error: roleError } = await supabase.rpc("get_my_role", { p_room_code: room.code });
      if (roleError) throw roleError;
      setMyRole(role);
      setScreen("intro");
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
 

async function skipIntro() {
  if (busy) return;

  setBusy(true);
  setMessage("");

  try {
    const { error } = await supabase.rpc("skip_intro", {
      p_room_code: room.code
    });

    if (error) throw error;

    setIntroSkipped(true);

    const { data: role, error: roleError } = await supabase.rpc(
      "get_my_role",
      { p_room_code: room.code }
    );

    if (roleError) throw roleError;

    setMyRole(role);
    setScreen("role");

    await refreshRoom();

  } catch (e) {
    setMessage(e.message);
  } finally {
    setBusy(false);
  }
}


  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(roomLink);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { setMessage("Unable to copy: please select the link manually."); }
  }

  
async function leaveRoom() {
  setBusy(true);
  setMessage("");

  try {
    if (!supabase) {
      throw new Error("Supabase n'est pas connecté.");
    }

    if (!room?.code) {
      throw new Error("Aucune salle active.");
    }

    const { error } = await supabase.rpc("leave_room", {
      p_room_code: room.code
    });

    if (error) throw error;

    setRoom(null);
    setPlayers([]);
    setMyRole(null);
    setMyPlayerId(null);
    setScreen("home");
    setRoomCode("");
    window.history.replaceState({}, "", "/");

  } catch (error) {
    console.error("Error leave_room :", error);
    setMessage("Impossible to leave room : " + error.message);
  } finally {
    setBusy(false);
  }
}


  const playerCount = players.length;
  const versionLabel = room?.version === "small" ? "4–7 players · 1 Judas" : "8–12 players · 2 Judas";

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={() => screen === "home" ? null : setScreen("home")}>
          <span className="mark">✦</span><span>THE LAST SUPPER</span>
        </button>
        <div className="top-actions">
          <span className="top-caption">THE LAST SUPPER</span>
        </div>
      </header>

{screen === "home" && (
  <section className="hero">
    <div className="hero-image"/>
    <div className="hero-shade"/>
    <div className="hero-content">
    <p className="eyebrow">JERUSALEM · YEAR 33</p>
    <h1>THE LAST<br/><em>SUPPER</em></h1>
    <div className="gold-rule"/>
    <p className="tagline">One meal. Twelve disciples. One betrayal.</p>
    <button className="primary-button" onClick={() => setScreen("setup")}>
      <Play size={16} fill="currentColor"/> PLAY
    </button>
    <p className="small-note">AN EXPERIENCE OF BLUFF AND DEDUCTION</p>
    </div>
    <div className="hero-bottom">
      <span>JERUSALEM</span>
      <span>MMXXXIII</span>
    </div>
  </section>
)}


      {screen === "setup" && (
        <section className="panel-page">
          <button className="back-button" onClick={() => setScreen("home")}><ArrowLeft size={16}/> Return to Jerusalem</button>
          <div className="panel narrow">
            <p className="eyebrow">BEFORE SUPPER</p>
            <h2>Prepare the game</h2>
            <label className="field-label">Your pseudonym</label>
            <input value={nickname} onChange={e => setNickname(e.target.value)} maxLength={18} placeholder="Ex. Marie" />
            <label className="field-label">Choose your version</label>
            <div className="choice-grid">
              <button className={`choice-card ${version === "small" ? "selected" : ""}`} onClick={() => setVersion("small")}>
                <span className="choice-number">01</span><strong>4–7 PLAYERS</strong><small>3 disciples with special powers · 1 Judas</small>
              </button>
              <button className={`choice-card ${version === "large" ? "selected" : ""}`} onClick={() => setVersion("large")}>
                <span className="choice-number">02</span><strong>8–12 PLAYERS</strong><small>5 disciples with special powers · 2 Judas</small>
              </button>
            </div>
            <label className="field-label">Who is in charge of the game?</label>
            <div className="segmented">
              <button className={director === "automatic" ? "active" : ""} onClick={() => setDirector("automatic")}>Automatic</button>
              <button className={director === "host" ? "active" : ""} onClick={() => setDirector("host")}>Game Master</button>
            </div>
            <button className="primary-button full" disabled={busy} onClick={createRoom}><Users size={16}/> {busy ? "Creating..." : "CREATE A ROOM"}</button>
            <div className="or-divider"><span>OR JOIN</span></div>
            <label className="field-label">Code of the room</label>
            <div className="join-row">
              <input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="EX. SUPPER42"/>
              <button className="secondary-button" disabled={busy} onClick={joinRoom}><DoorOpen size={16}/> JOIN</button>
            </div>
            {!isConfigured && <div className="notice">Mode aperçu : connecte Supabase pour activer les rooms en ligne. Voir <strong>INSTALLATION.md</strong>.</div>}
            {message && <div className="error">{message}</div>}
          </div>
        </section>
      )}

      {screen === "lobby" && room && (
        <section className="panel-page">
          <div className="panel lobby-panel">
            <p className="eyebrow">WAITING ROOM · JÉRUSALEM</p>
            <h2>The gathering</h2>
            <div className="room-code-box"><span>CODE OF THE ROOM</span><strong>{room.code}</strong><button className="icon-button" onClick={copyRoomLink}><Copy size={16}/></button></div>
            <p className="copy-feedback">{copied ? "Lien copié !" : "Share this code or this lien with the other disciples."}</p>
            <div className="share-link">{roomLink}</div>
            <div className="lobby-meta"><span>{versionLabel}</span><span>{directorLabel(room.director)}</span></div>
            <div className="players-heading"><span>CONNECTED PLAYERS</span><strong>{playerCount}/{room.version === "small" ? 7 : 12}</strong></div>
            <div className="player-list">
              {players.map((p, i) => <div className="player-row" key={p.id}><span className="player-index">{String(i+1).padStart(2,"0")}</span><span>{p.nickname}</span>{p.id === myPlayerId && <small>YOU</small>}{p.is_host && <small>HOST</small>}</div>)}
            </div>
            {isHost ? (
              <button className="primary-button full" disabled={busy || playerCount < 4 || playerCount > (room.version === "small" ? 7 : 12)} onClick={startGame}><Play size={16} fill="currentColor"/> {busy ? "Preparing..." : "LAUNCH THE GAME"}</button>
            ) : <p className="waiting-text">Waiting for the host to launch…</p>}
            {playerCount < 4 && <p className="small-note">At least 4 players are required to start</p>}
            {message && <div className="error">{message}</div>}
            <button className="text-button" onClick={leaveRoom}>Leave the room</button>
          </div>
        </section>
      )}

      
{screen === "intro" && room && (
  <section className="cinematic">
    <video
      className="intro-video"
      src="/videos/intro.mp4.mp4"
      autoPlay
      playsInline
      onEnded={skipIntro}
    />

    <div className="cinematic-overlay" />

    <div className="cinematic-content">
      <button
        type="button"
        className="primary-button"
        disabled={busy}
        onClick={skipIntro}
      >
        SKIP INTRO
      </button>

      <p className="small-note">
        Your role will be revealed after the introduction.
      </p>

      {message && <div className="error">{message}</div>}
    </div>
  </section>
)}

{screen === "role" && room && (
  <section className="panel-page">
    <div className="panel game-panel">
      <p className="eyebrow">THE LAST SUPPER · JERUSALEM</p>

      <h2>Your destiny is revealed</h2>

      <div className="role-card">
        <p className="eyebrow">YOUR SECRET ROLE</p>

        <div className="role-seal">✦</div>

        <h3>{myRole?.role_name || "Role loading..."}</h3>

        <p className="role-description">
          {roleDetails[myRole?.role_name] || "Your mission will soon be revealed."}
        </p>
      </div>

      <p className="small-note">
        Keep your identity secret from the other disciples.
      </p>

      <button
        className="primary-button"
        onClick={() => {
          setShowRole(false);
          setScreen("game");
        }}
      >
        ENTER THE GAME
      </button>

      {message && <div className="error">{message}</div>}
    </div>
  </section>
)}


      {screen === "game" && room && (
        <section className="panel-page">
          <div className="panel game-panel">
            <p className="eyebrow">THE LAST SUPPER · {room.phase?.toUpperCase()}</p>
            <h2>The game begins</h2>
            <div className="role-card">
              <p className="eyebrow">YOUR SECRET ROLE</p>
              <div className="role-seal">✦</div>
              <h3>{myRole?.role_name || "Role loading..."}</h3>
              <button className="text-button" onClick={() => setShowRole(!showRole)}>{showRole ? <EyeOff size={15}/> : <Eye size={15}/>} {showRole ? "Hide the power" : "Show the power"}</button>
              {showRole && <p className="role-description">{roleDetails[myRole?.role_name] || "Your role will be displayed here."}</p>}
            </div>
            <div className="notice">The room, the secret role assignment, and the introduction are all functional in this initial version. Night phases, special abilities, voting, and victory conditions are the next stages of development.</div>
            <div className="lobby-meta"><span>{versionLabel}</span><span>{players.length} players</span></div>
            <button className="text-button" onClick={leaveRoom}>Leave Room</button>
            {message && <div className="error">{message}</div>}
          </div>
        </section>
      )}

      <footer className="footer"><span>THE LAST SUPPER</span></footer>
    </main>
  );
}

function directorLabel(value) {
  return value === "automatic" ? "Automatic mode" : "Game Master Mode";
}

export default App;