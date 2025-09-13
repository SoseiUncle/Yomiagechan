// popup.js
function sendToSW(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (resp) => resolve(resp));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const threadContent = document.getElementById("threadContent");
  const speakerName = document.getElementById("speakerName");
  const speakerStyle = document.getElementById("speakerStyle");
  const volumeSlider = document.getElementById("volumeSlider");
  const volumeValue = document.getElementById("volumeValue");
  const ttsPlayBtn = document.getElementById("ttsPlayBtn");
  const ttsStopBtn = document.getElementById("ttsStopBtn");
  const summarizeBtn = document.getElementById("summarizeBtn");
  const logBox = document.getElementById("logBox");
  const logRefreshBtn = document.getElementById("logRefreshBtn");
  const logClearBtn = document.getElementById("logClearBtn");
  const logAutoScroll = document.getElementById("logAutoScroll");
  const readingStatus = document.getElementById("readingStatus");

  let currentComments = []; 

  if (summarizeBtn) {
    summarizeBtn.addEventListener("click", async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const resp = await chrome.tabs.sendMessage(tab.id, { type: "REQUEST_THREAD_CONTENT" });
        
        if (resp && resp.comments) {
          currentComments = resp.comments;
          threadContent.value = currentComments.map(comment => comment.text).join("\n\n");
        }
      } catch (e) {
        console.error("Summarize button error:", e);
        threadContent.value = "エラー：コンテンツの取得に失敗しました。\nページをリロードして再度お試しください。";
      }
    });
  }

  if (ttsPlayBtn) {
    ttsPlayBtn.addEventListener("click", () => {
      readingStatus.textContent = "読み上げ準備中...";
      sendToSW({
        type: "TTS_READ_TEXT",
        comments: currentComments, 
        speakerName: speakerName.value,
        style: speakerStyle.value
      });
    });
  }
  
  if (ttsStopBtn) {
    ttsStopBtn.addEventListener("click", () => {
      readingStatus.textContent = "読み上げを停止しました。";
      sendToSW({ type: "TTS_STOP" });
    });
  }
  
  if (volumeSlider) {
    volumeSlider.addEventListener("input", () => {
      volumeValue.textContent = volumeSlider.value + "%";
      sendToSW({ type: "TTS_SET_VOLUME", volume: Number(volumeSlider.value) / 100 });
    });
  }

  const refreshLogs = async () => {
    const resp = await sendToSW({ type: "LOG_GET" });
    if (resp && resp.logs) {
      logBox.textContent = resp.logs.map(l => `[${l.ts.substr(11, 12)}] <${l.src}> ${l.msg}${l.meta ? " " + JSON.stringify(l.meta) : ""}`).join("\n");
      if (logAutoScroll.checked) {
        logBox.scrollTop = logBox.scrollHeight;
      }
    }
  };

  if (logRefreshBtn) {
    logRefreshBtn.addEventListener("click", refreshLogs);
  }

  if (logClearBtn) {
    logClearBtn.addEventListener("click", async () => {
      await sendToSW({ type: "LOG_CLEAR" });
      refreshLogs();
    });
  }
  
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "LOG_PUSH") {
      refreshLogs();
    }
    if (msg.type === "UPDATE_READING_STATUS") {
      readingStatus.textContent = msg.text;
    }
  });

  refreshLogs();
});