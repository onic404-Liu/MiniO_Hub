"""Windows 系統匣小工具：顯示 Claude 方案的 5 小時 / 每週剩餘額度。

資料來源：Claude Code 登入後存放在 ~/.claude/.credentials.json 的 OAuth token，
呼叫 Anthropic 的 usage 端點（與 Claude Code /usage 相同，屬非公開 API，日後可能變動）。

使用前請先安裝並登入 Claude Code（claude 指令登入一次即可）。

    pip install pystray pillow requests
    python claude_usage_tray.py
"""

import json
import threading
from datetime import datetime
from pathlib import Path

import pystray
import requests
from PIL import Image, ImageDraw, ImageFont

CRED_PATH = Path.home() / ".claude" / ".credentials.json"
USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
REFRESH_SECONDS = 120


def read_token() -> str:
    data = json.loads(CRED_PATH.read_text(encoding="utf-8"))
    return data["claudeAiOauth"]["accessToken"]


def fetch_usage() -> dict:
    resp = requests.get(
        USAGE_URL,
        headers={
            "Authorization": f"Bearer {read_token()}",
            "anthropic-beta": "oauth-2025-04-20",
            "Content-Type": "application/json",
        },
        timeout=15,
    )
    resp.raise_for_status()
    return resp.json()


def parse_window(window: dict | None) -> tuple[float, str] | None:
    """回傳 (已使用百分比, 重設時間文字)。"""
    if not window or window.get("utilization") is None:
        return None
    used = float(window["utilization"])
    reset = ""
    if window.get("resets_at"):
        dt = datetime.fromisoformat(window["resets_at"].replace("Z", "+00:00")).astimezone()
        reset = dt.strftime("%m/%d %H:%M")
    return used, reset


def color_for(used: float) -> tuple[int, int, int]:
    if used >= 90:
        return (220, 60, 60)
    if used >= 70:
        return (230, 160, 40)
    return (60, 140, 230)


def make_icon(used: float | None) -> Image.Image:
    """環形進度圖示：外圈弧線代表「剩餘」額度，圈內顯示剩餘百分比。"""
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    width = 9
    box = (width // 2, width // 2, size - 1 - width // 2, size - 1 - width // 2)
    d.ellipse((0, 0, size - 1, size - 1), fill=(30, 30, 30, 255))
    d.arc(box, 0, 360, fill=(90, 90, 90), width=width)  # 底圈
    if used is None:
        text = "?"
    else:
        remaining = max(0.0, min(100.0, 100 - used))
        text = f"{round(remaining)}"
        if remaining > 0:
            # 從正上方（-90 度）順時針畫出剩餘比例
            d.arc(box, -90, -90 + 360 * remaining / 100,
                  fill=color_for(used), width=width)
    try:
        font = ImageFont.truetype("arialbd.ttf", 28 if len(text) < 3 else 22)
    except OSError:
        font = ImageFont.load_default()
    d.text((size / 2, size / 2), text, fill="white", font=font, anchor="mm")
    return img


class TrayApp:
    def __init__(self) -> None:
        self.stop_event = threading.Event()
        self.icon = pystray.Icon(
            "claude_usage",
            make_icon(None),
            "Claude 用量：讀取中…",
            menu=pystray.Menu(
                pystray.MenuItem("立即更新", lambda *_: self.refresh()),
                pystray.MenuItem("結束", self.quit),
            ),
        )

    def refresh(self) -> None:
        try:
            usage = fetch_usage()
            five = parse_window(usage.get("five_hour"))
            week = parse_window(usage.get("seven_day"))
            lines = []
            if five:
                lines.append(f"5 小時：已用 {five[0]:.0f}%（{five[1]} 重設）")
            if week:
                lines.append(f"每週：已用 {week[0]:.0f}%（{week[1]} 重設）")
            self.icon.icon = make_icon(five[0] if five else None)
            # Windows 提示文字上限約 127 字元
            self.icon.title = "\n".join(lines)[:127] or "Claude 用量：無資料"
        except requests.HTTPError as exc:
            self.icon.icon = make_icon(None)
            if exc.response is not None and exc.response.status_code == 401:
                msg = "登入已過期：請開啟 claude 輸入 /usage 後再按立即更新"
            else:
                msg = f"讀取失敗：{exc}"
            self.icon.title = msg[:127]
        except Exception as exc:  # 找不到憑證檔、網路問題等
            self.icon.icon = make_icon(None)
            self.icon.title = f"Claude 用量讀取失敗：{exc}"[:127]

    def loop(self) -> None:
        while not self.stop_event.is_set():
            self.refresh()
            self.stop_event.wait(REFRESH_SECONDS)

    def quit(self, *_: object) -> None:
        self.stop_event.set()
        self.icon.stop()

    def run(self) -> None:
        threading.Thread(target=self.loop, daemon=True).start()
        self.icon.run()


if __name__ == "__main__":
    TrayApp().run()
