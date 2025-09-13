// content.js
let overlayInserted = false;

function log(level, msg, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    src: "content",
    msg,
    meta: meta || null,
  };
  chrome.runtime.sendMessage({ type: "LOG_EVENT", entry }).catch(() => {});
}

(function insertOverlay() {
  if (overlayInserted) {
    log("info", "overlay already inserted (flag)");
    return;
  }
  overlayInserted = true;

  if (document.getElementById("futaba-overlay-panel")) {
    log("info", "overlay already exists (DOM)");
    return;
  }

  // --- メインコンテナ ---
  const container = document.createElement("div");
  container.id = "futaba-overlay-panel";
  Object.assign(container.style, {
    position: "fixed",
    bottom: "10px",
    right: "10px",
    width: "700px",
    height: "600px",
    background: "#f9f9f9",
    border: "1px solid #888",
    borderRadius: "8px",
    boxShadow: "0 2px 12px rgba(0,0,0,0.5)",
    zIndex: "999999",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  });

  // --- タイトルバーを作成 ---
  const titleBar = document.createElement("div");
  Object.assign(titleBar.style, {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "4px 8px",
    background: "#f05a5a",
    color: "#fff",
    fontWeight: "bold",
    flexShrink: 0,
    cursor: "move", // ★ 移動できることを示すカーソル
  });

  const titleText = document.createElement("span");
  titleText.textContent = "にじうらよみあげちゃん";

  const buttonContainer = document.createElement("div");

  // --- 最小化・閉じるボタン (変更なし) ---
  const minBtn = document.createElement("button");
  minBtn.textContent = "🗕";
  minBtn.addEventListener("click", () => {
    const isMinimized = container.classList.toggle("minimized");
    iframe.style.display = isMinimized ? "none" : "block";
    minBtn.textContent = isMinimized ? "🗖" : "🗕";
    container.style.height = isMinimized ? `${titleBar.offsetHeight}px` : "600px";
  });
  const closeBtn = document.createElement("button");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    container.remove();
    overlayInserted = false;
  });
  [minBtn, closeBtn].forEach(btn => {
    Object.assign(btn.style, {
      background: "transparent", border: "none", color: "#fff",
      cursor: "pointer", fontSize: "16px", marginLeft: "8px",
    });
  });

  // --- iframe (変更なし) ---
  const iframe = document.createElement("iframe");
  iframe.src = chrome.runtime.getURL("panel.html");
  Object.assign(iframe.style, {
    width: "100%", height: "100%", border: "none",
  });

  // --- 各パーツを組み立てる (変更なし) ---
  buttonContainer.appendChild(minBtn);
  buttonContainer.appendChild(closeBtn);
  titleBar.appendChild(titleText);
  titleBar.appendChild(buttonContainer);
  container.appendChild(titleBar);
  container.appendChild(iframe);

  // ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★
  // ★ ここからパネルの移動機能とリサイズ機能を追加
  // ★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★★

  // ★ 1. リサイズハンドルの作成と追加
  const resizeHandle = document.createElement("div");
  Object.assign(resizeHandle.style, {
    position: "absolute",
    bottom: "0px",
    right: "0px",
    width: "10px",
    height: "10px",
    cursor: "nwse-resize", // 斜め矢印カーソル
  });
  container.appendChild(resizeHandle);

  // ★ 2. パネル移動処理
  titleBar.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const initialMouseX = e.clientX;
    const initialMouseY = e.clientY;
    const initialRight = parseInt(container.style.right, 10);
    const initialBottom = parseInt(container.style.bottom, 10);

    const onMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - initialMouseX;
      const deltaY = moveEvent.clientY - initialMouseY;
      container.style.right = `${initialRight - deltaX}px`;
      container.style.bottom = `${initialBottom - deltaY}px`;
    };

    const onMouseUp = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  });

  // ★ 3. パネルリサイズ処理
  resizeHandle.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const initialMouseX = e.clientX;
    const initialMouseY = e.clientY;
    const initialWidth = container.offsetWidth;
    const initialHeight = container.offsetHeight;
    const minWidth = 300; // 最小幅
    const minHeight = 200; // 最小高さ

    const onMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - initialMouseX;
      const deltaY = moveEvent.clientY - initialMouseY;
      const newWidth = Math.max(minWidth, initialWidth + deltaX);
      const newHeight = Math.max(minHeight, initialHeight + deltaY);
      container.style.width = `${newWidth}px`;
      container.style.height = `${newHeight}px`;
    };

    const onMouseUp = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  });

  // --- ページに挿入 (変更なし) ---
  const safeInsert = () => {
    if (document.body) {
      document.body.appendChild(container);
      log("info", "overlay iframe panel inserted (bottom-right)");
    } else {
      setTimeout(safeInsert, 500);
    }
  };
  safeInsert();
})();

// --- メッセージ受信 (変更なし) ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "REQUEST_THREAD_CONTENT") {
    log("info", "REQUEST_THREAD_CONTENT received");
    
    // ★ <blockquote>要素ごとにIDを振り、オブジェクトの配列を作成する
    const commentElements = document.querySelectorAll("blockquote");
    const comments = Array.from(commentElements).map((el, index) => {
      const id = `yomiage-block-${index}`;
      el.id = id; // 実際の要素にIDを付与
      return { id: id, text: el.innerText.trim() }; // IDとテキストをオブジェクトで返す
    });

    sendResponse({ comments: comments }); // ★ 配列を返す
    return true;
  }
});