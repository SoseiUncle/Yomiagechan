let audio = null;
let currentVolume = 1.0; // ★ デフォルト音量を保持

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "OFFSCREEN_PLAY") {
    if (audio) {
      audio.pause();
      audio = null;
    }
    audio = new Audio(msg.url);
    audio.volume = currentVolume;   // ★ 常に最新の音量を適用
    audio.onended = () => {
      chrome.runtime.sendMessage({ type: "TTS_FINISHED" });
    };
    audio.play();
  }

  if (msg.type === "OFFSCREEN_STOP") {
    if (audio) {
      audio.pause();
      audio = null;
    }
  }

  if (msg.type === "OFFSCREEN_SET_VOLUME") {
    currentVolume = msg.volume;  // ★ 状態を更新
    if (audio) {
      audio.volume = currentVolume;  // ★ 再生中にも反映
    }
  }
});
