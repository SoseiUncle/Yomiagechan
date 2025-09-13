// sw.js
const VOICEVOX = "http://localhost:50021";

// === ログ集約 ===
const MAX_LOGS = 500;
let logs = [];
function pushLog(entry) {
  const prefix = `[${entry.ts}] <${entry.src}>`;
  const line = `${prefix} ${entry.msg}${entry.meta ? " " + JSON.stringify(entry.meta) : ""}`;
  switch (entry.level) {
    case "error": console.error(line); break;
    case "warn": console.warn(line); break;
    default: console.log(line);
  }
  logs.push(entry); if (logs.length > MAX_LOGS) logs.shift();
  chrome.runtime.sendMessage({ type: "LOG_PUSH", entry }).catch(()=>{});
}
function logInfo(msg, meta)  { pushLog({ ts: new Date().toISOString(), level: "info",  src: "sw", msg, meta }); }
function logError(msg, meta) { pushLog({ ts: new Date().toISOString(), level: "error", src: "sw", msg, meta }); }

let speakersCache = null;

// === 再生終了を待つ仕組み ===
let resolvePlay = null;
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "TTS_FINISHED" && resolvePlay) {
    resolvePlay();
    resolvePlay = null;
  }
});

// ---- メッセージ処理 ----
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "LOG_EVENT" && msg.entry) { pushLog(msg.entry); sendResponse({ ok: true }); return; }
      if (msg.type === "LOG_GET") { sendResponse({ ok: true, logs }); return; }
      if (msg.type === "LOG_CLEAR") { logs = []; sendResponse({ ok: true }); return; }

      if (msg.type === "TTS_READ_TEXT") {
        try {
          const comments = msg.comments || [];
          if (comments.length === 0) throw new Error("読み上げ対象のレスがありません。");
          logInfo("TTS_READ_TEXT", { count: comments.length });

          const speakerId = await pickSpeakerId(msg.speakerName || "ずんだもん", msg.style || "ノーマル");
          
          await readCommentsOneByOne(comments, speakerId, sender.tab.id);

          sendResponse({ ok: true });
        } catch (err) {
          logError("TTS_READ_TEXT error", { error: String(err) });
          sendResponse({ ok: false, error: String(err) });
        }
        return;
      }

      if (msg.type === "TTS_STOP") {
        chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP" });
        logInfo("OFFSCREEN_STOP sent");
        sendResponse({ ok: true }); 
        return;
      }

      if (msg.type === "TTS_SET_VOLUME") {
        chrome.runtime.sendMessage({ type: "OFFSCREEN_SET_VOLUME", volume: msg.volume });
        logInfo("OFFSCREEN_SET_VOLUME", { volume: msg.volume });
        sendResponse({ ok: true }); 
        return;
      }

    } catch (e) {
      logError("message handler error", { error: String(e), type: msg?.type });
      sendResponse({ ok: false, error: String(e) });
    }
  })();

  return true;
});

// --- ヘルパー ---
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument().catch(() => false);
  if (!has) {
    await chrome.offscreen.createDocument({
      url: chrome.runtime.getURL("offscreen.html"),
      reasons: ["AUDIO_PLAYBACK"],
      justification: "VOICEVOXの音声を再生するため"
    });
    logInfo("offscreen created");
  }
}

async function pickSpeakerId(name = "ずんだもん", style = "ノーマル") {
  if (!speakersCache) {
    logInfo("fetch speakers");
    speakersCache = await fetch(`${VOICEVOX}/speakers`).then(r => r.json());
  }
  const sp = speakersCache.find(s => s.name === name);
  if (!sp) throw new Error(`話者「${name}」が見つかりません。`);
  const st = sp.styles?.find(s => s.name === style) || sp.styles?.[0];
  if (!st) throw new Error(`話者「${name}」のスタイル「${style}」が見つかりません。`);
  return st.id;
}

function sanitizeTextForTTS(text) {
  if (!text) return "";
  const urlRegex = /(https?|ftp)(:\/\/[-_.!~*'()a-zA-Z0-9;/?:\@&=+$,%#]+)/g;
  let cleanText = text.replace(urlRegex, ' URL省略 ');
  const safeCharsRegex = /[^一-龠ぁ-んァ-ヶーA-Za-z0-9、。！？「」『』（）()\s]/g;
  cleanText = cleanText.replace(safeCharsRegex, '');
  return cleanText;
}

async function readCommentsOneByOne(comments, speakerId, tabId) {
  logInfo(`Starting to read ${comments.length} comments one by one.`);
  for (const comment of comments) {
    await chrome.tabs.sendMessage(tabId, {
      type: "HIGHLIGHT_ELEMENT",
      elementId: comment.id
    });
    await processAndReadSingleComment(comment.text, speakerId);
  }
  logInfo("Finished reading all comments.");
}

async function processAndReadSingleComment(text, speakerId) {
  const MAX_CHUNK_LENGTH = 200;
  const filteredText = text
    .split(/\r?\n/)
    .filter(line => !line.trim().startsWith(">"))
    .join(" ");
  const sanitizedText = sanitizeTextForTTS(filteredText);
  if (!sanitizedText.trim()) return;
  const parts = sanitizedText.match(/[^。！？\n]+[。！？\n]?/g) || [sanitizedText];
  for (const part of parts) {
    if (!part.trim()) continue;
    if (part.length > MAX_CHUNK_LENGTH) {
      const subParts = part.match(new RegExp(`.{1,${MAX_CHUNK_LENGTH}}`, 'g')) || [];
      for (const subPart of subParts) {
        if (!subPart.trim()) continue;
        await readTextWithVoicevox(subPart, speakerId);
      }
    } else {
      await readTextWithVoicevox(part, speakerId);
    }
  }
}

async function readTextWithVoicevox(text, speakerId) {
  // ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★
  // ★ ここに読み上げ内容の通知処理を追加 ★
  // ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★
  chrome.runtime.sendMessage({ type: "UPDATE_READING_STATUS", text: text }).catch(() => {});

  logInfo("Reading text chunk", { text: text });
  const params = new URLSearchParams({ text, speaker: String(speakerId) });
  const query = await fetch(`${VOICEVOX}/audio_query?${params.toString()}`, { method: "POST" })
    .then(async res => { if (!res.ok) throw new Error(`audio_query failed: ${res.status} - ${await res.text()}`); return res.json(); });
  logInfo("audio_query ok");

  logInfo("synthesis start");
  const wavBlob = await fetch(`${VOICEVOX}/synthesis?speaker=${speakerId}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(query)
  }).then(async res => { if (!res.ok) throw new Error(`synthesis failed: ${res.status} - ${await res.text()}`); return res.blob(); });
  logInfo("synthesis ok", { size: wavBlob.size });

  await ensureOffscreen();
  const dataUrl = await blobToDataURL(wavBlob);

  await new Promise(resolve => {
    resolvePlay = resolve;
    chrome.runtime.sendMessage({ type: "OFFSCREEN_PLAY", url: dataUrl });
    logInfo("OFFSCREEN_PLAY sent");
  });
}

logInfo("service worker loaded");
