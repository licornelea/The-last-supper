import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { ArrowLeft, Copy, DoorOpen, Eye, EyeOff, KeyRound, Moon, Play, ScrollText, Users, Volume2, VolumeX } from "lucide-react";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const roleDetails = {
  "Jean — Le Capitaine": "Ton vote compte double pendant les votes d'élimination.",
  "Thomas — Le Voyant": "Chaque nuit, tu peux consulter secrètement le rôle d'un joueur.",
  "Pierre — Le Chasseur": "Lorsque tu es éliminé, tu peux immédiatement éliminer un joueur de ton choix.",
  "Matthieu — Le Collecteur": "À partir du troisième tour de vote, tu peux utiliser une fois ta pièce d'or pour demander secrètement au meneur qui est Judas.",
  "Jacques — Le Veilleur": "Chaque nuit, surveille un joueur différent. S'il est attaqué, tu découvres l'identité de son attaquant.",
  "Judas": "Tu fais partie du camp des Traîtres. Chaque nuit, les Judas choisissent ensemble une victime.",
  "Disciple fidèle": "Tu n'as pas de pouvoir spécial. Observe, débat et aide les autres disciples à découvrir Judas."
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
  const [muted, setMuted] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);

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
    if (room?.phase === "intro" && !introSkipped) setScreen("intro");
    if (room?.phase === "lobby") setScreen("lobby");
    if (room?.phase === "night" || room?.phase === "day" || room?.phase === "finished") setScreen("game");
  }, [room?.phase]);

  async function refreshRoom() {
    if (!room?.id || !supabase) return;
    const [{ data: r }, { data: p }] = await Promise.all([
      supabase.from("rooms").select("*").eq("id", room.id).single(),
      supabase.from("room_players").select("id,nickname,is_host,is_alive,intro_skipped,joined_at").eq("room_id", room.id).order("joined_at")
    ]);
    if (r) setRoom(r);
    if (p) setPlayers(p);
    if (r?.phase && r.phase !== "lobby") {
      const { data: role } = await supabase.rpc("get_my_role", { p_room_code: r.code });
      if (role) setMyRole(role);
    }
  }

  async function createRoom() {
    if (!supabase) return setMessage("Le site n'est pas encore connecté à Supabase. Suis le guide INSTALLATION.md.");
    if (!nickname.trim()) return setMessage("Entre un pseudonyme avant de créer la salle.");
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
    if (!nickname.trim() || !roomCode.trim()) return setMessage("Entre ton pseudonyme et le code de la salle.");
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
    setBusy(true);
    try {
      const { error } = await supabase.rpc("skip_intro", { p_room_code: room.code });
      if (error) throw error;
      setIntroSkipped(true);
      await refreshRoom();
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(roomLink);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { setMessage("Copie impossible : sélectionne le lien manuellement."); }
  }

  async function leaveRoom() {
    if (supabase && room?.code) {
      await supabase.rpc("leave_room", { p_room_code: room.code }).catch(() => {});
    }
    setRoom(null); setPlayers([]); setMyRole(null); setMyPlayerId(null);
    setScreen("home"); setRoomCode(""); setMessage("");
    window.history.replaceState({}, "", "/");
  }

  const playerCount = players.length;
  const versionLabel = room?.version === "small" ? "4–7 joueurs · 1 Judas" : "8–12 joueurs · 2 Judas";

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={() => screen === "home" ? null : setScreen("home")}>
          <span className="mark">✦</span><span>LA DERNIÈRE CÈNE</span>
        </button>
        <div className="top-actions">
          <button className="icon-button" title={muted ? "Activer le son" : "Couper le son"} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}
          </button>
          <span className="top-caption">THE LAST SUPPER</span>
        </div>
      </header>

      {screen === "home" && (
        <section className="hero">
          <div className="hero-image"/>
          <div className="hero-shade"/>
          <div className="hero-content">
            <p className="eyebrow">JÉRUSALEM · AN 33</p>
            <h1>LA DERNIÈRE<br/><em>CÈNE</em></h1>
            <div className="gold-rule"/>
            <p className="tagline">Un repas. Douze disciples. Une trahison.</p>
            <button className="primary-button" onClick={() => setScreen("setup")}><Play size={16} fill="currentColor"/> PLAY</button>
            <p className="small-note">UNE EXPÉRIENCE DE BLUFF ET DE DÉDUCTION</p>
          </div>
          <div className="hero-bottom"><span>JÉRUSALEM</span><span>MMXXXIII</span></div>
        </section>
      )}

      {screen === "setup" && (
        <section className="panel-page">
          <button className="back-button" onClick={() => setScreen("home")}><ArrowLeft size={16}/> Retour à Jérusalem</button>
          <div className="panel narrow">
            <p className="eyebrow">AVANT LE REPAS</p>
            <h2>Préparer la partie</h2>
            <label className="field-label">Ton pseudonyme</label>
            <input value={nickname} onChange={e => setNickname(e.target.value)} maxLength={18} placeholder="Ex. Marie" />
            <label className="field-label">Choisir une version</label>
            <div className="choice-grid">
              <button className={`choice-card ${version === "small" ? "selected" : ""}`} onClick={() => setVersion("small")}>
                <span className="choice-number">01</span><strong>4–7 JOUEURS</strong><small>3 disciples à pouvoir · 1 Judas</small>
              </button>
              <button className={`choice-card ${version === "large" ? "selected" : ""}`} onClick={() => setVersion("large")}>
                <span className="choice-number">02</span><strong>8–12 JOUEURS</strong><small>5 disciples à pouvoir · 2 Judas</small>
              </button>
            </div>
            <label className="field-label">Qui dirige la partie ?</label>
            <div className="segmented">
              <button className={director === "automatic" ? "active" : ""} onClick={() => setDirector("automatic")}>Automatique</button>
              <button className={director === "host" ? "active" : ""} onClick={() => setDirector("host")}>Meneur</button>
            </div>
            <button className="primary-button full" disabled={busy} onClick={createRoom}><Users size={16}/> {busy ? "Création..." : "CRÉER UNE ROOM"}</button>
            <div className="or-divider"><span>OU REJOINDRE</span></div>
            <label className="field-label">Code de la room</label>
            <div className="join-row">
              <input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="EX. CENE42"/>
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
            <p className="eyebrow">SALLE D'ATTENTE · JÉRUSALEM</p>
            <h2>Le rassemblement</h2>
            <div className="room-code-box"><span>CODE DE LA ROOM</span><strong>{room.code}</strong><button className="icon-button" onClick={copyRoomLink}><Copy size={16}/></button></div>
            <p className="copy-feedback">{copied ? "Lien copié !" : "Partage ce code ou ce lien avec les autres disciples."}</p>
            <div className="share-link">{roomLink}</div>
            <div className="lobby-meta"><span>{versionLabel}</span><span>{directorLabel(room.director)}</span></div>
            <div className="players-heading"><span>JOUEURS CONNECTÉS</span><strong>{playerCount}/{room.version === "small" ? 7 : 12}</strong></div>
            <div className="player-list">
              {players.map((p, i) => <div className="player-row" key={p.id}><span className="player-index">{String(i+1).padStart(2,"0")}</span><span>{p.nickname}</span>{p.id === myPlayerId && <small>TOI</small>}{p.is_host && <small>HÔTE</small>}</div>)}
            </div>
            {isHost ? (
              <button className="primary-button full" disabled={busy || playerCount < 4 || playerCount > (room.version === "small" ? 7 : 12)} onClick={startGame}><Play size={16} fill="currentColor"/> {busy ? "Préparation..." : "LANCER LA PARTIE"}</button>
            ) : <p className="waiting-text">En attente du lancement par l'hôte…</p>}
            {playerCount < 4 && <p className="small-note">Il faut au moins 4 joueurs pour commencer.</p>}
            {message && <div className="error">{message}</div>}
            <button className="text-button" onClick={leaveRoom}>Quitter la room</button>
          </div>
        </section>
      )}

      {screen === "intro" && room && (
        <section className="cinematic">
          <div className="cinematic-bg"/>
          <div className="cinematic-overlay"/>
          <div className="cinematic-content">
            <p className="eyebrow">JÉRUSALEM · AN 33</p>
            <h2>Le dernier<br/><em>repas</em></h2>
            <p>La ville s'apaise. Dans une maison de Jérusalem, les disciples se réunissent autour de la table. Une annonce va bouleverser cette soirée.</p>
            <div className="cinematic-steps"><span>JÉRUSALEM</span><i>—</i><span>THE UPPER ROOM</span><i>—</i><span>THE LAST SUPPER</span></div>
            <p className="scripture-note">Le récit biblique et les paroles de Jésus seront intégrés après validation des passages des Évangiles.</p>
            <button className="primary-button" disabled={busy} onClick={skipIntro}><Play size={15} fill="currentColor"/> SKIP INTRO</button>
            <p className="small-note">Les autres joueurs verront également la transition.</p>
            {message && <div className="error">{message}</div>}
          </div>
        </section>
      )}

      {screen === "game" && room && (
        <section className="panel-page">
          <div className="panel game-panel">
            <p className="eyebrow">THE LAST SUPPER · {room.phase?.toUpperCase()}</p>
            <h2>La partie commence</h2>
            <div className="role-card">
              <p className="eyebrow">TON PERSONNAGE SECRET</p>
              <div className="role-seal">✦</div>
              <h3>{myRole?.role_name || "Rôle en cours de chargement"}</h3>
              <button className="text-button" onClick={() => setShowRole(!showRole)}>{showRole ? <EyeOff size={15}/> : <Eye size={15}/>} {showRole ? "Masquer le pouvoir" : "Voir le pouvoir"}</button>
              {showRole && <p className="role-description">{roleDetails[myRole?.role_name] || "Ton rôle sera affiché ici."}</p>}
            </div>
            <div className="notice">La room, la distribution secrète des rôles et l'introduction sont opérationnelles dans cette première base. Les phases nocturnes, pouvoirs, votes et conditions de victoire constituent la prochaine étape de développement.</div>
            <div className="lobby-meta"><span>{versionLabel}</span><span>{players.length} joueurs</span></div>
            <button className="text-button" onClick={leaveRoom}>Quitter la partie</button>
            {message && <div className="error">{message}</div>}
          </div>
        </section>
      )}

      <footer className="footer"><span>LA DERNIÈRE CÈNE</span><span>UN JEU DE BLUFF ET DE DÉDUCTION</span></footer>
    </main>
  );
}

function directorLabel(value) {
  return value === "automatic" ? "Mode automatique" : "Mode meneur";
}

export default App;